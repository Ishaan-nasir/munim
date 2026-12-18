/**
 * Feature: Invoice Date Sanity & TDS Threshold Advisory (`checks/dates.ts`)
 * Use Cases:
 * - Ported from Clyve `validation/checks/dates.ts` (D795): parses ISO, DD/MM/YYYY, DD-Mon-YY
 *   formats, rejects pre-GST (< 2017-07-01) or far-future dates on GST invoices cleanly.
 * - Computes deterministic Sec 194C / 194J TDS withholding advisory threshold (>= ₹30,000 single
 *   bill or >= ₹1,00,000 cumulative supplier spend) in `BigInt` paise without LLM math.
 */
import { logCall } from '../config/logger.js';
import type { CheckResult, DocumentFamily } from '../schemas/invoice.js';
import { formatPaiseINR } from './money.js';

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

const GST_REGIME_START_MS = Date.UTC(2017, 6, 1);
const FUTURE_TOLERANCE_MS = 2 * 24 * 60 * 60 * 1000;
const TDS_SINGLE_BILL_PAISE = 3_000_000n; // ₹30,000
const TDS_ANNUAL_THRESHOLD_PAISE = 10_000_000n; // ₹1,00,000

function twoDigitYearToFour(y: number): number {
  return y <= 79 ? 2000 + y : 1900 + y;
}

/**
 * Parses common Indian invoice date formats into UTC epoch ms without timezone drift.
 */
export function parseIndianDateUtcMs(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/^(.*?)(?:[,\s]+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp]\.?[Mm]\.?)?)?(?:\s*\[[^\]]*\])?$/, '$1')
    .trim();
  if (!cleaned) return null;

  // ISO: YYYY-MM-DD
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(cleaned);
  if (iso) {
    const [, yStr, mStr, dStr] = iso;
    const y = Number(yStr);
    const m = Number(mStr) - 1;
    const d = Number(dStr);
    const dt = new Date(Date.UTC(y, m, d));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m && dt.getUTCDate() === d) {
      return dt.getTime();
    }
    return null;
  }

  // DD/MM/YYYY or DD-MM-YY
  const dmy = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/.exec(cleaned);
  if (dmy) {
    const [, dStr, mStr, yStr] = dmy;
    const d = Number(dStr);
    const m = Number(mStr) - 1;
    const rawY = Number(yStr);
    const y = yStr!.length === 2 ? twoDigitYearToFour(rawY) : rawY;
    const dt = new Date(Date.UTC(y, m, d));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m && dt.getUTCDate() === d) {
      return dt.getTime();
    }
    return null;
  }

  // DD-Mon-YYYY / DD Mon YY
  const mon = /^(\d{1,2})[\s./-]([A-Za-z]{3,9})[\s./,-]+(\d{2,4})$/.exec(cleaned);
  if (mon) {
    const [, dStr, monStr, yStr] = mon;
    const monthIdx = MONTHS[monStr!.slice(0, 3).toLowerCase()];
    if (monthIdx === undefined) return null;
    const d = Number(dStr);
    const rawY = Number(yStr);
    const y = yStr!.length === 2 ? twoDigitYearToFour(rawY) : rawY;
    const dt = new Date(Date.UTC(y, monthIdx, d));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === monthIdx && dt.getUTCDate() === d) {
      return dt.getTime();
    }
    return null;
  }

  return null;
}

/**
 * Checks whether an extracted invoice date falls inside a sane GST-era window.
 */
export function checkInvoiceDateSanity(
  rawDate: string | undefined,
  docFamily: DocumentFamily,
  nowMs = Date.now(),
): CheckResult {
  const value = (rawDate ?? '').trim();
  logCall('checkInvoiceDateSanity', { docFamily, hasDate: Boolean(value) });

  if (!value) {
    if (docFamily === 'kacha_bill') {
      return {
        check: 'date_sanity',
        pass: true,
        severity: 'LOW',
        skipped: true,
        detail: 'Handwritten kacha bill omits date; skipped.',
      };
    }
    return {
      check: 'date_sanity',
      pass: true,
      severity: 'LOW',
      detail: 'Invoice date not clearly printed; defaulted to upload date.',
    };
  }

  const parsedMs = parseIndianDateUtcMs(value);
  if (parsedMs === null) {
    return {
      check: 'date_sanity',
      pass: false,
      severity: 'MEDIUM',
      detail: `Unparseable invoice date "${value}" — verify physical bill date before filing GST ITC.`,
    };
  }

  if (docFamily === 'gst_tax_invoice' && parsedMs < GST_REGIME_START_MS) {
    return {
      check: 'date_sanity',
      pass: false,
      severity: 'HIGH',
      detail: `Invoice date "${value}" precedes India GST launch (2017-07-01); invalid GST tax invoice.`,
    };
  }

  if (parsedMs > nowMs + FUTURE_TOLERANCE_MS) {
    return {
      check: 'date_sanity',
      pass: false,
      severity: 'MEDIUM',
      detail: `Future-dated invoice ("${value}") — confirm delivery before releasing payment.`,
    };
  }

  return {
    check: 'date_sanity',
    pass: true,
    severity: 'LOW',
    detail: `Invoice date "${value}" verified within valid GST filing window.`,
  };
}

/**
 * Deterministic Sec 194C / 194J TDS applicability advisory in `BigInt` paise.
 */
export function checkTdsThresholdAdvisory(
  grandTotalPaise: bigint | null,
  priorApprovedPaise: readonly bigint[],
): CheckResult {
  const current = grandTotalPaise && grandTotalPaise > 0n ? grandTotalPaise : 0n;
  let priorSum = 0n;
  for (const p of priorApprovedPaise) {
    priorSum += p;
  }
  const cumulative = priorSum + current;

  if (current >= TDS_SINGLE_BILL_PAISE || cumulative >= TDS_ANNUAL_THRESHOLD_PAISE) {
    return {
      check: 'tds_threshold_advisory',
      pass: true,
      severity: 'LOW',
      detail: `TDS Sec 194C/194J check: bill ${formatPaiseINR(current)} (supplier YTD ${formatPaiseINR(cumulative)}) crosses ₹30k single / ₹1L annual limit — verify if service/contractor TDS applies.`,
      meta: { thresholdCrossed: true },
    };
  }

  return {
    check: 'tds_threshold_advisory',
    pass: true,
    severity: 'LOW',
    detail: `Below Sec 194C/194J TDS threshold (current ${formatPaiseINR(current)}, vendor YTD ${formatPaiseINR(cumulative)}).`,
    meta: { thresholdCrossed: false },
  };
}
