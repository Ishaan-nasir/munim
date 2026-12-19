/**
 * Feature: Persistent Workspace Business Data — Receivables, GST Filings, Brain & ITC Decisions (`store/workspace-data.ts`)
 * Use Cases:
 * - Persists customer receivables (due/overdue/paid), GST return filings (GSTR-1/GSTR-3B),
 *   GSTR-3B Keep/Reverse ITC toggles (`itcDecisions`), Company Brain memory facts, recurring
 *   debits, and owner-approved reminder audit logs in Cloud Firestore (with test memory fallback).
 */
import { Firestore } from '@google-cloud/firestore';
import { randomUUID } from 'node:crypto';
import { getEnv } from '../config/env.js';
import { logCall, logWarn } from '../config/logger.js';
import { DEMO_WORKSPACE_DEFAULT, TIMEOUTS_MS } from '../config/models.js';
import { withTimeout } from '../gemini/client.js';

export type ReceivableStatus = 'OVERDUE' | 'UNPAID' | 'PAID';

export interface ReceivableRecord {
  id: string;
  workspaceId: string;
  partyName: string;
  partyGstin: string;
  contactName: string;
  email: string;
  phone: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  amountPaise: number;
  amountFormatted: string;
  status: ReceivableStatus;
  daysOverdue: number;
  paidAt?: string;
  lastRemindedAt?: string;
}

export type GstFilingStatus = 'FILED' | 'DUE_SOON' | 'OVERDUE' | 'UPCOMING';

export interface GstFilingRecord {
  id: string;
  workspaceId: string;
  returnType: 'GSTR-1' | 'GSTR-3B';
  periodLabel: string;
  periodCode: string;
  dueDate: string;
  status: GstFilingStatus;
  outputTaxPaise: number;
  outputTaxFormatted: string;
  arn?: string;
  filedAt?: string;
}

export interface BrainFact {
  id: string;
  workspaceId: string;
  text: string;
  category: 'rule' | 'udyam' | 'ca' | 'vendor' | 'general';
  createdAt: string;
}

export interface RecurringDebit {
  id: string;
  name: string;
  category: string;
  amountPaise: number;
  amountFormatted: string;
  cadence: 'Monthly';
  dayOfMonth: number;
}

export type ItcDecision = 'KEEP' | 'REVERSE';

export interface StoredChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  ts: string;
  toolUsed?: string;
  modelUsed?: string;
  source?: string;
  citations?: Array<Record<string, unknown>>;
  figures?: Array<{ label: string; value: string }>;
  askNext?: string[];
  reminderDraft?: Record<string, unknown>;
  invoiceId?: string;
}

