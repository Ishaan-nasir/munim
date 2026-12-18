/**
 * Feature: Invoice Extraction, Check Result & API DTO Schemas (`schemas/invoice.ts`)
 * Use Cases:
 * - Defines the strict JSON Schema passed to Gemini Interactions API for Indian GST & kacha bills.
 * - Validates untrusted LLM JSON output with Zod (`string` amounts at LLM boundary per [ADR-001]).
 * - Defines uniform CheckResult (`{ check, pass, severity, detail }`), RiskVerdict, TriageResult,
 *   InvoiceRecord, and explicit DTO projection so internal fields never leak to browsers.
 */
import { z } from 'zod';

export type DocumentFamily =
  | 'gst_tax_invoice'
  | 'kacha_bill'
  | 'credit_note'
  | 'debit_note'
  | 'purchase_order';

export type CheckSeverity = 'HIGH' | 'MEDIUM' | 'LOW';

export interface CheckResult {
  check: string;
  pass: boolean;
  severity: CheckSeverity;
  detail: string;
  skipped?: boolean;
  meta?: Record<string, string | number | boolean>;
}

export type RiskVerdictTier = 'LOW' | 'MEDIUM' | 'HIGH';

export interface RiskVerdict {
  tier: RiskVerdictTier;
  score: number;
  failedHighCount: number;
  failedMediumCount: number;
  summary: string;
}

export interface FinancialExposureSummary {
  duplicateExposurePaise: number;
  duplicateExposureFormatted: string;
  blockedItcPaise: number;
  blockedItcFormatted: string;
  overchargePaise: number;
  overchargeFormatted: string;
  totalAtRiskPaise: number;
  totalAtRiskFormatted: string;
  eligibleItcPaise: number;
  eligibleItcFormatted: string;
}

export interface TriageResult {
  mode: 'decisions_api' | 'fallback_skipped';
  docType: 'gst_tax_invoice' | 'kacha_bill' | 'credit_note' | 'purchase_order' | 'not_a_bill' | 'unknown';
  docTypeConfidence: number;
  legibilityScore: number; // 0..3
  isHandwritten: boolean;
  injectionOrTamperProb: number;
}

export interface ExplanationPayload {
  hi: string;
  en: string;
  source: 'llm_verified' | 'template_fallback';
  numeralGuardOk: boolean;
}

export type InvoiceStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'VOIDED';

export interface ExtractedLineItem {
  description: string;
  hsnSac?: string;
  qty?: string;
  rate?: string;
  taxRatePct?: string;
  taxableValue?: string;
  cgst?: string;
  sgst?: string;
  igst?: string;
}

export interface ExtractedInvoice {
  documentTitle?: string;
  supplierName: string;
  supplierGstin?: string;
  buyerName?: string;
  buyerGstin?: string;
  invoiceNumber: string;
  invoiceDate?: string;
  placeOfSupply?: string;
  lineItems: ExtractedLineItem[];
  subtotalTaxableValue: string;
  gstRatePct?: string;
  cgstAmount?: string;
  sgstAmount?: string;
  igstAmount?: string;
  taxTotal?: string;
  roundOff?: string;
  grandTotal: string;
  amountInWords?: string;
  unparsedRows: string[];
}

export const extractedLineItemSchema = z.object({
  description: z.string().trim().min(1).default('Item'),
  hsnSac: z.string().trim().optional(),
  qty: z.string().trim().optional(),
  rate: z.string().trim().optional(),
  taxRatePct: z.string().trim().optional(),
  taxableValue: z.string().trim().optional(),
  cgst: z.string().trim().optional(),
  sgst: z.string().trim().optional(),
  igst: z.string().trim().optional(),
});

export const extractedInvoiceSchema = z.object({
  documentTitle: z.string().trim().optional(),
  supplierName: z.string().trim().min(1),
  supplierGstin: z.string().trim().optional(),
  buyerName: z.string().trim().optional(),
  buyerGstin: z.string().trim().optional(),
  invoiceNumber: z.string().trim().min(1),
  invoiceDate: z.string().trim().optional(),
  placeOfSupply: z.string().trim().optional(),
  lineItems: z.array(extractedLineItemSchema).default([]),
  subtotalTaxableValue: z.string().trim().min(1),
  gstRatePct: z.string().trim().optional(),
  cgstAmount: z.string().trim().optional(),
  sgstAmount: z.string().trim().optional(),
  igstAmount: z.string().trim().optional(),
  taxTotal: z.string().trim().optional(),
  roundOff: z.string().trim().optional(),
  grandTotal: z.string().trim().min(1),
  amountInWords: z.string().trim().optional(),
  unparsedRows: z.array(z.string()).default([]),
});

/**
 * JSON Schema passed directly to Gemini Interactions API `response_format.schema`.
 * Every money/qty/rate field is typed as string so Gemini transcribes verbatim without computing.
 */
