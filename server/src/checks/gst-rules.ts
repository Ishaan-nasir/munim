/**
 * Feature: GST Slab & Intra/Inter-State Tax Split Rules (`checks/gst-rules.ts`)
 * Use Cases:
 * - Date-aware Indian GST slab validation:
 *   - Pre-22 Sep 2025: {0, 0.25, 3, 5, 12, 18, 28}%
 *   - From 22 Sep 2025 (GST 2.0 / CBIC Notification No. 09/2025): {0, 0.25, 3, 5, 18, 40}%
 * - Uses Place of Supply first (IGST Act Sec 7/8), falling back to buyer GSTIN state code only when missing.
 * - Verifies `taxTotal ≈ subtotal × gstRate` in pure `BigInt` paise.
 */
import { logCall } from '../config/logger.js';
import {
  GST_2_REFORM_UTC_MS,
  POST_REFORM_GST_SLABS_BP,
  PRE_REFORM_GST_SLABS_BP,
  TAX_TOLERANCE_PAISE,
} from '../config/models.js';
import type { CheckResult, DocumentFamily, ExtractedInvoice } from '../schemas/invoice.js';
import { parseIndianDateUtcMs } from './dates.js';
import {
  absBigInt,
  formatPaiseINR,
  mulDivRoundHalfUp,
  parseAmountToPaise,
  parseRateToBasisPoints,
} from './money.js';

const STATE_NAME_TO_CODE: Record<string, string> = {
  'jammu and kashmir': '01', 'himachal pradesh': '02', 'punjab': '03', 'chandigarh': '04',
  'uttarakhand': '05', 'haryana': '06', 'delhi': '07', 'new delhi': '07', 'rajasthan': '08',
  'uttar pradesh': '09', 'bihar': '10', 'sikkim': '11', 'arunachal pradesh': '12',
  'nagaland': '13', 'manipur': '14', 'mizoram': '15', 'tripura': '16', 'meghalaya': '17',
  'assam': '18', 'west bengal': '19', 'jharkhand': '20', 'odisha': '21', 'orissa': '21',
  'chhattisgarh': '22', 'madhya pradesh': '23', 'gujarat': '24', 'dadra': '26',
  'maharashtra': '27', 'karnataka': '29', 'goa': '30', 'lakshadweep': '31',
  'kerala': '32', 'tamil nadu': '33', 'puducherry': '34', 'andaman': '35',
  'telangana': '36', 'andhra pradesh': '37', 'ladakh': '38',
};

/**
 * Extracts a 2-digit GST state code from a `placeOfSupply` string (either leading digits or Indian state name).
 */
export function resolvePlaceOfSupplyStateCode(pos: string | undefined): string | null {
  if (!pos) return null;
  const trimmed = pos.trim();
  const codeMatch = /\b(0[1-9]|[12][0-9]|3[0-8])\b/.exec(trimmed);
  if (codeMatch) return codeMatch[1]!;
  const lower = trimmed.toLowerCase();
  for (const [name, code] of Object.entries(STATE_NAME_TO_CODE)) {
    if (lower.includes(name)) return code;
  }
  return null;
}

/**
 * Checks GST rate slabs, CGST/SGST vs. IGST intra/inter-state rules, and tax arithmetic.
 */
