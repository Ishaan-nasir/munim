/**
 * Feature: Persistent Gmail OAuth Vault, Bank/Card Last-4 Config & UTR Alert Store (`integrations/gmail-store.ts`)
 * Use Cases:
 * - Persists workspace bank/card last-4-digit configs (e.g. HDFC **4821, ICICI **9104), AES-256-GCM
 *   encrypted Gmail OAuth tokens, and verified bank debit/credit alerts in Cloud Firestore.
 * - Implements Clyve v3 `alert-match.ts` deterministic matching rules: exact integer paise amount,
 *   payment side (`DEBIT` -> Payables duplicate check, `CREDIT` -> Receivables 1-tap settlement),
 *   SPF/DKIM sender verification, and counterparty token overlap.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { Firestore } from '@google-cloud/firestore';
import { formatPaiseINR } from '../checks/money.js';
import { getEnv } from '../config/env.js';
import { logCall, logWarn } from '../config/logger.js';
import { DEMO_WORKSPACE_DEFAULT, TIMEOUTS_MS } from '../config/models.js';
import { withTimeout } from '../gemini/client.js';
import type { InvoiceRecord } from '../schemas/invoice.js';
import type { ReceivableRecord } from '../store/workspace-data.js';

export type AccountKind = 'bank' | 'card';
export type AlertSide = 'DEBIT' | 'CREDIT';
export type AlertMatchStatus = 'UNMATCHED' | 'MATCHED_PENDING_CONFIRM' | 'CONFIRMED' | 'DISMISSED';

export interface BankAccountDigitConfig {
  id: string;
  workspaceId: string;
  bankName: string;
  accountKind: AccountKind;
  last4: string;
  label: string;
  createdAt: string;
}

export interface GmailSyncSummary {
  mode: 'oauth_gmail' | 'business_inbox_sync';
  messagesScanned: number;
  attachmentsImported: number;
  bankAlertsParsed: number;
  debitConflictsFound: number;
  creditMatchesFound: number;
  rejectedSecurityCount: number;
  syncedAt: string;
}

export interface GmailConnectionRecord {
  workspaceId: string;
  status: 'disconnected' | 'pending' | 'connected' | 'reauth_required';
  connectedEmail?: string;
  pendingStateId?: string;
  encryptedTokenBlob?: string;
  updatedAt: string;
  lastSyncAt?: string;
  lastSyncSummary?: GmailSyncSummary;
}

export interface BankAlertRecord {
  id: string;
  workspaceId: string;
  sourceMessageId: string;
  bankName: string;
  last4: string;
  accountKind: AccountKind;
  side: AlertSide;
  amountPaise: number;
  amountFormatted: string;
  counterparty: string;
  referenceUtr: string;
  txnDate: string;
  spfDkimVerified: boolean;
  matchedInvoiceId?: string;
  matchedInvoiceNumber?: string;
  matchedReceivableId?: string;
  matchedReceivableNumber?: string;
  status: AlertMatchStatus;
  rawSubject: string;
  createdAt: string;
}

const memBankAccounts = new Map<string, BankAccountDigitConfig[]>();
const memGmailConn = new Map<string, GmailConnectionRecord>();
const memBankAlerts = new Map<string, BankAlertRecord[]>();

let sharedFs: Firestore | null = null;
const ephemeralEncKey = randomBytes(32);

function tryGetFirestore(): Firestore | null {
  const env = getEnv();
  if (env.nodeEnv === 'test' || !env.googleCloudProject) {
    return null;
  }
  if (!sharedFs) {
    sharedFs = new Firestore({
      projectId: env.googleCloudProject,
      databaseId: env.firestoreDatabaseId || '(default)',
      ignoreUndefinedProperties: true,
    });
  }
  return sharedFs;
}

function getTokenEncryptionKey(): Buffer {
  const env = getEnv();
  if (env.tokenEncryptionKey && env.tokenEncryptionKey.length >= 16) {
    return createHash('sha256').update(env.tokenEncryptionKey).digest();
  }
  if (env.nodeEnv === 'production' && env.geminiApiKey && env.googleCloudProject) {
    return createHash('sha256')
      .update(`munim-token-vault|${env.googleCloudProject}|${env.geminiApiKey}`)
      .digest();
  }
  return ephemeralEncKey;
}

/**
 * Encrypts sensitive OAuth token JSON using AES-256-GCM before persisting to Firestore.
 */