export interface ChatSessionRecord {
  id: string;
  workspaceId: string;
  title: string;
  starred: boolean;
  summaryNote: string;
  messages: StoredChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface ReminderAuditLog {
  id: string;
  workspaceId: string;
  receivableId: string;
  partyName: string;
  invoiceNumber: string;
  channel: 'email' | 'whatsapp' | 'copy';
  recipient: string;
  subject: string;
  sentAt: string;
}

const memReceivables = new Map<string, ReceivableRecord[]>();
const memFilings = new Map<string, GstFilingRecord[]>();
const memReminders = new Map<string, ReminderAuditLog[]>();
const memBrain = new Map<string, BrainFact[]>();
const memItcDecisions = new Map<string, Record<string, ItcDecision>>();
const memChats = new Map<string, ChatSessionRecord[]>();

let sharedFs: Firestore | null = null;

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

export const DEFAULT_OPENING_CASH_PAISE = 48_500_000; // ₹4,85,000 closing cash balance

export function getBaselineRecurringDebits(): RecurringDebit[] {
  return [
    {
      id: 'rec_rent',
      name: 'Okhla Godown & Office Rent',
      category: 'Rent & Operations',
      amountPaise: 4_500_000,
      amountFormatted: '₹45,000',
      cadence: 'Monthly',
      dayOfMonth: 5,
    },
    {
      id: 'rec_payroll',
      name: 'Shop-Floor Staff Payroll',
      category: 'Staff & Payroll',
      amountPaise: 8_200_000,
      amountFormatted: '₹82,000',
      cadence: 'Monthly',
      dayOfMonth: 7,
    },
    {
      id: 'rec_power',
      name: 'BSES Power & Freight retainer',
      category: 'Utilities & Logistics',
      amountPaise: 1_850_000,
      amountFormatted: '₹18,500',
      cadence: 'Monthly',
      dayOfMonth: 15,
    },
  ];
}

function buildBaselineReceivables(workspaceId: string): ReceivableRecord[] {
  return [
    {
      id: 'rec_sharma_01',
      workspaceId,
      partyName: 'Sharma Hardware & Electricals',
      partyGstin: '07AAACS8812K1Z5',
      contactName: 'Ramesh Sharma',
      email: 'accounts@sharmahardware.in',
      phone: '+919811001122',
      invoiceNumber: 'SAL/26-27/088',
      invoiceDate: '2026-10-31',
      dueDate: '2026-11-30',
      amountPaise: 6_850_000,
      amountFormatted: '₹68,500',
      status: 'OVERDUE',
      daysOverdue: 18,
    },
    {
      id: 'rec_verma_02',
      workspaceId,
      partyName: 'Verma Electricals Pvt Ltd',
      partyGstin: '07AAACV3341P1Z2',
      contactName: 'Sandeep Verma',
      email: 'billing@vermaelectricals.in',
      phone: '+919811002233',
      invoiceNumber: 'SAL/26-27/094',
      invoiceDate: '2026-11-09',
      dueDate: '2026-12-09',
      amountPaise: 3_240_000,
      amountFormatted: '₹32,400',
      status: 'OVERDUE',
      daysOverdue: 9,
    },
    {
      id: 'rec_gupta_03',
      workspaceId,
      partyName: 'Gupta Industrial Spares',
      partyGstin: '09AAACG7721M1Z8',
      contactName: 'Anil Gupta',
      email: 'finance@guptaspares.in',
      phone: '+919811003344',
      invoiceNumber: 'SAL/26-27/102',
      invoiceDate: '2026-11-24',
      dueDate: '2026-12-24',
      amountPaise: 5_400_000,
      amountFormatted: '₹54,000',
      status: 'UNPAID',
      daysOverdue: 0,
    },
    {
      id: 'rec_mehta_04',
      workspaceId,
      partyName: 'Mehta Builders & Contractors',
      partyGstin: '07AAACM9104F1Z1',
      contactName: 'Vikram Mehta',
      email: 'pay@mehtabuilders.in',
      phone: '+919811004455',
      invoiceNumber: 'SAL/26-27/079',
      invoiceDate: '2026-11-05',
      dueDate: '2026-12-05',
      amountPaise: 11_800_000,
      amountFormatted: '₹1,18,000',
      status: 'PAID',
      daysOverdue: 0,
      paidAt: '2026-12-05',
    },
  ];
}

function buildBaselineFilings(workspaceId: string): GstFilingRecord[] {
  return [
    {
      id: 'gst_nov_gstr1',
      workspaceId,
      returnType: 'GSTR-1',
      periodLabel: 'Nov 2026',
      periodCode: '2026-11',
      dueDate: '2026-12-11',
      status: 'FILED',
      outputTaxPaise: 2_844_000,
      outputTaxFormatted: '₹28,440',
      arn: 'AA071226048291K',
      filedAt: '2026-12-10',
    },
    {
      id: 'gst_nov_gstr3b',
      workspaceId,
      returnType: 'GSTR-3B',
      periodLabel: 'Nov 2026',
      periodCode: '2026-11',
      dueDate: '2026-12-20',
      status: 'DUE_SOON',
      outputTaxPaise: 2_844_000,
      outputTaxFormatted: '₹28,440',
    },
    {
      id: 'gst_dec_gstr1',
      workspaceId,
      returnType: 'GSTR-1',
      periodLabel: 'Dec 2026',
      periodCode: '2026-12',
      dueDate: '2027-01-11',
      status: 'UPCOMING',
      outputTaxPaise: 1_548_000,
      outputTaxFormatted: '₹15,480',
    },
  ];
}

function buildBaselineBrainFacts(workspaceId: string): BrainFact[] {
  return [
    {
      id: 'brain_udyam_01',
      workspaceId,
      text: 'Udyam Small Enterprise (Manufacturing) — eligible for MSMED Act s.16 late-payment compound interest at 3x RBI Bank Rate after 45 days.',
      category: 'udyam',
      createdAt: '2026-11-01T09:00:00Z',
    },
    {
      id: 'brain_ceiling_02',
      workspaceId,
      text: 'Manual review ceiling: ₹25,000. Any supplier bill above ₹25,000 requires explicit owner review before payment.',
      category: 'rule',
      createdAt: '2026-11-01T09:05:00Z',
    },
    {
      id: 'brain_ca_03',
      workspaceId,
      text: 'Chartered Accountant: CA R.K. Sharma & Associates (ca@sharmaassociates.in). Send monthly Purchase Register CSV before 18th.',
      category: 'ca',
      createdAt: '2026-11-01T09:10:00Z',
    },
  ];
}

function buildBaselineChats(workspaceId: string): ChatSessionRecord[] {
  return [
    {
      id: 'chat_gst_nov_01',
      workspaceId,
      title: 'Nov GSTR-3B & ITC Check',
      starred: true,
      summaryNote:
        'Checked Nov 2026 GSTR-1 (FILED, ARN AA071226048291K) and Nov GSTR-3B (due Dec 20, Output Tax ₹28,440). Claimable ITC verified from approved bills.',
      createdAt: '2026-12-16T10:00:00Z',
      updatedAt: '2026-12-16T10:05:00Z',
      messages: [
        {
          id: 'm_seed_1',
          role: 'user',
          text: 'Is my Nov GST filed and how much GSTR-3B is due?',
          ts: '2026-12-16T10:00:00Z',
        },
        {
          id: 'm_seed_2',
          role: 'assistant',
          text: 'Haan ji, Nov 2026 GSTR-1 already FILED hai (ARN AA071226048291K). Nov GSTR-3B due date 20 Dec 2026 hai, Output GST ₹28,440 par aapka eligible ITC deduct karke exact net payable code se ready hai.',
          ts: '2026-12-16T10:05:00Z',
          toolUsed: 'get_gst_filing_status',
          source: 'gemini_grounded',
          askNext: ['Who hasn\'t paid their bills yet?', 'Show 13-week cash forecast'],
        },
      ],
    },
    {
      id: 'chat_sharma_due_02',
      workspaceId,
      title: 'Sharma Hardware Overdue Follow-Up',
      starred: false,
      summaryNote:
        'Discussed overdue invoice SAL/26-27/088 (₹68,500, 18 days overdue) owed by Sharma Hardware & Electricals and MSMED Act s.16 applicability.',
      createdAt: '2026-12-17T14:20:00Z',
      updatedAt: '2026-12-17T14:25:00Z',
      messages: [
        {
          id: 'm_seed_3',
          role: 'user',
          text: 'Who hasn\'t paid their bills yet?',
          ts: '2026-12-17T14:20:00Z',
        },
        {
          id: 'm_seed_4',
          role: 'assistant',
          text: 'Sharma Hardware & Electricals (#SAL/26-27/088, ₹68,500 — 18 din overdue) aur Verma Electricals (#SAL/26-27/094, ₹32,400 — 9 din overdue) abhi pending hain.',
          ts: '2026-12-17T14:25:00Z',
          toolUsed: 'get_unpaid_receivables',
          source: 'gemini_grounded',
          askNext: ['Draft a reminder mail for Sharma Hardware', 'Check MSME interest on overdue bills'],
        },
      ],
    },
  ];
}

async function seedIfMissingOrReset(workspaceId: string, forceReset: boolean): Promise<void> {
  if (!forceReset && workspaceId !== DEMO_WORKSPACE_DEFAULT) {
    return;
  }
  const fs = tryGetFirestore();
  if (!fs) {
    if (forceReset || !memReceivables.has(workspaceId)) {
      memReceivables.set(workspaceId, buildBaselineReceivables(workspaceId));
    }
    if (forceReset || !memFilings.has(workspaceId)) {
      memFilings.set(workspaceId, buildBaselineFilings(workspaceId));
    }
    if (forceReset || !memBrain.has(workspaceId)) {
      memBrain.set(workspaceId, buildBaselineBrainFacts(workspaceId));
    }
    if (forceReset || !memItcDecisions.has(workspaceId)) {
      memItcDecisions.set(workspaceId, {});
    }
    if (forceReset || !memChats.has(workspaceId)) {
      memChats.set(workspaceId, buildBaselineChats(workspaceId));
    }
    if (forceReset) {
      memReminders.set(workspaceId, []);
    }
    return;
  }

  try {
    const wsRef = fs.collection('workspaces').doc(workspaceId);
    const recCol = wsRef.collection('receivables');
    const filCol = wsRef.collection('gst_filings');
    const brainCol = wsRef.collection('brain');
    const chatCol = wsRef.collection('chats');

    const [recSnap, filSnap, brainSnap, chatSnap] = await withTimeout(
      Promise.all([
        recCol.limit(1).get(),
        filCol.limit(1).get(),
        brainCol.limit(1).get(),
        chatCol.limit(1).get(),
      ]),
      TIMEOUTS_MS.firestoreOp,
      'workspaceData.checkSeed',
    );

    if (forceReset || recSnap.empty) {
      const batch = fs.batch();
      if (forceReset) {
        const allRec = await recCol.get();
        allRec.docs.forEach((d) => batch.delete(d.ref));
      }
      for (const item of buildBaselineReceivables(workspaceId)) {
        batch.set(recCol.doc(item.id), item);
      }
      await withTimeout(batch.commit(), TIMEOUTS_MS.firestoreOp, 'workspaceData.seedRec');
    }

    if (forceReset || filSnap.empty) {
      const batch = fs.batch();
      if (forceReset) {
        const allFil = await filCol.get();
        allFil.docs.forEach((d) => batch.delete(d.ref));
      }
      for (const f of buildBaselineFilings(workspaceId)) {
        batch.set(filCol.doc(f.id), f);
      }
      await withTimeout(batch.commit(), TIMEOUTS_MS.firestoreOp, 'workspaceData.seedFil');
    }

    if (forceReset || brainSnap.empty) {
      const batch = fs.batch();
      if (forceReset) {
        const allBrain = await brainCol.get();
        allBrain.docs.forEach((d) => batch.delete(d.ref));
      }
      for (const b of buildBaselineBrainFacts(workspaceId)) {
        batch.set(brainCol.doc(b.id), b);
      }
      await withTimeout(batch.commit(), TIMEOUTS_MS.firestoreOp, 'workspaceData.seedBrain');
    }

    if (forceReset) {
      await withTimeout(
        wsRef.collection('settings').doc('gst_itc').set({ decisions: {} }),
        TIMEOUTS_MS.firestoreOp,
        'workspaceData.resetItc',
      );
    }

    if (forceReset || chatSnap.empty) {
      const batch = fs.batch();
      if (forceReset) {
        const allChats = await chatCol.get();
        allChats.docs.forEach((d) => batch.delete(d.ref));
      }
      for (const ch of buildBaselineChats(workspaceId)) {
        batch.set(chatCol.doc(ch.id), ch);
      }
      await withTimeout(batch.commit(), TIMEOUTS_MS.firestoreOp, 'workspaceData.seedChats');
    }
  } catch (err) {
    logWarn('workspaceData.firestore_fallback', {
      reason: err instanceof Error ? err.message : String(err),
    });
    if (forceReset || !memReceivables.has(workspaceId)) {
      memReceivables.set(workspaceId, buildBaselineReceivables(workspaceId));
    }
    if (forceReset || !memFilings.has(workspaceId)) {
      memFilings.set(workspaceId, buildBaselineFilings(workspaceId));
    }
    if (forceReset || !memBrain.has(workspaceId)) {
      memBrain.set(workspaceId, buildBaselineBrainFacts(workspaceId));
    }
    if (forceReset || !memItcDecisions.has(workspaceId)) {
      memItcDecisions.set(workspaceId, {});
    }
    if (forceReset || !memChats.has(workspaceId)) {
      memChats.set(workspaceId, buildBaselineChats(workspaceId));
    }
  }
}

/**
 * Resets receivables, GST filings, Company Brain, and ITC overrides cleanly alongside bill seeds.
 */
export async function resetWorkspaceBusinessData(workspaceId: string): Promise<void> {
  logCall('resetWorkspaceBusinessData', { workspaceId });
  await seedIfMissingOrReset(workspaceId, true);
}

/**
 * Lists customer receivables for a workspace.
 */
export async function listWorkspaceReceivables(workspaceId: string): Promise<ReceivableRecord[]> {
  await seedIfMissingOrReset(workspaceId, false);
  const fs = tryGetFirestore();
  if (!fs) {
    return [...(memReceivables.get(workspaceId) ?? [])];
  }
  try {
    const snap = await withTimeout(
      fs.collection('workspaces').doc(workspaceId).collection('receivables').get(),
      TIMEOUTS_MS.firestoreOp,
      'workspaceData.listReceivables',
    );
    return snap.docs
      .map((d) => d.data() as ReceivableRecord)
      .sort((a, b) => b.daysOverdue - a.daysOverdue);
  } catch {
    return [...(memReceivables.get(workspaceId) ?? buildBaselineReceivables(workspaceId))];
  }
}

/**
 * Marks a customer receivable invoice as settled/paid by owner confirmation.
 */
export async function markReceivablePaid(
  workspaceId: string,
  receivableId: string,
): Promise<ReceivableRecord | null> {
  await seedIfMissingOrReset(workspaceId, false);
  const paidAt = new Date().toISOString().slice(0, 10);
  const fs = tryGetFirestore();

  if (!fs) {
    const list = memReceivables.get(workspaceId) ?? [];
    const target = list.find((r) => r.id === receivableId);
    if (!target) return null;
    const updated: ReceivableRecord = { ...target, status: 'PAID', daysOverdue: 0, paidAt };
    memReceivables.set(
      workspaceId,
      list.map((r) => (r.id === receivableId ? updated : r)),
    );
    return updated;
  }

  const ref = fs.collection('workspaces').doc(workspaceId).collection('receivables').doc(receivableId);
  const doc = await withTimeout(ref.get(), TIMEOUTS_MS.firestoreOp, 'workspaceData.getRecForPaid');
  if (!doc.exists) return null;
  await withTimeout(
    ref.update({ status: 'PAID', daysOverdue: 0, paidAt }),
    TIMEOUTS_MS.firestoreOp,
    'workspaceData.markRecPaid',
  );
  return { ...(doc.data() as ReceivableRecord), status: 'PAID', daysOverdue: 0, paidAt };
}

/**
 * Lists GST return filing status records for a workspace.
 */
export async function listWorkspaceGstFilings(workspaceId: string): Promise<GstFilingRecord[]> {
  await seedIfMissingOrReset(workspaceId, false);
  const fs = tryGetFirestore();
  if (!fs) {
    return [...(memFilings.get(workspaceId) ?? [])];
  }
  try {
    const snap = await withTimeout(
      fs.collection('workspaces').doc(workspaceId).collection('gst_filings').get(),
      TIMEOUTS_MS.firestoreOp,
      'workspaceData.listFilings',
    );
    return snap.docs
      .map((d) => d.data() as GstFilingRecord)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  } catch {
    return [...(memFilings.get(workspaceId) ?? buildBaselineFilings(workspaceId))];
  }
}

/**
 * Lists Company Brain business memory facts for a workspace.
 */
export async function listWorkspaceBrainFacts(workspaceId: string): Promise<BrainFact[]> {
  await seedIfMissingOrReset(workspaceId, false);
  const fs = tryGetFirestore();
  if (!fs) {
    return [...(memBrain.get(workspaceId) ?? [])];
  }
  try {
    const snap = await withTimeout(
      fs.collection('workspaces').doc(workspaceId).collection('brain').get(),
      TIMEOUTS_MS.firestoreOp,
      'workspaceData.listBrain',
    );
    return snap.docs
      .map((d) => d.data() as BrainFact)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [...(memBrain.get(workspaceId) ?? buildBaselineBrainFacts(workspaceId))];
  }
}

/**
 * Adds a persistent business memory note/rule to Company Brain.
 */
export async function addWorkspaceBrainFact(input: {
  workspaceId: string;
  text: string;
  category?: BrainFact['category'];
}): Promise<BrainFact> {
  await seedIfMissingOrReset(input.workspaceId, false);
  const fact: BrainFact = {
    id: `brain_${randomUUID().slice(0, 8)}`,
    workspaceId: input.workspaceId,
    text: input.text.trim(),
    category: input.category ?? 'general',
    createdAt: new Date().toISOString(),
  };

  const fs = tryGetFirestore();
  if (!fs) {
    const cur = memBrain.get(input.workspaceId) ?? [];
    cur.unshift(fact);
    memBrain.set(input.workspaceId, cur);
    return fact;
  }

  await withTimeout(
    fs.collection('workspaces').doc(input.workspaceId).collection('brain').doc(fact.id).set(fact),
    TIMEOUTS_MS.firestoreOp,
    'workspaceData.addBrain',
  );
  return fact;
}

/**
 * Reads owner Keep/Reverse GST ITC decisions map (invoiceId -> 'KEEP' | 'REVERSE').
 */
export async function getWorkspaceItcDecisions(
  workspaceId: string,
): Promise<Record<string, ItcDecision>> {
  await seedIfMissingOrReset(workspaceId, false);
  const fs = tryGetFirestore();
  if (!fs) {
    return { ...(memItcDecisions.get(workspaceId) ?? {}) };
  }
  try {
    const snap = await withTimeout(
      fs.collection('workspaces').doc(workspaceId).collection('settings').doc('gst_itc').get(),
      TIMEOUTS_MS.firestoreOp,
      'workspaceData.getItc',
    );
    const data = snap.data() as { decisions?: Record<string, ItcDecision> } | undefined;
    return data?.decisions ? { ...data.decisions } : {};
  } catch {
    return { ...(memItcDecisions.get(workspaceId) ?? {}) };
  }
}

/**
 * Saves an explicit Keep/Reverse GST ITC override per bill for GSTR-3B working draft.
 */
export async function setWorkspaceItcDecision(
  workspaceId: string,
  invoiceId: string,
  decision: ItcDecision,
): Promise<Record<string, ItcDecision>> {
  const existing = await getWorkspaceItcDecisions(workspaceId);
  const updated: Record<string, ItcDecision> = { ...existing, [invoiceId]: decision };
  const fs = tryGetFirestore();
  if (!fs) {
    memItcDecisions.set(workspaceId, updated);
    return updated;
  }
  await withTimeout(
    fs.collection('workspaces').doc(workspaceId).collection('settings').doc('gst_itc').set({
      decisions: updated,
    }),
    TIMEOUTS_MS.firestoreOp,
    'workspaceData.setItc',
  );
  return updated;
}

/**
 * Records an owner-confirmed payment reminder send action (`email`, `whatsapp`, or `copy`).
 */
export async function recordReminderAction(input: {
  workspaceId: string;
  receivableId: string;
  channel: 'email' | 'whatsapp' | 'copy';
  subject: string;
}): Promise<{ ok: boolean; sentAt: string; log: ReminderAuditLog | null }> {
  const { workspaceId, receivableId, channel, subject } = input;
  const sentAt = new Date().toISOString();
  const list = await listWorkspaceReceivables(workspaceId);
  const rec = list.find((r) => r.id === receivableId);
  if (!rec) {
    return { ok: false, sentAt, log: null };
  }

  const logEntry: ReminderAuditLog = {
    id: `rem_${randomUUID().slice(0, 10)}`,
    workspaceId,
    receivableId,
    partyName: rec.partyName,
    invoiceNumber: rec.invoiceNumber,
    channel,
    recipient: channel === 'whatsapp' ? rec.phone : rec.email,
    subject,
    sentAt,
  };

  const fs = tryGetFirestore();
  if (!fs) {
    const cur = memReceivables.get(workspaceId) ?? [];
    memReceivables.set(
      workspaceId,
      cur.map((r) => (r.id === receivableId ? { ...r, lastRemindedAt: sentAt } : r)),
    );
    const logs = memReminders.get(workspaceId) ?? [];
    logs.unshift(logEntry);
    memReminders.set(workspaceId, logs);
    return { ok: true, sentAt, log: logEntry };
  }

  const wsRef = fs.collection('workspaces').doc(workspaceId);
  await withTimeout(
    Promise.all([
      wsRef.collection('receivables').doc(receivableId).update({ lastRemindedAt: sentAt }),
      wsRef.collection('reminders').doc(logEntry.id).set(logEntry),
    ]),
    TIMEOUTS_MS.firestoreOp,
    'workspaceData.recordReminder',
  );
  return { ok: true, sentAt, log: logEntry };
}

/**
 * Lists persistent chat sessions ordered with starred first, then most recently updated.
 */
export async function listWorkspaceChats(workspaceId: string): Promise<ChatSessionRecord[]> {
  await seedIfMissingOrReset(workspaceId, false);
  const sortFn = (arr: ChatSessionRecord[]) =>
    [...arr].sort(
      (a, b) =>
        Number(b.starred) - Number(a.starred) || b.updatedAt.localeCompare(a.updatedAt),
    );

  const fs = tryGetFirestore();
  if (!fs) {
    return sortFn(memChats.get(workspaceId) ?? []);
  }
  try {
    const snap = await withTimeout(
      fs.collection('workspaces').doc(workspaceId).collection('chats').get(),
      TIMEOUTS_MS.firestoreOp,
      'workspaceData.listChats',
    );
    return sortFn(snap.docs.map((d) => d.data() as ChatSessionRecord));
  } catch {
    return sortFn(memChats.get(workspaceId) ?? buildBaselineChats(workspaceId));
  }
}

/**
 * Fetches one persistent chat thread with all messages.
 */
export async function getWorkspaceChat(
  workspaceId: string,
  chatId: string,
): Promise<ChatSessionRecord | null> {
  await seedIfMissingOrReset(workspaceId, false);
  const fs = tryGetFirestore();
  if (!fs) {
    return (memChats.get(workspaceId) ?? []).find((c) => c.id === chatId) ?? null;
  }
  const snap = await withTimeout(
    fs.collection('workspaces').doc(workspaceId).collection('chats').doc(chatId).get(),
    TIMEOUTS_MS.firestoreOp,
    'workspaceData.getChat',
  );
  return snap.exists ? (snap.data() as ChatSessionRecord) : null;
}

/**
 * Creates a fresh persistent chat session.
 */
export async function createWorkspaceChat(
  workspaceId: string,
  title = 'New conversation',
): Promise<ChatSessionRecord> {
  await seedIfMissingOrReset(workspaceId, false);
  const now = new Date().toISOString();
  const chat: ChatSessionRecord = {
    id: `chat_${randomUUID().slice(0, 10)}`,
    workspaceId,
    title: title.slice(0, 80),
    starred: false,
    summaryNote: '',
    messages: [],
    createdAt: now,
    updatedAt: now,
  };

  const fs = tryGetFirestore();
  if (!fs) {
    const list = memChats.get(workspaceId) ?? [];
    list.unshift(chat);
    memChats.set(workspaceId, list);
    return chat;
  }

  await withTimeout(
    fs.collection('workspaces').doc(workspaceId).collection('chats').doc(chat.id).set(chat),
    TIMEOUTS_MS.firestoreOp,
    'workspaceData.createChat',
  );
  return chat;
}

/**
 * Appends a user+assistant exchange into a persistent chat session (creating if absent).
 */
export async function appendChatExchange(input: {
  workspaceId: string;
  chatId?: string;
  userText: string;
  assistantMessage: Omit<StoredChatMessage, 'id' | 'role' | 'ts'>;
}): Promise<ChatSessionRecord> {
  const { workspaceId, chatId, userText, assistantMessage } = input;
  const now = new Date().toISOString();
  let existing = chatId ? await getWorkspaceChat(workspaceId, chatId) : null;
  if (!existing) {
    const cleanTitle = userText.trim().slice(0, 48) + (userText.trim().length > 48 ? '…' : '');
    existing = await createWorkspaceChat(workspaceId, cleanTitle || 'Munim Chat');
  }

  const userMsg: StoredChatMessage = {
    id: `msg_${randomUUID().slice(0, 8)}`,
    role: 'user',
    text: userText,
    ts: now,
  };
  const aiMsg: StoredChatMessage = {
    id: `msg_${randomUUID().slice(0, 8)}`,
    role: 'assistant',
    ts: new Date().toISOString(),
    ...assistantMessage,
  };

  const nextMessages = [...existing.messages, userMsg, aiMsg].slice(-30);
  const nextTitle =
    existing.messages.length === 0 || existing.title === 'New conversation'
      ? userText.trim().slice(0, 48) + (userText.trim().length > 48 ? '…' : '')
      : existing.title;
  const summaryNote = `${userText.slice(0, 120)} -> ${assistantMessage.text.slice(0, 160)}`;

  const updated: ChatSessionRecord = {
    ...existing,
    title: nextTitle,
    summaryNote,
    messages: nextMessages,
    updatedAt: aiMsg.ts,
  };

  const fs = tryGetFirestore();
  if (!fs) {
    const list = memChats.get(workspaceId) ?? [];
    memChats.set(
      workspaceId,
      list.some((c) => c.id === updated.id)
        ? list.map((c) => (c.id === updated.id ? updated : c))
        : [updated, ...list],
    );
    return updated;
  }

  await withTimeout(
    fs.collection('workspaces').doc(workspaceId).collection('chats').doc(updated.id).set(updated),
    TIMEOUTS_MS.firestoreOp,
    'workspaceData.appendChat',
  );
  return updated;
}

/**
 * Toggles the starred status of a persistent chat thread.
 */
export async function toggleWorkspaceChatStar(
  workspaceId: string,
  chatId: string,
): Promise<ChatSessionRecord | null> {
  const existing = await getWorkspaceChat(workspaceId, chatId);
  if (!existing) return null;
  const updated: ChatSessionRecord = { ...existing, starred: !existing.starred };

  const fs = tryGetFirestore();
  if (!fs) {
    const list = memChats.get(workspaceId) ?? [];
    memChats.set(
      workspaceId,
      list.map((c) => (c.id === chatId ? updated : c)),
    );
    return updated;
  }

  await withTimeout(
    fs
      .collection('workspaces')
      .doc(workspaceId)
      .collection('chats')
      .doc(chatId)
      .update({ starred: updated.starred }),
    TIMEOUTS_MS.firestoreOp,
    'workspaceData.toggleStar',
  );
  return updated;
}

/**
 * Persists a completed or paused Gemini Live voice transcript into a chat session
 * so the owner can read every spoken turn in the chat thread and continue in text.
 */
export async function appendVoiceTranscript(input: {
  workspaceId: string;
  chatId?: string;
  messages: Array<{
    role: 'user' | 'assistant';
    text: string;
    ts?: string;
    toolUsed?: string;
    citations?: Array<Record<string, unknown>>;
    figures?: Array<{ label: string; value: string }>;
    askNext?: string[];
    reminderDraft?: Record<string, unknown>;
  }>;
}): Promise<ChatSessionRecord> {
  const { workspaceId, chatId } = input;
  const cleaned = input.messages
    .map((m) => ({ ...m, text: m.text.trim() }))
    .filter((m) => m.text.length > 0);
  if (cleaned.length === 0) {
    throw new Error('Cannot save empty voice transcript.');
  }

  let existing = chatId ? await getWorkspaceChat(workspaceId, chatId) : null;
  const firstUserText = cleaned.find((m) => m.role === 'user')?.text ?? cleaned[0]!.text;
  const fallbackTitle = `Voice: ${firstUserText.slice(0, 42)}${firstUserText.length > 42 ? '…' : ''}`;

  if (!existing) {
    existing = await createWorkspaceChat(workspaceId, fallbackTitle);
  }

  const nowBase = Date.now();
  const appended: StoredChatMessage[] = cleaned.map((m, idx) => ({
    id: `msg_${randomUUID().slice(0, 8)}`,
    role: m.role,
    text: m.text,
    ts: m.ts || new Date(nowBase + idx).toISOString(),
    ...(m.toolUsed ? { toolUsed: m.toolUsed } : {}),
    ...(m.citations?.length ? { citations: m.citations } : {}),
    ...(m.figures?.length ? { figures: m.figures } : {}),
    ...(m.askNext?.length ? { askNext: m.askNext } : {}),
    ...(m.reminderDraft ? { reminderDraft: m.reminderDraft } : {}),
  }));

  const nextMessages = [...existing.messages, ...appended].slice(-40);
  const nextTitle =
    existing.messages.length === 0 || existing.title === 'New conversation'
      ? fallbackTitle
      : existing.title;
  const lastAssistant = [...appended].reverse().find((m) => m.role === 'assistant')?.text ?? '';
  const summaryNote = `${firstUserText.slice(0, 120)}${lastAssistant ? ` -> ${lastAssistant.slice(0, 160)}` : ''}`;

  const updated: ChatSessionRecord = {
    ...existing,
    title: nextTitle,
    summaryNote,
    messages: nextMessages,
    updatedAt: appended[appended.length - 1]!.ts,
  };

  const fs = tryGetFirestore();
  if (!fs) {
    const list = memChats.get(workspaceId) ?? [];
    memChats.set(
      workspaceId,
      list.some((c) => c.id === updated.id)
        ? list.map((c) => (c.id === updated.id ? updated : c))
        : [updated, ...list],
    );
    return updated;
  }

  await withTimeout(
    fs.collection('workspaces').doc(workspaceId).collection('chats').doc(updated.id).set(updated),
    TIMEOUTS_MS.firestoreOp,
    'workspaceData.appendVoiceTranscript',
  );
  return updated;
}

/**
 * Inserts or updates a customer sales receivable record in Firestore or memory fallback.
 */
export async function upsertWorkspaceReceivable(
  workspaceId: string,
  input: Omit<ReceivableRecord, 'id' | 'workspaceId'> & { id?: string },
): Promise<ReceivableRecord> {
  await seedIfMissingOrReset(workspaceId, false);
  const existingList = await listWorkspaceReceivables(workspaceId);
  const normInv = input.invoiceNumber.trim().toUpperCase();
  const normParty = input.partyName.trim().toLowerCase();
  const matched = existingList.find(
    (r) =>
      (input.id && r.id === input.id) ||
      (r.invoiceNumber.trim().toUpperCase() === normInv && r.partyName.trim().toLowerCase() === normParty),
  );

  const record: ReceivableRecord = {
    ...input,
    id: matched?.id || input.id || `rec_${randomUUID().slice(0, 8)}`,
    workspaceId,
  };

  const fs = tryGetFirestore();
  if (!fs) {
    const cur = memReceivables.get(workspaceId) ?? [];
    const next = cur.some((r) => r.id === record.id)
      ? cur.map((r) => (r.id === record.id ? record : r))
      : [record, ...cur];
    memReceivables.set(workspaceId, next);
    return record;
  }

  await withTimeout(
    fs.collection('workspaces').doc(workspaceId).collection('receivables').doc(record.id).set(record),
    TIMEOUTS_MS.firestoreOp,
    'workspaceData.upsertReceivable',
  );
  return record;
}

/**
 * Inserts or updates a GST return filing status record (GSTR-1 / GSTR-3B) in Firestore or memory fallback.
 */
export async function upsertWorkspaceGstFiling(
  workspaceId: string,
  input: Omit<GstFilingRecord, 'id' | 'workspaceId'> & { id?: string },
): Promise<GstFilingRecord> {
  await seedIfMissingOrReset(workspaceId, false);
  const existingList = await listWorkspaceGstFilings(workspaceId);
  const normPeriod = input.periodCode.trim();
  const normLabel = input.periodLabel.trim().toLowerCase();
  const matched = existingList.find(
    (f) =>
      (input.id && f.id === input.id) ||
      (f.returnType === input.returnType &&
        (f.periodCode.trim() === normPeriod || f.periodLabel.trim().toLowerCase() === normLabel)),
  );

  const record: GstFilingRecord = {
    ...input,
    id: matched?.id || input.id || `gst_${randomUUID().slice(0, 8)}`,
    workspaceId,
  };

  const fs = tryGetFirestore();
  if (!fs) {
    const cur = memFilings.get(workspaceId) ?? [];
    const next = cur.some((f) => f.id === record.id)
      ? cur.map((f) => (f.id === record.id ? record : f))
      : [record, ...cur];
    memFilings.set(workspaceId, next);
    return record;
  }

  await withTimeout(
    fs.collection('workspaces').doc(workspaceId).collection('gst_filings').doc(record.id).set(record),
    TIMEOUTS_MS.firestoreOp,
    'workspaceData.upsertGstFiling',
  );
  return record;
}