export const INVOICE_EXTRACTION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    documentTitle: {
      type: 'string',
      description: 'Printed heading on the document, e.g. TAX INVOICE, KACHA BILL, PURCHASE ORDER, CREDIT NOTE',
    },
    supplierName: { type: 'string', description: 'Seller / supplier business name' },
    supplierGstin: { type: 'string', description: '15-character supplier GSTIN if printed, else empty string' },
    buyerName: { type: 'string', description: 'Buyer / Bill-To business name if present' },
    buyerGstin: { type: 'string', description: '15-character buyer GSTIN if printed, else empty string' },
    invoiceNumber: { type: 'string', description: 'Invoice or bill number verbatim as printed/written' },
    invoiceDate: { type: 'string', description: 'Invoice date verbatim or YYYY-MM-DD' },
    placeOfSupply: { type: 'string', description: 'Place of supply state name or code if printed' },
    lineItems: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          description: { type: 'string' },
          hsnSac: { type: 'string' },
          qty: { type: 'string', description: 'Quantity as printed/written string' },
          rate: { type: 'string', description: 'Unit price rate as string (not tax %)' },
          taxRatePct: { type: 'string', description: 'Per-line GST % if printed, e.g. 18 or 9+9' },
          taxableValue: { type: 'string', description: 'Line taxable amount before tax as string' },
          cgst: { type: 'string' },
          sgst: { type: 'string' },
          igst: { type: 'string' },
        },
        required: ['description'],
      },
    },
    subtotalTaxableValue: { type: 'string', description: 'Total taxable value before GST as string' },
    gstRatePct: { type: 'string', description: 'Header GST percentage if single-rate, e.g. 18 or 18%' },
    cgstAmount: { type: 'string', description: 'Total CGST amount as string' },
    sgstAmount: { type: 'string', description: 'Total SGST amount as string' },
    igstAmount: { type: 'string', description: 'Total IGST amount as string' },
    taxTotal: { type: 'string', description: 'Total GST tax amount as string' },
    roundOff: { type: 'string', description: 'Round off adjustment as string, e.g. (-)0.34 or 0.50' },
    grandTotal: { type: 'string', description: 'Final invoice grand total in figures as string' },
    amountInWords: { type: 'string', description: 'Amount chargeable in words verbatim' },
    unparsedRows: {
      type: 'array',
      items: { type: 'string' },
      description: 'Any illegible or ambiguous rows',
    },
  },
  required: ['supplierName', 'invoiceNumber', 'subtotalTaxableValue', 'grandTotal', 'lineItems'],
} as const;

export interface InvoiceRecord {
  id: string;
  workspaceId: string;
  sourceLabel: string;
  contentSha256: string;
  duplicateKey: string;
  docFamily: DocumentFamily;
  status: InvoiceStatus;
  supplierName: string;
  supplierGstin: string;
  buyerGstin: string;
  invoiceNumberRaw: string;
  invoiceNumberNorm: string;
  invoiceDate: string;
  grandTotalPaise: number;
  grandTotalFormatted: string;
  extracted: ExtractedInvoice;
  triage: TriageResult;
  extractionMeta: {
    modelUsed: string;
    escalated: boolean;
    durationMs: number;
  };
  checks: CheckResult[];
  verdict: RiskVerdict;
  exposure?: FinancialExposureSummary;
  explanation: ExplanationPayload;
  decisionNote?: string;
  duplicateOverrideReason?: string;
  decidedBy?: string;
  decidedAt?: string;
  voidReason?: string;
  voidedAt?: string;
  createdAt: string;
}

export interface AuditEvent {
  id: string;
  workspaceId: string;
  invoiceId: string;
  action: 'INVOICE_ANALYZED' | 'VOICE_SESSION_MINTED' | 'DECISION_RECORDED' | 'INVOICE_VOIDED';
  actor: 'system' | 'owner';
  metadata: Record<string, string | number | boolean>;
  createdAt: string;
}

export const decisionRequestSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().trim().max(400).optional(),
  duplicateOverrideReason: z.string().trim().max(300).optional(),
});

export const voidRequestSchema = z.object({
  reason: z.string().trim().min(3).max(400),
});

/**
 * Explicit DTO serializer ensuring only safe, intended fields leave the API boundary.
 */
export function toInvoiceDto(rec: InvoiceRecord): InvoiceRecord {
  return {
    id: rec.id,
    workspaceId: rec.workspaceId,
    sourceLabel: rec.sourceLabel,
    contentSha256: rec.contentSha256,
    duplicateKey: rec.duplicateKey,
    docFamily: rec.docFamily,
    status: rec.status,
    supplierName: rec.supplierName,
    supplierGstin: rec.supplierGstin,
    buyerGstin: rec.buyerGstin,
    invoiceNumberRaw: rec.invoiceNumberRaw,
    invoiceNumberNorm: rec.invoiceNumberNorm,
    invoiceDate: rec.invoiceDate,
    grandTotalPaise: rec.grandTotalPaise,
    grandTotalFormatted: rec.grandTotalFormatted,
    extracted: rec.extracted,
    triage: rec.triage,
    extractionMeta: rec.extractionMeta,
    checks: rec.checks,
    verdict: rec.verdict,
    ...(rec.exposure ? { exposure: rec.exposure } : {}),
    explanation: rec.explanation,
    ...(rec.decisionNote ? { decisionNote: rec.decisionNote } : {}),
    ...(rec.duplicateOverrideReason ? { duplicateOverrideReason: rec.duplicateOverrideReason } : {}),
    ...(rec.decidedBy ? { decidedBy: rec.decidedBy } : {}),
    ...(rec.decidedAt ? { decidedAt: rec.decidedAt } : {}),
    ...(rec.voidReason ? { voidReason: rec.voidReason } : {}),
    ...(rec.voidedAt ? { voidedAt: rec.voidedAt } : {}),
    createdAt: rec.createdAt,
  };
}
