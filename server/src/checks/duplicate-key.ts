/**
 * Feature: FY-Aware Duplicate Invoice Key Normalizer (`checks/duplicate-key.ts`)
 * Use Cases:
 * - Canonicalizes supplier GSTIN + invoice number so punctuation, slashes, spaces, leading zeros,
 *   and financial-year variations (`26-27` == `2026-27` == `FY26-27`) collapse to the same key,
 *   while distinct financial years (`25-26` vs `26-27`) and credit/debit notes stay separate.
 */
import { logCall } from '../config/logger.js';
import type { DocumentFamily } from '../schemas/invoice.js';

const YEAR_TOKEN = /^(?:FY)?(\d{2}|(?:19|20)\d{2})$/;
const BARE_YEAR_TOKEN = /^(\d{2}|(?:19|20)\d{2})$/;

function lastTwoDigits(year: string): number {
  return parseInt(year.slice(-2), 10);
}

function twoDigits(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

/**
 * Normalizes an invoice number cleanly across punctuation, leading zeros, and FY notation.
 */
export function normaliseInvoiceNumber(raw: string): string {
  const tokens = raw
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((t) => t.length > 0);

  const segments: string[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!;
    if (tok === 'FY') continue;

    const first = YEAR_TOKEN.exec(tok);
    const nextTok = tokens[i + 1];
    const second = nextTok === undefined ? null : BARE_YEAR_TOKEN.exec(nextTok);
    if (first && second) {
      const y1 = lastTwoDigits(first[1]!);
      const y2 = lastTwoDigits(second[1]!);
      if ((y1 + 1) % 100 === y2) {
        segments.push(`FY${twoDigits(y1)}${twoDigits(y2)}`);
        i += 1;
        continue;
      }
    }

    if (/^\d+$/.test(tok)) {
      segments.push(tok.replace(/^0+(?=\d)/, ''));
    } else {
      segments.push(tok);
    }
  }

  return segments.length === 0 ? raw.trim().toUpperCase() : segments.join('/');
}

/**
 * Classifies document family from its printed heading and optional triage hint.
 */
export function resolveDocumentFamily(
  documentTitle: string | undefined,
  triageDocType?: string,
  hasSupplierGstin?: boolean,
): DocumentFamily {
  const title = (documentTitle ?? '').toLowerCase();
  if (/purchase\s*order|\bp\.?o\.?\b/.test(title)) return 'purchase_order';
  if (/credit\s*note/.test(title)) return 'credit_note';
  if (/debit\s*note/.test(title)) return 'debit_note';
  if (/kacha|kachcha|estimate|rough/.test(title)) return 'kacha_bill';

  if (triageDocType === 'purchase_order') return 'purchase_order';
  if (triageDocType === 'credit_note') return 'credit_note';
  if (triageDocType === 'kacha_bill' || !hasSupplierGstin) return 'kacha_bill';
  return 'gst_tax_invoice';
}

/**
 * Builds a deterministic workspace-agnostic duplicate key from supplier identity, invoice number, and family.
 */
export function buildDuplicateKey(
  supplierGstin: string | undefined,
  supplierName: string,
  invoiceNumber: string,
  family: DocumentFamily,
): string {
  logCall('buildDuplicateKey', { supplierGstin, supplierName, invoiceNumber, family });
  const normInv = normaliseInvoiceNumber(invoiceNumber);
  const cleanGstin = (supplierGstin ?? '').trim().toUpperCase();
  const partyPart = cleanGstin
    ? `GSTIN:${cleanGstin}`
    : `NAME:${supplierName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
  const bucket = family === 'credit_note' || family === 'debit_note' ? family : 'bill';
  return `${bucket}|${partyPart}|${normInv}`;
}

/**
 * Builds a secondary name-normalized duplicate key so invoices with a tweaked/bad GSTIN digit
 * still match previously paid or pending bills from the same supplier and invoice number.
 */
export function buildFallbackDuplicateKey(
  supplierName: string,
  invoiceNumber: string,
  family: DocumentFamily,
): string {
  const normInv = normaliseInvoiceNumber(invoiceNumber);
  const normSupplier = supplierName
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]+/g, ' ')
    .replace(/\b(PVT|PRIVATE|LTD|LIMITED|LLP|CO|COMPANY|M\/S|MS)\b/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '');
  const bucket = family === 'credit_note' || family === 'debit_note' ? family : 'bill';
  return `${bucket}|NAME:${normSupplier || 'UNKNOWN'}|${normInv}`;
}