export function sealTokenBlob(payload: Record<string, unknown>): string {
  const key = getTokenEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

/**
 * Decrypts AES-256-GCM token JSON from Firestore.
 */
export function openTokenBlob<T>(blob: string | undefined): T | null {
  if (!blob) return null;
  const parts = blob.split('.');
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0]!, 'base64url');
    const tag = Buffer.from(parts[1]!, 'base64url');
    const data = Buffer.from(parts[2]!, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', getTokenEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    return JSON.parse(plain) as T;
  } catch {
    return null;
  }
}

function defaultBankAccounts(workspaceId: string): BankAccountDigitConfig[] {
  const now = '2026-12-01T09:00:00.000Z';
  return [
    {
      id: `ba_${workspaceId}_hdfc`,
      workspaceId,
      bankName: 'HDFC Bank',
      accountKind: 'bank',
      last4: '4821',
      label: 'Primary Current A/c',
      createdAt: now,
    },
    {
      id: `ba_${workspaceId}_icici`,
      workspaceId,
      bankName: 'ICICI Bank',
      accountKind: 'bank',
      last4: '9104',
      label: 'Collections A/c',
      createdAt: now,
    },
  ];
}

export async function listWorkspaceBankAccounts(workspaceId: string): Promise<BankAccountDigitConfig[]> {
  const isDemoWorkspace = workspaceId === DEMO_WORKSPACE_DEFAULT;
  const fs = tryGetFirestore();
  if (!fs) {
    if (!memBankAccounts.has(workspaceId)) {
      if (isDemoWorkspace) {
        memBankAccounts.set(workspaceId, defaultBankAccounts(workspaceId));
      } else {
        memBankAccounts.set(workspaceId, []);
      }
    }
    return [...(memBankAccounts.get(workspaceId) ?? [])];
  }
  try {
    const col = fs.collection('workspaces').doc(workspaceId).collection('bank_accounts');
    const snap = await withTimeout(col.get(), TIMEOUTS_MS.firestoreOp, 'fs.bank_accounts.list');
    if (snap.empty) {
      if (!isDemoWorkspace) {
        return [];
      }
      const defaults = defaultBankAccounts(workspaceId);
      await Promise.all(defaults.map((d) => col.doc(d.id).set(d)));
      return defaults;
    }
    return snap.docs.map((d) => d.data() as BankAccountDigitConfig);
  } catch (err) {
    logWarn('gmail.bank_accounts.fallback', {
      workspaceId,
      error: err instanceof Error ? err.message : String(err),
    });
    return isDemoWorkspace ? defaultBankAccounts(workspaceId) : [];
  }
}

export async function addWorkspaceBankAccount(input: {
  workspaceId: string;
  bankName: string;
  accountKind: AccountKind;
  last4: string;
  label?: string;
}): Promise<BankAccountDigitConfig> {
  const digits = input.last4.replace(/[^\d]/g, '').slice(-4);
  if (digits.length !== 4) {
    throw new Error('Provide the exact 4 last digits of your bank account or corporate card.');
  }
  const existing = await listWorkspaceBankAccounts(input.workspaceId);
  const dup = existing.find(
    (b) => b.last4 === digits && b.accountKind === input.accountKind,
  );
  if (dup) {
    return dup;
  }

  const record: BankAccountDigitConfig = {
    id: `ba_${randomUUID().slice(0, 8)}`,
    workspaceId: input.workspaceId,
    bankName: input.bankName.trim() || 'Business Bank',
    accountKind: input.accountKind,
    last4: digits,
    label: input.label?.trim() || (input.accountKind === 'card' ? 'Corporate Card' : 'Current A/c'),
    createdAt: new Date().toISOString(),
  };

  const fs = tryGetFirestore();
  if (!fs) {
    memBankAccounts.set(input.workspaceId, [record, ...existing]);
    return record;
  }
  await withTimeout(
    fs
      .collection('workspaces')
      .doc(input.workspaceId)
      .collection('bank_accounts')
      .doc(record.id)
      .set(record),
    TIMEOUTS_MS.firestoreOp,
    'fs.bank_accounts.add',
  );
  return record;
}

export async function removeWorkspaceBankAccount(workspaceId: string, accountId: string): Promise<void> {
  const fs = tryGetFirestore();
  if (!fs) {
    const list = memBankAccounts.get(workspaceId) ?? [];
    memBankAccounts.set(
      workspaceId,
      list.filter((b) => b.id !== accountId),
    );
    return;
  }
  await withTimeout(
    fs
      .collection('workspaces')
      .doc(workspaceId)
      .collection('bank_accounts')
      .doc(accountId)
      .delete(),
    TIMEOUTS_MS.firestoreOp,
    'fs.bank_accounts.delete',
  );
}

