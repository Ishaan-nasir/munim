/**
 * Feature: Google Cloud Firestore Invoice Store (`store/firestore-store.ts`)
 * Use Cases:
 * - Persists extracted invoices, deterministic checks, supplier history, and append-only audit
 *   events in Cloud Firestore Native (`(default)` DB in `asia-south1`).
 * - Executes owner Approve/Reject transitions inside atomic `db.runTransaction` calls ([ADR-007]).
 * - Gracefully handles unbuilt composite indexes via workspace-scoped fallback filtering so live
 *   Cloud Run never fails if an index is still provisioning.
 */
import { randomUUID } from 'node:crypto';
import { Firestore } from '@google-cloud/firestore';
import { buildFallbackDuplicateKey } from '../checks/duplicate-key.js';
import type { DuplicateLookupMatch } from '../checks/run-checks.js';
import { getEnv } from '../config/env.js';
import { logCall, logWarn } from '../config/logger.js';
import type { AuditEvent, InvoiceRecord } from '../schemas/invoice.js';
import {
  buildDemoBaselineInvoices,
  StoreConflictError,
  StoreNotFoundError,
} from './memory-file-store.js';
import type { DecisionInput, DecisionOutput, InvoiceStore, ListInvoicesResult } from './types.js';

const INVOICES_COL = 'invoices';
const AUDIT_COL = 'audit_events';

/**
 * Removes undefined values before writing objects to Firestore.
 */
function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

export class FirestoreInvoiceStore implements InvoiceStore {
  readonly mode = 'firestore' as const;
  private readonly db: Firestore;

  /**
   * Initializes Cloud Firestore client bound to `GOOGLE_CLOUD_PROJECT` and `FIRESTORE_DATABASE_ID`.
   */
  constructor() {
    const env = getEnv();
    this.db = new Firestore({
      projectId: env.googleCloudProject || undefined,
      databaseId: env.firestoreDatabaseId || '(default)',
      ignoreUndefinedProperties: true,
    });
  }

  async healthCheck() {
    try {
      await this.db.collection(INVOICES_COL).limit(1).get();
      return { ok: true, mode: this.mode, detail: 'Cloud Firestore connected' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, mode: this.mode, detail: `Firestore unreachable: ${msg}` };
    }
  }

  async saveInvoice(record: InvoiceRecord, auditEvent: AuditEvent): Promise<void> {
    logCall('FirestoreInvoiceStore.saveInvoice', {
      invoiceId: record.id,
      workspaceId: record.workspaceId,
    });
    const batch = this.db.batch();
    batch.set(this.db.collection(INVOICES_COL).doc(record.id), stripUndefined(record));
    batch.set(this.db.collection(AUDIT_COL).doc(auditEvent.id), stripUndefined(auditEvent));
    await batch.commit();
  }

  async getInvoice(workspaceId: string, invoiceId: string): Promise<InvoiceRecord | null> {
    const snap = await this.db.collection(INVOICES_COL).doc(invoiceId).get();
    if (!snap.exists) return null;
    const data = snap.data() as InvoiceRecord;
    if (data.workspaceId !== workspaceId) return null;
    return data;
  }

  async findByContentHash(workspaceId: string, contentSha256: string): Promise<InvoiceRecord | null> {
    try {
      const snap = await this.db
        .collection(INVOICES_COL)
        .where('workspaceId', '==', workspaceId)
        .where('contentSha256', '==', contentSha256)
        .limit(5)
        .get();
      for (const doc of snap.docs) {
        const data = doc.data() as InvoiceRecord;
        if (data.status !== 'VOIDED') return data;
      }
      return null;
    } catch (err) {
      logWarn('firestore.findByContentHash.fallback', { reason: String(err) });
      const snap = await this.db
        .collection(INVOICES_COL)
        .where('workspaceId', '==', workspaceId)
        .limit(100)
        .get();
      for (const doc of snap.docs) {
        const data = doc.data() as InvoiceRecord;
        if (data.contentSha256 === contentSha256 && data.status !== 'VOIDED') return data;
      }
      return null;
    }
  }