export function checkGstRules(
  invoice: ExtractedInvoice,
  docFamily: DocumentFamily,
  subtotalPaise: bigint | null,
  taxTotalPaise: bigint,
  homeStateCode?: string,
): CheckResult {
  logCall('checkGstRules', {
    invoiceNumber: invoice.invoiceNumber,
    docFamily,
    gstRatePct: invoice.gstRatePct,
  });

  if (docFamily === 'kacha_bill' && taxTotalPaise === 0n && !invoice.gstRatePct) {
    return {
      check: 'gst_rate_and_split',
      pass: true,
      severity: 'LOW',
      detail: 'No GST charged on informal kacha bill.',
    };
  }

  const issues: string[] = [];

  // 1. Validate rates (date-aware for 22 Sep 2025 GST 2.0 reform)
  const parsedDateMs = parseIndianDateUtcMs(invoice.invoiceDate ?? '');
  const isPreReform = parsedDateMs !== null && parsedDateMs < GST_2_REFORM_UTC_MS;
  const activeSlabs = isPreReform ? PRE_REFORM_GST_SLABS_BP : POST_REFORM_GST_SLABS_BP;
  const slabLabel = isPreReform
    ? '{0, 0.25, 3, 5, 12, 18, 28}% (pre-22 Sep 2025)'
    : '{0, 0.25, 3, 5, 18, 40}% (from 22 Sep 2025)';

  const rateCandidates: string[] = [];
  if (invoice.gstRatePct) rateCandidates.push(invoice.gstRatePct);
  for (const line of invoice.lineItems) {
    if (line.taxRatePct) rateCandidates.push(line.taxRatePct);
  }

  let primaryRateBp: bigint | null = null;
  for (const rawRate of rateCandidates) {
    const parsed = parseRateToBasisPoints(rawRate);
    if (!parsed.ok) {
      issues.push(`Unreadable GST rate "${rawRate}"`);
      continue;
    }
    if (!activeSlabs.has(parsed.value)) {
      const pctStr = (Number(parsed.value) / 100).toString();
      issues.push(`GST rate ${pctStr}% is not in permitted Indian GST slabs ${slabLabel}`);
    } else if (primaryRateBp === null) {
      primaryRateBp = parsed.value;
    }
  }

  // 2. Check CGST == SGST and intra-state vs inter-state split
  const cgst = parseAmountToPaise(invoice.cgstAmount);
  const sgst = parseAmountToPaise(invoice.sgstAmount);
  const igst = parseAmountToPaise(invoice.igstAmount);
  const cgstP = cgst.ok ? cgst.paise : 0n;
  const sgstP = sgst.ok ? sgst.paise : 0n;
  const igstP = igst.ok ? igst.paise : 0n;

  if ((cgstP > 0n || sgstP > 0n) && absBigInt(cgstP - sgstP) > 100n) {
    issues.push(`CGST (${formatPaiseINR(cgstP)}) must equal SGST (${formatPaiseINR(sgstP)})`);
  }
  if ((cgstP > 0n || sgstP > 0n) && igstP > 0n) {
    issues.push('Invoice charges both CGST/SGST and IGST simultaneously');
  }

  // Place of Supply determines intra vs inter-state under IGST Act Sec 7/8;
  // fall back to buyer GSTIN state code, then workspace configured Home State if absent.
  const supplierState = (invoice.supplierGstin ?? '').trim().slice(0, 2);
  const buyerState =
    resolvePlaceOfSupplyStateCode(invoice.placeOfSupply) ||
    (invoice.buyerGstin ?? '').trim().slice(0, 2) ||
    (homeStateCode ?? '').trim().slice(0, 2) ||
    '';

  if (/^\d{2}$/.test(supplierState) && /^\d{2}$/.test(buyerState) && taxTotalPaise > 0n) {
    const isIntra = supplierState === buyerState;
    if (isIntra && igstP > 0n) {
      issues.push(
        `Intra-state supply (state ${supplierState} -> ${buyerState}) must charge CGST+SGST, not IGST`,
      );
    }
    if (!isIntra && (cgstP > 0n || sgstP > 0n)) {
      issues.push(
        `Inter-state supply (state ${supplierState} -> ${buyerState}) must charge IGST, not CGST+SGST`,
      );
    }
  }

  // 3. Reconcile subtotal * primaryRate == taxTotal (when single header rate applies)
  const hasLineRates = invoice.lineItems.some((l) => Boolean(l.taxRatePct));
  if (
    primaryRateBp !== null &&
    subtotalPaise !== null &&
    !hasLineRates &&
    taxTotalPaise >= 0n
  ) {
    const expectedTax = mulDivRoundHalfUp(subtotalPaise, primaryRateBp, 10_000n);
    const diff = absBigInt(expectedTax - taxTotalPaise);
    if (diff > TAX_TOLERANCE_PAISE) {
      issues.push(
        `Tax ${formatPaiseINR(taxTotalPaise)} does not match ${Number(primaryRateBp) / 100}% of ${formatPaiseINR(subtotalPaise)} (${formatPaiseINR(expectedTax)})`,
      );
    }
  }

  if (issues.length > 0) {
    return {
      check: 'gst_rate_and_split',
      pass: false,
      severity: 'HIGH',
      detail: issues.join(' | '),
    };
  }

  const splitDesc =
    igstP > 0n
      ? `IGST ${formatPaiseINR(igstP)} (inter-state)`
      : cgstP > 0n || sgstP > 0n
        ? `CGST ${formatPaiseINR(cgstP)} + SGST ${formatPaiseINR(sgstP)} (intra-state)`
        : '0% / exempt GST';

  return {
    check: 'gst_rate_and_split',
    pass: true,
    severity: 'LOW',
    detail: `Valid GST slab & tax split: ${splitDesc}.`,
  };
}
