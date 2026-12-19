/**
 * Feature: Zero-LLM Deterministic CSV Register Importer (`advisor/bulk-import.ts`)
 * Use Cases:
 * - Imports exported Tally, Zoho Books, Vyapar, or Excel CSV registers (Payables, Receivables,
 *   GST Filings) using RFC-4180 parsing and exact `BigInt` paise arithmetic (0 LLM tokens).
 * - Automatically detects register kind from column headers and runs full deterministic Payables
 *   verification checks (GSTIN mod-36 checksum, tax split, duplicate lookup, vendor memory).
 */
import { createHash, randomUUID } from 'node:crypto';
import { renderDeterministicExplanation } from '../checks/deterministic-explain.js';
import { parseIndianDateUtcMs } from '../checks/dates.js';
import { checkVendorGstinConsistency } from '../checks/gstin-registry.js';
import { formatPaiseINR, parseAmountToPaise } from '../checks/money.js';
import { runAllVerificationChecks } from '../checks/run-checks.js';
import { logCall } from '../config/logger.js';
import type { ExtractedInvoice, InvoiceRecord, TriageResult } from '../schemas/invoice.js';
import type { InvoiceStore } from '../store/types.js';
import {
  type GstFilingStatus,
  type ReceivableStatus,
  upsertWorkspaceGstFiling,
  upsertWorkspaceReceivable,
} from '../store/workspace-data.js';

export type CsvRegisterKind = 'payables' | 'receivables' | 'gst_filings';

export interface CsvImportResult {
  kind: CsvRegisterKind;
  importedCount: number;
  flaggedCount: number;
  skippedCount: number;
  errors: string[];
}

const MAX_CSV_DATA_ROWS = 200;

/**
 * Parses RFC-4180 CSV text into rows of trimmed string cells (handles quoted commas and escaped quotes).
 */
export function parseCsvRows(rawText: string): string[][] {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }
  return rows;
}

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Detects whether a CSV export is a GST filing summary, customer receivable ledger, or purchase register.
 */
export function detectCsvRegisterKind(headers: readonly string[]): CsvRegisterKind {
  const joined = headers.map(normalizeHeader).join(' ');
  if (/\b(arn|return_type|gstr|period_code|output_tax)\b/.test(joined)) {
    return 'gst_filings';
  }
  if (/\b(customer|receivable|due_date|buyer_name|debtor|overdue)\b/.test(joined)) {
    return 'receivables';
  }
  return 'payables';
}

function mapRowByHeaders(headers: readonly string[], values: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < headers.length; i += 1) {
    const key = normalizeHeader(headers[i] ?? '');
    if (key) out[key] = (values[i] ?? '').trim();
  }
  return out;
}

function pickCol(row: Record<string, string>, candidates: readonly string[]): string {
  for (const c of candidates) {
    const val = row[c];
    if (val !== undefined && val.length > 0) return val;
  }
  return '';
}

function formatIsoFromIndianOrToday(rawDate: string): string {
  const ms = parseIndianDateUtcMs(rawDate);
  if (ms === null) return new Date().toISOString().slice(0, 10);
  return new Date(ms).toISOString().slice(0, 10);
}

const SYNTHETIC_CSV_TRIAGE: TriageResult = {
  mode: 'decisions_api',
  docType: 'gst_tax_invoice',
  docTypeConfidence: 1,
  legibilityScore: 3,
  isHandwritten: false,
  injectionOrTamperProb: 0,
};

/**
 * Imports up to 200 rows from a CSV register directly into Payables, Receivables, or GST Filings.
 */