  async findDuplicate(
    workspaceId: string,
    duplicateKey: string,
    fallbackDuplicateKey?: string,
  ): Promise<DuplicateLookupMatch | null> {
    try {
      const snap = await this.db
        .collection(INVOICES_COL)
        .where('workspaceId', '==', workspaceId)
        .where('duplicateKey', '==', duplicateKey)
        .limit(10)
        .get();
      for (const doc of snap.docs) {
        const rec = doc.data() as InvoiceRecord;
        if (rec.status === 'APPROVED' || rec.status === 'PENDING_APPROVAL') {
          return {
            existingInvoiceId: rec.id,
            existingInvoiceNumber: rec.invoiceNumberRaw,
            existingStatus: rec.status,
            existingDate: rec.invoiceDate || rec.createdAt.slice(0, 10),
          };
        }
      }
      if (!fallbackDuplicateKey) return null;

      // Secondary supplier-name + invoice-number scan catches tampered GSTIN check-digit duplicates
      const wsSnap = await this.db
        .collection(INVOICES_COL)
        .where('workspaceId', '==', workspaceId)
        .limit(150)
        .get();
      for (const doc of wsSnap.docs) {
        const rec = doc.data() as InvoiceRecord;
        if (
          (rec.status === 'APPROVED' || rec.status === 'PENDING_APPROVAL') &&
          buildFallbackDuplicateKey(rec.supplierName, rec.invoiceNumberRaw, rec.docFamily) ===
            fallbackDuplicateKey
        ) {
          return {
            existingInvoiceId: rec.id,
            existingInvoiceNumber: rec.invoiceNumberRaw,
            existingStatus: rec.status,
            existingDate: rec.invoiceDate || rec.createdAt.slice(0, 10),
          };
        }
      }
      return null;
    } catch (err) {
      logWarn('firestore.findDuplicate.fallback', { reason: String(err) });
      const snap = await this.db
        .collection(INVOICES_COL)
        .where('workspaceId', '==', workspaceId)
        .limit(150)
        .get();
      for (const doc of snap.docs) {
        const rec = doc.data() as InvoiceRecord;
        if (
          (rec.status === 'APPROVED' || rec.status === 'PENDING_APPROVAL') &&
          (rec.duplicateKey === duplicateKey ||
            (Boolean(fallbackDuplicateKey) &&
              buildFallbackDuplicateKey(rec.supplierName, rec.invoiceNumberRaw, rec.docFamily) ===
                fallbackDuplicateKey))
        ) {
          return {
            existingInvoiceId: rec.id,
            existingInvoiceNumber: rec.invoiceNumberRaw,
            existingStatus: rec.status,
            existingDate: rec.invoiceDate || rec.createdAt.slice(0, 10),
          };
        }
      }
      return null;
    }
  }

  async listSupplierApprovedTotals(
    workspaceId: string,
    supplierGstin: string,
    supplierName: string,
  ): Promise<bigint[]> {
    const cleanGstin = supplierGstin.trim().toUpperCase();
    const cleanName = supplierName.trim().toUpperCase();
    const snap = await this.db
      .collection(INVOICES_COL)
      .where('workspaceId', '==', workspaceId)
      .limit(150)
      .get();

    const rows = snap.docs
      .map((d) => d.data() as InvoiceRecord)
      .filter((r) => {
        if (r.status !== 'APPROVED') return false;
        if (cleanGstin && r.supplierGstin) return r.supplierGstin.toUpperCase() === cleanGstin;
        return r.supplierName.trim().toUpperCase() === cleanName;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 20);

    return rows.map((r) => BigInt(r.grandTotalPaise));
  }

  async listInvoices(workspaceId: string, limit: number, cursor?: string): Promise<ListInvoicesResult> {
    let rows: InvoiceRecord[] = [];
    try {
      const snap = await this.db
        .collection(INVOICES_COL)
        .where('workspaceId', '==', workspaceId)
        .orderBy('createdAt', 'desc')
        .limit(100)
        .get();
      rows = snap.docs.map((d) => d.data() as InvoiceRecord);
    } catch (err) {
      logWarn('firestore.listInvoices.fallback', { reason: String(err) });
      const snap = await this.db
        .collection(INVOICES_COL)
        .where('workspaceId', '==', workspaceId)
        .limit(100)
        .get();
      rows = snap.docs
        .map((d) => d.data() as InvoiceRecord)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
    }

    let startIdx = 0;
    if (cursor) {
      const idx = rows.findIndex((r) => r.id === cursor);
      if (idx !== -1) startIdx = idx + 1;
    }
    const items = rows.slice(startIdx, startIdx + limit);
    const nextCursor = startIdx + limit < rows.length ? items[items.length - 1]?.id ?? null : null;
    return { items, nextCursor };
  }

  async recordDecision(input: DecisionInput): Promise<DecisionOutput> {
    logCall('FirestoreInvoiceStore.recordDecision', {
      invoiceId: input.invoiceId,
      decision: input.decision,
    });
    const invRef = this.db.collection(INVOICES_COL).doc(input.invoiceId);
    const now = new Date().toISOString();
    const auditEvent: AuditEvent = {
      id: `evt_${randomUUID().slice(0, 12)}`,
      workspaceId: input.workspaceId,
      invoiceId: input.invoiceId,
      action: 'DECISION_RECORDED',
      actor: 'owner',
      metadata: {
        decision: input.decision,
        ...(input.note ? { note: input.note } : {}),
      },
      createdAt: now,
    };
    const evtRef = this.db.collection(AUDIT_COL).doc(auditEvent.id);

    const updated = await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(invRef);
      if (!snap.exists) {
        throw new StoreNotFoundError(`Invoice ${input.invoiceId} not found`);
      }
      const existing = snap.data() as InvoiceRecord;
      if (existing.workspaceId !== input.workspaceId) {
        throw new StoreNotFoundError(`Invoice ${input.invoiceId} not found`);
      }
      if (existing.status !== 'PENDING_APPROVAL') {
        throw new StoreConflictError(
          `Invoice ${input.invoiceId} is already ${existing.status} and cannot transition to ${input.decision}`,
        );
      }

      const nextRec: InvoiceRecord = stripUndefined({
        ...existing,
        status: input.decision,
        decidedBy: input.actorLabel || 'owner',
        decidedAt: now,
        ...(input.note ? { decisionNote: input.note } : {}),
        ...(input.duplicateOverrideReason
          ? { duplicateOverrideReason: input.duplicateOverrideReason }
          : {}),
      });

      tx.set(invRef, nextRec);
      tx.set(evtRef, stripUndefined(auditEvent));
      return nextRec;
    });

