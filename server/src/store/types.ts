/**
 * Feature: Store Adapter Interface (`store/types.ts`)
 * Use Cases:
 * - Decouples API routes and verification checks from persistence implementation.
 * - Implemented by `FirestoreInvoiceStore` (production Cloud Firestore) and
 *   `MemoryFileInvoiceStore` (local dev/unit-test JSON fallback).
 */
import type { DuplicateLookupMatch } from '../checks/run-checks.js';
import type { AuditEvent, InvoiceRecord } from '../schemas/invoice.js';

export interface ListInvoicesResult {
  items: InvoiceRecord[];
  nextCursor: string | null;
}

export interface DecisionInput {
  workspaceId: string;
  invoiceId: string;
  decision: 'APPROVED' | 'REJECTED';
  note?: string;
  duplicateOverrideReason?: string;
  actorLabel?: string;
}

export interface DecisionOutput {
  invoice: InvoiceRecord;
  auditEvent: AuditEvent;
}

export interface InvoiceStore {
  readonly mode: 'firestore' | 'memory-file';
  healthCheck(): Promise<{ ok: boolean; mode: 'firestore' | 'memory-file'; detail: string }>;
  saveInvoice(record: InvoiceRecord, auditEvent: AuditEvent): Promise<void>;
  getInvoice(workspaceId: string, invoiceId: string): Promise<InvoiceRecord | null>;
  findByContentHash(workspaceId: string, contentSha256: string): Promise<InvoiceRecord | null>;
  findDuplicate(
    workspaceId: string,
    duplicateKey: string,
    fallbackDuplicateKey?: string,
  ): Promise<DuplicateLookupMatch | null>;
  listSupplierApprovedTotals(workspaceId: string, supplierGstin: string, supplierName: string): Promise<bigint[]>;
  listInvoices(workspaceId: string, limit: number, cursor?: string): Promise<ListInvoicesResult>;
  recordDecision(input: DecisionInput): Promise<DecisionOutput>;
  voidInvoice(
    workspaceId: string,
    invoiceId: string,
    reason: string,
    actorLabel?: string,
  ): Promise<DecisionOutput>;
  recordAuditEvent(event: AuditEvent): Promise<void>;
  listAuditEvents(workspaceId: string, limit?: number): Promise<AuditEvent[]>;
  seedDemoBaseline(workspaceId: string, reset: boolean): Promise<{ seededCount: number }>;
}