export async function importCsvRegister(input: {
  workspaceId: string;
  csvText: string;
  kind?: 'auto' | CsvRegisterKind;
  store: InvoiceStore;
}): Promise<CsvImportResult> {
  const rows = parseCsvRows(input.csvText);
  if (rows.length < 2) {
    throw new Error('CSV must include a header row and at least one data row.');
  }

  const headers = rows[0]!;
  const kind: CsvRegisterKind =
    input.kind && input.kind !== 'auto' ? input.kind : detectCsvRegisterKind(headers);
  const dataRows = rows.slice(1, MAX_CSV_DATA_ROWS + 1);

  logCall('importCsvRegister', {
    workspaceId: input.workspaceId,
    kind,
    rowCount: dataRows.length,
  });

  let importedCount = 0;
  let flaggedCount = 0;
  let skippedCount = 0;
  const errors: string[] = [];

  if (kind === 'payables') {
    const existingList = (await input.store.listInvoices(input.workspaceId, 100)).items;

    for (let idx = 0; idx < dataRows.length; idx += 1) {
      const r = mapRowByHeaders(headers, dataRows[idx]!);
      const supplierName = pickCol(r, ['supplier_name', 'supplier', 'vendor_name', 'vendor', 'party_name', 'party']);
      const invoiceNumber = pickCol(r, ['invoice_number', 'invoice_no', 'inv_no', 'bill_no', 'voucher_no']);
      const grandTotalRaw = pickCol(r, ['grand_total', 'total_amount', 'total', 'amount', 'bill_amount']);

      if (!supplierName || !invoiceNumber || !grandTotalRaw) {
        skippedCount += 1;
        errors.push(`Row ${idx + 2}: missing supplier, invoice number, or total.`);
        continue;
      }

      const supplierGstin = pickCol(r, ['supplier_gstin', 'vendor_gstin', 'gstin', 'gstin_uin']).toUpperCase();
      const buyerGstin = pickCol(r, ['buyer_gstin', 'company_gstin']).toUpperCase();
      const invoiceDate = formatIsoFromIndianOrToday(
        pickCol(r, ['invoice_date', 'date', 'bill_date']),
      );
      const placeOfSupply = pickCol(r, ['place_of_supply', 'pos', 'state']);
      const gstRatePct = pickCol(r, ['gst_rate_pct', 'gst_rate', 'tax_rate', 'rate_pct']);
      const cgstRaw = pickCol(r, ['cgst', 'cgst_amount']);
      const sgstRaw = pickCol(r, ['sgst', 'sgst_amount']);
      const igstRaw = pickCol(r, ['igst', 'igst_amount']);
      const taxTotalRaw = pickCol(r, ['tax_total', 'gst_amount', 'total_tax']);
      let subtotalRaw = pickCol(r, ['subtotal', 'taxable_value', 'subtotal_taxable_value', 'basic_amount']);

      const grandP = parseAmountToPaise(grandTotalRaw);
      if (!grandP.ok) {
        skippedCount += 1;
        errors.push(`Row ${idx + 2}: unreadable total "${grandTotalRaw}".`);
        continue;
      }
      if (!subtotalRaw) {
        const taxSum = [cgstRaw, sgstRaw, igstRaw, taxTotalRaw]
          .map((v) => parseAmountToPaise(v))
          .reduce((acc, res, i) => {
            if (i === 3 && acc > 0n) return acc;
            return res.ok ? acc + res.paise : acc;
          }, 0n);
        subtotalRaw = formatPaiseINR(grandP.paise - taxSum).replace(/^₹/, '');
      }

      const extracted: ExtractedInvoice = {
        documentTitle: 'TAX INVOICE',
        supplierName,
        supplierGstin,
        buyerGstin,
        invoiceNumber,
        invoiceDate,
        placeOfSupply,
        lineItems: [
          {
            description: pickCol(r, ['description', 'item', 'particulars']) || 'Imported register line',
            hsnSac: pickCol(r, ['hsn', 'hsn_sac']),
            qty: '1',
            rate: subtotalRaw,
            taxableValue: subtotalRaw,
          },
        ],
        subtotalTaxableValue: subtotalRaw,
        gstRatePct: gstRatePct || undefined,
        cgstAmount: cgstRaw || undefined,
        sgstAmount: sgstRaw || undefined,
        igstAmount: igstRaw || undefined,
        taxTotal: taxTotalRaw || undefined,
        grandTotal: grandTotalRaw,
        amountInWords: pickCol(r, ['amount_in_words']) || undefined,
        unparsedRows: [],
      };

      const pre = runAllVerificationChecks({
        extracted,
        triage: SYNTHETIC_CSV_TRIAGE,
        duplicateMatch: null,
        priorApprovedPaise: [],
      });

      const [dup, priorTotals] = await Promise.all([
        input.store.findDuplicate(input.workspaceId, pre.duplicateKey, pre.fallbackDuplicateKey),
        input.store.listSupplierApprovedTotals(input.workspaceId, supplierGstin, supplierName),
      ]);

      const consistency = checkVendorGstinConsistency(supplierName, supplierGstin, existingList);
      const verified = runAllVerificationChecks({
        extracted,
        triage: SYNTHETIC_CSV_TRIAGE,
        duplicateMatch: dup,
        priorApprovedPaise: priorTotals,
        extraChecks: consistency ? [consistency] : [],
      });

      const explanation = renderDeterministicExplanation(
        extracted,
        verified.docFamily,
        verified.grandTotalFormatted,
        verified.checks,
        verified.verdict,
      );

      const now = new Date().toISOString();
      const id = `inv_csv_${randomUUID().slice(0, 10)}`;
      const contentSha256 = createHash('sha256')
        .update(`csv|${input.workspaceId}|${verified.duplicateKey}|${idx}|${now}`)
        .digest('hex');

      const record: InvoiceRecord = {
        id,
        workspaceId: input.workspaceId,
        sourceLabel: `CSV Import: ${invoiceNumber}`,
        contentSha256,
        duplicateKey: verified.duplicateKey,
        docFamily: verified.docFamily,
        status: 'PENDING_APPROVAL',
        supplierName,
        supplierGstin,
        buyerGstin,
        invoiceNumberRaw: invoiceNumber,
        invoiceNumberNorm: verified.invoiceNumberNorm,
        invoiceDate,
        grandTotalPaise: verified.grandTotalPaise,
        grandTotalFormatted: verified.grandTotalFormatted,
        extracted,
        triage: SYNTHETIC_CSV_TRIAGE,
        extractionMeta: { modelUsed: 'csv-deterministic', escalated: false, durationMs: 0 },
        checks: verified.checks,
        verdict: verified.verdict,
        exposure: verified.exposure,
        explanation,
        createdAt: now,
      };

      await input.store.saveInvoice(record, {
        id: `evt_${randomUUID().slice(0, 10)}`,
        workspaceId: input.workspaceId,
        invoiceId: id,
        action: 'INVOICE_ANALYZED',
        actor: 'system',
        metadata: { source: 'csv_import' },
        createdAt: now,
      });

      existingList.unshift(record);
      importedCount += 1;
      if (verified.verdict.tier === 'HIGH' || verified.verdict.tier === 'MEDIUM') {
        flaggedCount += 1;
      }
    }
  } else if (kind === 'receivables') {
    const todayMs = Date.now();
    for (let idx = 0; idx < dataRows.length; idx += 1) {
      const r = mapRowByHeaders(headers, dataRows[idx]!);
      const partyName = pickCol(r, ['party_name', 'customer_name', 'customer', 'buyer_name', 'party']);
      const invoiceNumber = pickCol(r, ['invoice_number', 'invoice_no', 'inv_no', 'bill_no']);
      const amountRaw = pickCol(r, ['amount', 'grand_total', 'total', 'receivable_amount', 'balance_due']);
      if (!partyName || !invoiceNumber || !amountRaw) {
        skippedCount += 1;
        errors.push(`Row ${idx + 2}: missing customer name, invoice number, or amount.`);
        continue;
      }
      const amtP = parseAmountToPaise(amountRaw);
      if (!amtP.ok || amtP.paise <= 0n) {
        skippedCount += 1;
        errors.push(`Row ${idx + 2}: invalid amount "${amountRaw}".`);
        continue;
      }

      const invoiceDate = formatIsoFromIndianOrToday(pickCol(r, ['invoice_date', 'date']));
      const dueDate = formatIsoFromIndianOrToday(pickCol(r, ['due_date']) || invoiceDate);
      const dueMs = parseIndianDateUtcMs(dueDate) ?? todayMs;
      const rawStatus = pickCol(r, ['status']).toUpperCase();
      let status: ReceivableStatus =
        rawStatus === 'PAID' ? 'PAID' : rawStatus === 'OVERDUE' ? 'OVERDUE' : 'UNPAID';
      let daysOverdue = Number.parseInt(pickCol(r, ['days_overdue', 'overdue_days']) || '0', 10) || 0;
      if (status !== 'PAID' && dueMs < todayMs && daysOverdue === 0) {
        daysOverdue = Math.max(0, Math.floor((todayMs - dueMs) / 86_400_000));
        if (daysOverdue > 0) status = 'OVERDUE';
      }

      const saved = await upsertWorkspaceReceivable(input.workspaceId, {
        partyName,
        partyGstin: pickCol(r, ['party_gstin', 'customer_gstin', 'gstin']).toUpperCase(),
        contactName: pickCol(r, ['contact_name', 'contact', 'owner']) || partyName,
        email: pickCol(r, ['email', 'contact_email']) || 'billing@customer.in',
        phone: pickCol(r, ['phone', 'mobile', 'whatsapp']),
        invoiceNumber,
        invoiceDate,
        dueDate,
        amountPaise: Number(amtP.paise),
        amountFormatted: formatPaiseINR(amtP.paise),
        status,
        daysOverdue: status === 'PAID' ? 0 : daysOverdue,
        ...(status === 'PAID' ? { paidAt: invoiceDate } : {}),
      });

      importedCount += 1;
      if (saved.status === 'OVERDUE') flaggedCount += 1;
    }
  } else {
    for (let idx = 0; idx < dataRows.length; idx += 1) {
      const r = mapRowByHeaders(headers, dataRows[idx]!);
      const rawType = pickCol(r, ['return_type', 'return', 'form']).toUpperCase();
      const returnType: 'GSTR-1' | 'GSTR-3B' = rawType.includes('1') ? 'GSTR-1' : 'GSTR-3B';
      const periodLabel = pickCol(r, ['period_label', 'period', 'month']);
      const taxRaw = pickCol(r, ['output_tax', 'tax_payable', 'tax_amount', 'amount']) || '0';
      if (!periodLabel) {
        skippedCount += 1;
        errors.push(`Row ${idx + 2}: missing GST return period label.`);
        continue;
      }

      const taxP = parseAmountToPaise(taxRaw);
      const outputTaxPaise = taxP.ok && taxP.paise >= 0n ? taxP.paise : 0n;
      const rawStatus = pickCol(r, ['status']).toUpperCase();
      const status: GstFilingStatus =
        rawStatus === 'FILED'
          ? 'FILED'
          : rawStatus === 'OVERDUE'
            ? 'OVERDUE'
            : rawStatus === 'DUE_SOON'
              ? 'DUE_SOON'
              : 'UPCOMING';
      const dueDate = formatIsoFromIndianOrToday(pickCol(r, ['due_date']));
      const arn = pickCol(r, ['arn', 'acknowledgement_no']);
      const periodCode =
        pickCol(r, ['period_code']) || `${dueDate.slice(5, 7)}${dueDate.slice(0, 4)}`;

      const saved = await upsertWorkspaceGstFiling(input.workspaceId, {
        returnType,
        periodLabel,
        periodCode,
        dueDate,
        status,
        outputTaxPaise: Number(outputTaxPaise),
        outputTaxFormatted: formatPaiseINR(outputTaxPaise),
        ...(arn ? { arn } : {}),
        ...(status === 'FILED' ? { filedAt: formatIsoFromIndianOrToday(pickCol(r, ['filed_at', 'filing_date'])) } : {}),
      });

      importedCount += 1;
      if (saved.status === 'OVERDUE' || saved.status === 'DUE_SOON') flaggedCount += 1;
    }
  }

  return { kind, importedCount, flaggedCount, skippedCount, errors };
}
