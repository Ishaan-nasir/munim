/**
 * Feature: Pure-Code Financial Exposure & GST ITC Calculator (`checks/exposure.ts`)
 * Use Cases:
 * - Quantifies exact Rupees at Risk (`totalAtRiskPaise`), duplicate double-payment exposure,
 *   blocked GST Input Tax Credit (`blockedItcPaise`), arithmetic overcharges, and safe eligible
 *   ITC (`eligibleItcPaise`) using exact `BigInt` paise.
 * - Powers the mobile "Saved by Munim" & ITC counters and backend `/api/advisor/summary`.
 */
import { logCall } from '../config/logger.js';
import type { CheckResult, DocumentFamily } from '../schemas/invoice.js';
import { formatPaiseINR, paiseToSafeNumber } from './money.js';

export interface FinancialExposure {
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

export interface ExposureInput {
  docFamily: DocumentFamily;
  checks: readonly CheckResult[];
  subtotalPaise: bigint | null;
  taxTotalPaise: bigint;
  grandTotalPaise: bigint | null;
  roundOffPaise?: bigint;
}

/**
 * Computes exact non-double-counted financial risk and GST ITC entitlement in `BigInt` paise.
 */
export function computeFinancialExposure(input: ExposureInput): FinancialExposure {
  logCall('computeFinancialExposure', {
    docFamily: input.docFamily,
    checkCount: input.checks.length,
  });

  const grand = input.grandTotalPaise && input.grandTotalPaise > 0n ? input.grandTotalPaise : 0n;
  const tax = input.taxTotalPaise > 0n ? input.taxTotalPaise : 0n;
  const sub = input.subtotalPaise && input.subtotalPaise > 0n ? input.subtotalPaise : 0n;
  const roundOff = input.roundOffPaise ?? 0n;

  const byName = new Map(input.checks.map((c) => [c.check, c]));

  const isDuplicate = byName.get('duplicate_invoice')?.pass === false;
  const isPoDecoy = byName.get('document_kind')?.pass === false;
  const gstinFailed = byName.get('gstin_checksum')?.pass === false;
  const gstRulesFailed = byName.get('gst_rate_and_split')?.pass === false;
  const gstinRegistryFailed = byName.get('gstin_registry')?.pass === false;
  const arithFailed = byName.get('line_and_total_arithmetic')?.pass === false;

  const duplicateExposureBig = isDuplicate ? grand : 0n;

  // For GST invoices, GSTIN checksum failure, invalid tax slab/split, or inactive registration puts entire GST tax ITC at risk.
  const itcThreatened =
    input.docFamily === 'gst_tax_invoice' &&
    (gstinFailed || gstRulesFailed || gstinRegistryFailed || isDuplicate || isPoDecoy);
  const blockedItcBig =
    input.docFamily === 'gst_tax_invoice' && (gstinFailed || gstRulesFailed || gstinRegistryFailed)
      ? tax
      : 0n;

  // Positive overcharge when grand total exceeds subtotal + tax + roundOff
  let overchargeBig = 0n;
  if (arithFailed && grand > 0n) {
    const computedGrand = sub + tax + roundOff;
    if (grand > computedGrand) {
      overchargeBig = grand - computedGrand;
    }
  }

  // Avoid double-counting when the entire invoice is duplicate or a non-payable Purchase Order
  let totalAtRiskBig = 0n;
  if (isDuplicate || isPoDecoy) {
    totalAtRiskBig = grand;
  } else {
    totalAtRiskBig = blockedItcBig + overchargeBig;
    if (totalAtRiskBig > grand && grand > 0n) {
      totalAtRiskBig = grand;
    }
  }

  const eligibleItcBig =
    input.docFamily === 'gst_tax_invoice' && !itcThreatened && tax > 0n ? tax : 0n;

  return {
    duplicateExposurePaise: paiseToSafeNumber(duplicateExposureBig),
    duplicateExposureFormatted: formatPaiseINR(duplicateExposureBig),
    blockedItcPaise: paiseToSafeNumber(blockedItcBig),
    blockedItcFormatted: formatPaiseINR(blockedItcBig),
    overchargePaise: paiseToSafeNumber(overchargeBig),
    overchargeFormatted: formatPaiseINR(overchargeBig),
    totalAtRiskPaise: paiseToSafeNumber(totalAtRiskBig),
    totalAtRiskFormatted: formatPaiseINR(totalAtRiskBig),
    eligibleItcPaise: paiseToSafeNumber(eligibleItcBig),
    eligibleItcFormatted: formatPaiseINR(eligibleItcBig),
  };
}