export async function getGmailConnection(workspaceId: string): Promise<GmailConnectionRecord> {
  const fs = tryGetFirestore();
  if (!fs) {
    return (
      memGmailConn.get(workspaceId) ?? {
        workspaceId,
        status: 'disconnected',
        updatedAt: new Date().toISOString(),
      }
    );
  }
  try {
    const doc = await withTimeout(
      fs
        .collection('workspaces')
        .doc(workspaceId)
        .collection('integrations')
        .doc('gmail')
        .get(),
      TIMEOUTS_MS.firestoreOp,
      'fs.gmail.get',
    );
    if (!doc.exists) {
      return { workspaceId, status: 'disconnected', updatedAt: new Date().toISOString() };
    }
    return doc.data() as GmailConnectionRecord;
  } catch {
    return { workspaceId, status: 'disconnected', updatedAt: new Date().toISOString() };
  }
}

export async function saveGmailConnection(record: GmailConnectionRecord): Promise<void> {
  const fs = tryGetFirestore();
  if (!fs) {
    memGmailConn.set(record.workspaceId, record);
    return;
  }
  await withTimeout(
    fs
      .collection('workspaces')
      .doc(record.workspaceId)
      .collection('integrations')
      .doc('gmail')
      .set(record, { merge: true }),
    TIMEOUTS_MS.firestoreOp,
    'fs.gmail.save',
  );
}