    return { invoice: updated, auditEvent };
  }

  async voidInvoice(
    workspaceId: string,
    invoiceId: string,
    reason: string,
    actorLabel?: string,
  ): Promise<DecisionOutput> {
    const invRef = this.db.collection(INVOICES_COL).doc(invoiceId);
    const now = new Date().toISOString();
    const auditEvent: AuditEvent = {
      id: `evt_${randomUUID().slice(0, 12)}`,
      workspaceId,
      invoiceId,
      action: 'INVOICE_VOIDED',
      actor: 'owner',
      metadata: { reason, actorLabel: actorLabel || 'owner' },
      createdAt: now,
    };
    const evtRef = this.db.collection(AUDIT_COL).doc(auditEvent.id);

    const updated = await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(invRef);
      if (!snap.exists) throw new StoreNotFoundError(`Invoice ${invoiceId} not found`);
      const existing = snap.data() as InvoiceRecord;
      if (existing.workspaceId !== workspaceId) {
        throw new StoreNotFoundError(`Invoice ${invoiceId} not found`);
      }
      if (existing.status !== 'APPROVED') {
        throw new StoreConflictError(`Only APPROVED invoices can be voided (current: ${existing.status})`);
      }
      const nextRec: InvoiceRecord = stripUndefined({
        ...existing,
        status: 'VOIDED',
        voidReason: reason,
        voidedAt: now,
      });
      tx.set(invRef, nextRec);
      tx.set(evtRef, stripUndefined(auditEvent));
      return nextRec;
    });

    return { invoice: updated, auditEvent };
  }

  async recordAuditEvent(event: AuditEvent): Promise<void> {
    await this.db.collection(AUDIT_COL).doc(event.id).set(stripUndefined(event));
  }

  async listAuditEvents(workspaceId: string, limit = 50): Promise<AuditEvent[]> {
    const snap = await this.db
      .collection(AUDIT_COL)
      .where('workspaceId', '==', workspaceId)
      .limit(limit * 2)
      .get();
    return snap.docs
      .map((d) => d.data() as AuditEvent)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  async seedDemoBaseline(workspaceId: string, reset: boolean): Promise<{ seededCount: number }> {
    logCall('FirestoreInvoiceStore.seedDemoBaseline', { workspaceId, reset });
    if (reset) {
      const existingSnap = await this.db
        .collection(INVOICES_COL)
        .where('workspaceId', '==', workspaceId)
        .limit(200)
        .get();
      const batchDel = this.db.batch();
      for (const doc of existingSnap.docs) {
        batchDel.delete(doc.ref);
      }
      if (!existingSnap.empty) {
        await batchDel.commit();
      }
    }

    const baselines = buildDemoBaselineInvoices(workspaceId);
    const batch = this.db.batch();
    let seededCount = 0;
    for (const rec of baselines) {
      const ref = this.db.collection(INVOICES_COL).doc(rec.id);
      if (reset) {
        batch.set(ref, stripUndefined(rec));
        seededCount += 1;
      } else {
        const snap = await ref.get();
        if (!snap.exists) {
          batch.set(ref, stripUndefined(rec));
          seededCount += 1;
        }
      }
    }
    if (seededCount > 0) {
      await batch.commit();
    }
    return { seededCount };
  }
}
