/**
 * Feature: Local Dev / Test JSON-Backed Invoice Store (`store/memory-file-store.ts`)
 * Use Cases:
 * - Powers fast, isolated Vitest integration tests and local dev when Firestore is bypassed.
 * - Enforces identical state-machine, duplicate-key, supplier-history, and audit-event
 *   semantics as Cloud Firestore ([ADR-008]).
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DuplicateLookupMatch } from '../checks/run-checks.js';
import { computeGstinCheckDigit } from '../checks/gstin.js';
import { buildDuplicateKey, normaliseInvoiceNumber } from '../checks/duplicate-key.js';
import { logCall } from '../config/logger.js';
import type { AuditEvent, InvoiceRecord } from '../schemas/invoice.js';
import type { DecisionInput, DecisionOutput, InvoiceStore, ListInvoicesResult } from './types.js';

interface PersistedShape {
  invoices: InvoiceRecord[];
  auditEvents: AuditEvent[];
}

export class MemoryFileInvoiceStore implements InvoiceStore {
  readonly mode = 'memory-file' as const;
  private readonly filePath: string | null;
  private invoices = new Map<string, InvoiceRecord>();
  private auditEvents: AuditEvent[] = [];

  /**
   * Creates a store optionally backed by a local git-ignored JSON file (`null` = pure in-memory for tests).
   */
  constructor(filePath: string | null = null) {
    this.filePath = filePath;
    if (filePath && fs.existsSync(filePath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as PersistedShape;
        for (const inv of raw.invoices ?? []) {
          this.invoices.set(inv.id, inv);
        }
        this.auditEvents = raw.auditEvents ?? [];
      } catch {
        // Start clean on corrupt dev file
      }
    }
  }

  private flush(): void {
    if (!this.filePath) return;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const data: PersistedShape = {
      invoices: [...this.invoices.values()],
      auditEvents: this.auditEvents,
    };
    fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf8');
  }

  async healthCheck() {
    return {
      ok: true,
      mode: this.mode,
      detail: this.filePath ? `Dev file store (${path.basename(this.filePath)})` : 'In-memory test store',
    };
  }

  async saveInvoice(record: InvoiceRecord, auditEvent: AuditEvent): Promise<void> {
    logCall('MemoryFileInvoiceStore.saveInvoice', { invoiceId: record.id, workspaceId: record.workspaceId });
    this.invoices.set(record.id, structuredClone(record));
    this.auditEvents.push(structuredClone(auditEvent));
    this.flush();
  }

  async getInvoice(workspaceId: string, invoiceId: string): Promise<InvoiceRecord | null> {
    const rec = this.invoices.get(invoiceId);
    if (!rec || rec.workspaceId !== workspaceId) return null;
    return structuredClone(rec);
  }

  async findByContentHash(workspaceId: string, contentSha256: string): Promise<InvoiceRecord | null> {
    for (const rec of this.invoices.values()) {
      if (rec.workspaceId === workspaceId && rec.contentSha256 === contentSha256 && rec.status !== 'VOIDED') {
        return structuredClone(rec);
      }
    }
    return null;
  }

  async findDuplicate(workspaceId: string, duplicateKey: string): Promise<DuplicateLookupMatch | null> {
    for (const rec of this.invoices.values()) {
      if (
        rec.workspaceId === workspaceId &&
        rec.duplicateKey === duplicateKey &&
        (rec.status === 'APPROVED' || rec.status === 'PENDING_APPROVAL')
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

  async listSupplierApprovedTotals(
    workspaceId: string,
    supplierGstin: string,
    supplierName: string,
  ): Promise<bigint[]> {
    const cleanGstin = supplierGstin.trim().toUpperCase();
    const cleanName = supplierName.trim().toUpperCase();
    const matching = [...this.invoices.values()]
      .filter((r) => {
        if (r.workspaceId !== workspaceId || r.status !== 'APPROVED') return false;
        if (cleanGstin && r.supplierGstin) return r.supplierGstin.toUpperCase() === cleanGstin;
        return r.supplierName.trim().toUpperCase() === cleanName;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 20);

    return matching.map((r) => BigInt(r.grandTotalPaise));
  }

  async listInvoices(workspaceId: string, limit: number, cursor?: string): Promise<ListInvoicesResult> {
    const sorted = [...this.invoices.values()]
      .filter((r) => r.workspaceId === workspaceId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));

    let startIdx = 0;
    if (cursor) {
      const idx = sorted.findIndex((r) => r.id === cursor);
      if (idx !== -1) startIdx = idx + 1;
    }
    const slice = sorted.slice(startIdx, startIdx + limit).map((r) => structuredClone(r));
    const nextCursor = startIdx + limit < sorted.length ? slice[slice.length - 1]?.id ?? null : null;
    return { items: slice, nextCursor };
  }

  async recordDecision(input: DecisionInput): Promise<DecisionOutput> {
    logCall('MemoryFileInvoiceStore.recordDecision', {
      invoiceId: input.invoiceId,
      decision: input.decision,
    });
    const existing = this.invoices.get(input.invoiceId);
    if (!existing || existing.workspaceId !== input.workspaceId) {
      throw new StoreNotFoundError(`Invoice ${input.invoiceId} not found`);
    }
    if (existing.status !== 'PENDING_APPROVAL') {
      throw new StoreConflictError(
        `Invoice ${input.invoiceId} is already ${existing.status} and cannot transition to ${input.decision}`,
      );
    }

    const now = new Date().toISOString();
    const updated: InvoiceRecord = {
      ...existing,
      status: input.decision,
      decidedBy: input.actorLabel || 'owner',
      decidedAt: now,
      ...(input.note ? { decisionNote: input.note } : {}),
      ...(input.duplicateOverrideReason
        ? { duplicateOverrideReason: input.duplicateOverrideReason }
        : {}),
    };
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

    this.invoices.set(updated.id, updated);
    this.auditEvents.push(auditEvent);
    this.flush();
    return { invoice: structuredClone(updated), auditEvent: structuredClone(auditEvent) };
  }

  async voidInvoice(workspaceId: string, invoiceId: string, reason: string): Promise<DecisionOutput> {
    const existing = this.invoices.get(invoiceId);
    if (!existing || existing.workspaceId !== workspaceId) {
      throw new StoreNotFoundError(`Invoice ${invoiceId} not found`);
    }
    if (existing.status !== 'APPROVED') {
      throw new StoreConflictError(`Only APPROVED invoices can be voided (current: ${existing.status})`);
    }
    const now = new Date().toISOString();
    const updated: InvoiceRecord = {
      ...existing,
      status: 'VOIDED',
      voidReason: reason,
      voidedAt: now,
    };
    const auditEvent: AuditEvent = {
      id: `evt_${randomUUID().slice(0, 12)}`,
      workspaceId,
      invoiceId,
      action: 'INVOICE_VOIDED',
      actor: 'owner',
      metadata: { reason },
      createdAt: now,
    };
    this.invoices.set(updated.id, updated);
    this.auditEvents.push(auditEvent);
    this.flush();
    return { invoice: structuredClone(updated), auditEvent: structuredClone(auditEvent) };
  }

  async recordAuditEvent(event: AuditEvent): Promise<void> {
    this.auditEvents.push(structuredClone(event));
    this.flush();
  }

  async seedDemoBaseline(workspaceId: string, reset: boolean): Promise<{ seededCount: number }> {
    logCall('MemoryFileInvoiceStore.seedDemoBaseline', { workspaceId, reset });
    if (reset) {
      for (const [id, rec] of this.invoices.entries()) {
        if (rec.workspaceId === workspaceId) {
          this.invoices.delete(id);
        }
      }
      this.auditEvents = this.auditEvents.filter((e) => e.workspaceId !== workspaceId);
    }

    const baselines = buildDemoBaselineInvoices(workspaceId);
    let seededCount = 0;
    for (const rec of baselines) {
      if (!this.invoices.has(rec.id)) {
        this.invoices.set(rec.id, rec);
        seededCount += 1;
      }
    }
    this.flush();
    return { seededCount };
  }
}

export class StoreNotFoundError extends Error {
  readonly statusCode = 404;
}

export class StoreConflictError extends Error {
  readonly statusCode = 409;
}

/**
 * Generates clean synthetic baseline invoices (including already-paid INV-2026-0418 from 14 Dec)
 * so the 60-second duplicate & supplier-history demo works out of the box.
 */
export function buildDemoBaselineInvoices(workspaceId: string): InvoiceRecord[] {
  const validBalajiGstin = `07AABCS1429B1Z${computeGstinCheckDigit('07AABCS1429B1Z')}`;
  const validBuyerGstin = `07AAACB5343E1Z${computeGstinCheckDigit('07AAACB5343E1Z')}`;
  const badTrapGstin = '07AABCS1429B1Z3'; // intentional bad check digit used in 60s demo trap
  const validApexGstin = `27AAACA8123F1Z${computeGstinCheckDigit('27AAACA8123F1Z')}`;

  return [
    {
      id: `inv_seed_${workspaceId}_balaji_0418`,
      workspaceId,
      sourceLabel: 'Seeded Baseline (Paid 14 Dec)',
      contentSha256: 'seed_sha_balaji_0418',
      duplicateKey: buildDuplicateKey(badTrapGstin, 'Shree Balaji Traders', 'INV-2026-0418', 'gst_tax_invoice'),
      docFamily: 'gst_tax_invoice',
      status: 'APPROVED',
      supplierName: 'Shree Balaji Traders',
      supplierGstin: badTrapGstin,
      buyerGstin: validBuyerGstin,
      invoiceNumberRaw: 'INV-2026-0418',
      invoiceNumberNorm: normaliseInvoiceNumber('INV-2026-0418'),
      invoiceDate: '2026-12-14',
      grandTotalPaise: 4956000,
      grandTotalFormatted: '₹49,560',
      extracted: {
        documentTitle: 'TAX INVOICE',
        supplierName: 'Shree Balaji Traders',
        supplierGstin: badTrapGstin,
        buyerName: 'Kamal Hardware Store',
        buyerGstin: validBuyerGstin,
        invoiceNumber: 'INV-2026-0418',
        invoiceDate: '2026-12-14',
        placeOfSupply: 'Delhi (07)',
        lineItems: [
          {
            description: 'Copper Wire 2.5mm Coils',
            hsnSac: '8544',
            qty: '12',
            rate: '3500.00',
            taxableValue: '42,000.00',
          },
        ],
        subtotalTaxableValue: '42,000.00',
        gstRatePct: '18%',
        cgstAmount: '3,780.00',
        sgstAmount: '3,780.00',
        taxTotal: '7,560.00',
        grandTotal: '49,560.00',
        amountInWords: 'Rupees Forty Nine Thousand Five Hundred Sixty Only',
        unparsedRows: [],
      },
      triage: {
        mode: 'decisions_api',
        docType: 'gst_tax_invoice',
        docTypeConfidence: 0.99,
        legibilityScore: 3,
        isHandwritten: false,
        injectionOrTamperProb: 0.01,
      },
      extractionMeta: { modelUsed: 'seed-baseline', escalated: false, durationMs: 0 },
      checks: [
        { check: 'gstin_checksum', pass: true, severity: 'LOW', detail: 'Baseline seeded invoice (14 Dec).' },
      ],
      verdict: {
        tier: 'LOW',
        score: 0,
        failedHighCount: 0,
        failedMediumCount: 0,
        summary: 'Baseline settled bill from 14 Dec 2026.',
      },
      explanation: {
        hi: 'Shree Balaji Traders ka bill #INV-2026-0418 (₹49,560) 14 Dec ko approve ho chuka hai.',
        en: 'Baseline bill #INV-2026-0418 from Shree Balaji Traders (₹49,560) approved on 14 Dec 2026.',
        source: 'template_fallback',
        numeralGuardOk: true,
      },
      decidedBy: 'owner',
      decidedAt: '2026-12-14T11:30:00.000Z',
      createdAt: '2026-12-14T11:25:00.000Z',
    },
    {
      id: `inv_seed_${workspaceId}_apex_hist_1`,
      workspaceId,
      sourceLabel: 'Seeded Baseline (Apex Nov)',
      contentSha256: 'seed_sha_apex_1',
      duplicateKey: buildDuplicateKey(validApexGstin, 'Apex Industrial Fasteners', 'APX/26-27/101', 'gst_tax_invoice'),
      docFamily: 'gst_tax_invoice',
      status: 'APPROVED',
      supplierName: 'Apex Industrial Fasteners',
      supplierGstin: validApexGstin,
      buyerGstin: validBuyerGstin,
      invoiceNumberRaw: 'APX/26-27/101',
      invoiceNumberNorm: normaliseInvoiceNumber('APX/26-27/101'),
      invoiceDate: '2026-11-20',
      grandTotalPaise: 1416000, // ₹14,160
      grandTotalFormatted: '₹14,160',
      extracted: {
        documentTitle: 'TAX INVOICE',
        supplierName: 'Apex Industrial Fasteners',
        supplierGstin: validApexGstin,
        buyerName: 'Kamal Hardware Store',
        buyerGstin: validBuyerGstin,
        invoiceNumber: 'APX/26-27/101',
        invoiceDate: '2026-11-20',
        placeOfSupply: 'Delhi (07)',
        lineItems: [{ description: 'SS Bolts M10', qty: '100', rate: '120.00', taxableValue: '12,000.00' }],
        subtotalTaxableValue: '12,000.00',
        gstRatePct: '18%',
        igstAmount: '2,160.00',
        taxTotal: '2,160.00',
        grandTotal: '14,160.00',
        amountInWords: 'Rupees Fourteen Thousand One Hundred Sixty Only',
        unparsedRows: [],
      },
      triage: {
        mode: 'decisions_api',
        docType: 'gst_tax_invoice',
        docTypeConfidence: 0.99,
        legibilityScore: 3,
        isHandwritten: false,
        injectionOrTamperProb: 0.01,
      },
      extractionMeta: { modelUsed: 'seed-baseline', escalated: false, durationMs: 0 },
      checks: [{ check: 'gstin_checksum', pass: true, severity: 'LOW', detail: `Valid GSTIN ${validApexGstin}` }],
      verdict: { tier: 'LOW', score: 0, failedHighCount: 0, failedMediumCount: 0, summary: 'Baseline settled bill.' },
      explanation: {
        hi: 'Apex Industrial Fasteners ka pichla bill ₹14,160 approved hai.',
        en: 'Prior Apex Industrial Fasteners bill for ₹14,160 approved.',
        source: 'template_fallback',
        numeralGuardOk: true,
      },
      decidedBy: 'owner',
      decidedAt: '2026-11-20T10:00:00.000Z',
      createdAt: '2026-11-20T09:55:00.000Z',
    },
    {
      id: `inv_seed_${workspaceId}_apex_hist_2`,
      workspaceId,
      sourceLabel: 'Seeded Baseline (Apex Dec)',
      contentSha256: 'seed_sha_apex_2',
      duplicateKey: buildDuplicateKey(validApexGstin, 'Apex Industrial Fasteners', 'APX/26-27/109', 'gst_tax_invoice'),
      docFamily: 'gst_tax_invoice',
      status: 'APPROVED',
      supplierName: 'Apex Industrial Fasteners',
      supplierGstin: validApexGstin,
      buyerGstin: validBuyerGstin,
      invoiceNumberRaw: 'APX/26-27/109',
      invoiceNumberNorm: normaliseInvoiceNumber('APX/26-27/109'),
      invoiceDate: '2026-12-05',
      grandTotalPaise: 1534000, // ₹15,340
      grandTotalFormatted: '₹15,340',
      extracted: {
        documentTitle: 'TAX INVOICE',
        supplierName: 'Apex Industrial Fasteners',
        supplierGstin: validApexGstin,
        buyerName: 'Kamal Hardware Store',
        buyerGstin: validBuyerGstin,
        invoiceNumber: 'APX/26-27/109',
        invoiceDate: '2026-12-05',
        placeOfSupply: 'Delhi (07)',
        lineItems: [{ description: 'Anchor Fasteners', qty: '130', rate: '100.00', taxableValue: '13,000.00' }],
        subtotalTaxableValue: '13,000.00',
        gstRatePct: '18%',
        igstAmount: '2,340.00',
        taxTotal: '2,340.00',
        grandTotal: '15,340.00',
        amountInWords: 'Rupees Fifteen Thousand Three Hundred Forty Only',
        unparsedRows: [],
      },
      triage: {
        mode: 'decisions_api',
        docType: 'gst_tax_invoice',
        docTypeConfidence: 0.99,
        legibilityScore: 3,
        isHandwritten: false,
        injectionOrTamperProb: 0.01,
      },
      extractionMeta: { modelUsed: 'seed-baseline', escalated: false, durationMs: 0 },
      checks: [{ check: 'gstin_checksum', pass: true, severity: 'LOW', detail: `Valid GSTIN ${validApexGstin}` }],
      verdict: { tier: 'LOW', score: 0, failedHighCount: 0, failedMediumCount: 0, summary: 'Baseline settled bill.' },
      explanation: {
        hi: 'Apex Industrial Fasteners ka pichla bill ₹15,340 approved hai.',
        en: 'Prior Apex Industrial Fasteners bill for ₹15,340 approved.',
        source: 'template_fallback',
        numeralGuardOk: true,
      },
      decidedBy: 'owner',
      decidedAt: '2026-12-05T10:00:00.000Z',
      createdAt: '2026-12-05T09:55:00.000Z',
    },
    {
      id: `inv_seed_${workspaceId}_balaji_clean_hist`,
      workspaceId,
      sourceLabel: 'Seeded Baseline (Balaji Nov)',
      contentSha256: 'seed_sha_balaji_nov',
      duplicateKey: buildDuplicateKey(validBalajiGstin, 'Shree Balaji Traders', 'INV-2026-0390', 'gst_tax_invoice'),
      docFamily: 'gst_tax_invoice',
      status: 'APPROVED',
      supplierName: 'Shree Balaji Traders',
      supplierGstin: validBalajiGstin,
      buyerGstin: validBuyerGstin,
      invoiceNumberRaw: 'INV-2026-0390',
      invoiceNumberNorm: normaliseInvoiceNumber('INV-2026-0390'),
      invoiceDate: '2026-11-28',
      grandTotalPaise: 4484000, // ₹44,840
      grandTotalFormatted: '₹44,840',
      extracted: {
        documentTitle: 'TAX INVOICE',
        supplierName: 'Shree Balaji Traders',
        supplierGstin: validBalajiGstin,
        buyerName: 'Kamal Hardware Store',
        buyerGstin: validBuyerGstin,
        invoiceNumber: 'INV-2026-0390',
        invoiceDate: '2026-11-28',
        placeOfSupply: 'Delhi (07)',
        lineItems: [{ description: 'PVC Conduit Pipes', qty: '100', rate: '380.00', taxableValue: '38,000.00' }],
        subtotalTaxableValue: '38,000.00',
        gstRatePct: '18%',
        cgstAmount: '3,420.00',
        sgstAmount: '3,420.00',
        taxTotal: '6,840.00',
        grandTotal: '44,840.00',
        amountInWords: 'Rupees Forty Four Thousand Eight Hundred Forty Only',
        unparsedRows: [],
      },
      triage: {
        mode: 'decisions_api',
        docType: 'gst_tax_invoice',
        docTypeConfidence: 0.99,
        legibilityScore: 3,
        isHandwritten: false,
        injectionOrTamperProb: 0.01,
      },
      extractionMeta: { modelUsed: 'seed-baseline', escalated: false, durationMs: 0 },
      checks: [{ check: 'gstin_checksum', pass: true, severity: 'LOW', detail: `Valid GSTIN ${validBalajiGstin}` }],
      verdict: { tier: 'LOW', score: 0, failedHighCount: 0, failedMediumCount: 0, summary: 'Baseline settled bill.' },
      explanation: {
        hi: 'Shree Balaji Traders ka pichla bill ₹44,840 approved hai.',
        en: 'Prior Shree Balaji Traders bill for ₹44,840 approved.',
        source: 'template_fallback',
        numeralGuardOk: true,
      },
      decidedBy: 'owner',
      decidedAt: '2026-11-28T15:00:00.000Z',
      createdAt: '2026-11-28T14:55:00.000Z',
    },
  ];
}