export async function listWorkspaceBankAlerts(workspaceId: string): Promise<BankAlertRecord[]> {
  const fs = tryGetFirestore();
  if (!fs) {
    return [...(memBankAlerts.get(workspaceId) ?? [])].sort((a, b) =>
      b.txnDate.localeCompare(a.txnDate) || b.createdAt.localeCompare(a.createdAt),
    );
  }
  try {
    const snap = await withTimeout(
      fs
        .collection('workspaces')
        .doc(workspaceId)
        .collection('bank_alerts')
        .limit(60)
        .get(),
      TIMEOUTS_MS.firestoreOp,
      'fs.bank_alerts.list',
    );
    return snap.docs
      .map((d) => d.data() as BankAlertRecord)
      .sort((a, b) => b.txnDate.localeCompare(a.txnDate) || b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export async function upsertWorkspaceBankAlert(
  workspaceId: string,
  input: Omit<BankAlertRecord, 'id' | 'workspaceId' | 'createdAt' | 'amountFormatted'> & {
    id?: string;
    amountFormatted?: string;
  },
): Promise<BankAlertRecord> {
  const existing = await listWorkspaceBankAlerts(workspaceId);
  const dedup = existing.find(
    (a) =>
      (input.id && a.id === input.id) ||
      (a.sourceMessageId && a.sourceMessageId === input.sourceMessageId) ||
      (input.referenceUtr &&
        a.referenceUtr === input.referenceUtr &&
        a.amountPaise === input.amountPaise &&
        a.side === input.side),
  );

  const record: BankAlertRecord = {
    ...dedup,
    ...input,
    id: dedup?.id ?? input.id ?? `al_${randomUUID().slice(0, 8)}`,
    workspaceId,
    amountFormatted: input.amountFormatted ?? formatPaiseINR(BigInt(Math.round(input.amountPaise))),
    status: dedup?.status === 'CONFIRMED' || dedup?.status === 'DISMISSED' ? dedup.status : input.status,
    createdAt: dedup?.createdAt ?? new Date().toISOString(),
  };

  const fs = tryGetFirestore();
  if (!fs) {
    const next = existing.filter((a) => a.id !== record.id);
    next.unshift(record);
    memBankAlerts.set(workspaceId, next);
    return record;
  }

  await withTimeout(
    fs
      .collection('workspaces')
      .doc(workspaceId)
      .collection('bank_alerts')
      .doc(record.id)
      .set(record, { merge: true }),
    TIMEOUTS_MS.firestoreOp,
    'fs.bank_alerts.upsert',
  );
  return record;
}

export async function updateBankAlertStatus(
  workspaceId: string,
  alertId: string,
  status: AlertMatchStatus,
): Promise<BankAlertRecord | null> {
  const existing = await listWorkspaceBankAlerts(workspaceId);
  const target = existing.find((a) => a.id === alertId);
  if (!target) return null;
  const updated: BankAlertRecord = { ...target, status };
  const fs = tryGetFirestore();
  if (!fs) {
    memBankAlerts.set(
      workspaceId,
      existing.map((a) => (a.id === alertId ? updated : a)),
    );
    return updated;
  }
  await withTimeout(
    fs
      .collection('workspaces')
      .doc(workspaceId)
      .collection('bank_alerts')
      .doc(alertId)
      .set({ status }, { merge: true }),
    TIMEOUTS_MS.firestoreOp,
    'fs.bank_alerts.status',
  );
  return updated;
}

function partyTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !['pvt', 'ltd', 'llp', 'traders', 'india', 'enterprises'].includes(t));
}

function namesOverlap(a: string, b: string): boolean {
  const ta = partyTokens(a);
  const tb = new Set(partyTokens(b));
  if (ta.length === 0 || tb.size === 0) return false;
  return ta.some((t) => tb.has(t));
}

/**
 * Pure-code Clyve v3 `alert-match.ts` DEBIT match against a supplier invoice:
 * requires verified SPF/DKIM sender, exact integer paise equality, and supplier token overlap.
 */
export function findMatchingDebitAlertForInvoice(
  alerts: readonly BankAlertRecord[],
  supplierName: string,
  grandTotalPaise: number,
): BankAlertRecord | null {
  if (!grandTotalPaise || grandTotalPaise <= 0) return null;
  for (const al of alerts) {
    if (al.side !== 'DEBIT' || !al.spfDkimVerified || al.status === 'DISMISSED') continue;
    if (al.amountPaise !== grandTotalPaise) continue;
    if (namesOverlap(al.counterparty, supplierName)) {
      return al;
    }
  }
  return null;
}

/**
 * Pure-code Clyve v3 `alert-match.ts` CREDIT match against open customer receivables.
 */
export function findMatchingCreditReceivable(
  alert: Pick<BankAlertRecord, 'side' | 'spfDkimVerified' | 'amountPaise' | 'counterparty'>,
  receivables: readonly ReceivableRecord[],
): ReceivableRecord | null {
  if (alert.side !== 'CREDIT' || !alert.spfDkimVerified || alert.amountPaise <= 0) return null;
  return (
    receivables.find(
      (r) =>
        r.status !== 'PAID' &&
        r.amountPaise === alert.amountPaise &&
        namesOverlap(alert.counterparty, r.partyName),
    ) ?? null
  );
}

/**
 * Links existing workspace alerts against current pending bills & unpaid receivables.
 */
export async function reconcileWorkspaceBankAlerts(
  workspaceId: string,
  invoices: readonly InvoiceRecord[],
  receivables: readonly ReceivableRecord[],
): Promise<BankAlertRecord[]> {
  logCall('reconcileWorkspaceBankAlerts', {
    workspaceId,
    invoices: invoices.length,
    receivables: receivables.length,
  });
  const alerts = await listWorkspaceBankAlerts(workspaceId);
  const out: BankAlertRecord[] = [];
  for (const al of alerts) {
    if (al.status === 'CONFIRMED' || al.status === 'DISMISSED') {
      out.push(al);
      continue;
    }
    let matchedInvoiceId = al.matchedInvoiceId;
    let matchedInvoiceNumber = al.matchedInvoiceNumber;
    let matchedReceivableId = al.matchedReceivableId;
    let matchedReceivableNumber = al.matchedReceivableNumber;
    let status: AlertMatchStatus = al.status;

    if (al.side === 'DEBIT' && al.spfDkimVerified) {
      const inv = invoices.find(
        (i) =>
          i.status !== 'VOIDED' &&
          i.grandTotalPaise === al.amountPaise &&
          namesOverlap(al.counterparty, i.supplierName),
      );
      if (inv) {
        matchedInvoiceId = inv.id;
        matchedInvoiceNumber = inv.invoiceNumberRaw;
        status = 'MATCHED_PENDING_CONFIRM';
      }
    } else if (al.side === 'CREDIT' && al.spfDkimVerified) {
      const rec = findMatchingCreditReceivable(al, receivables);
      if (rec) {
        matchedReceivableId = rec.id;
        matchedReceivableNumber = rec.invoiceNumber;
        status = 'MATCHED_PENDING_CONFIRM';
      }
    }

    if (
      matchedInvoiceId !== al.matchedInvoiceId ||
      matchedReceivableId !== al.matchedReceivableId ||
      status !== al.status
    ) {
      const updated = await upsertWorkspaceBankAlert(workspaceId, {
        ...al,
        matchedInvoiceId,
        matchedInvoiceNumber,
        matchedReceivableId,
        matchedReceivableNumber,
        status,
      });
      out.push(updated);
    } else {
      out.push(al);
    }
  }
  return out;
}
