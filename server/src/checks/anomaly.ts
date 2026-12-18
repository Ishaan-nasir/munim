/**
 * Feature: Supplier Historical Anomaly Check (`checks/anomaly.ts`)
 * Use Cases:
 * - Compares the current bill's grand total (in integer paise) against prior approved bills
 *   for the same supplier stored in Firestore.
 * - Flags unusual spikes (`> 3× median` OR `> mean + 2×SD`) once >=2 historical bills exist.
 */
import { logCall } from '../config/logger.js';
import type { CheckResult } from '../schemas/invoice.js';
import { formatPaiseINR } from './money.js';

/**
 * Pure integer square root via Newton iteration for `BigInt`.
 */
function bigIntSqrt(n: bigint): bigint {
  if (n <= 0n) return 0n;
  let x = n;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2n;
  }
  return x;
}

/**
 * Checks whether `grandTotalPaise` is a statistical outlier against `priorApprovedPaise`.
 */
export function checkSupplierAnomaly(
  grandTotalPaise: bigint | null,
  priorApprovedPaise: readonly bigint[],
): CheckResult {
  logCall('checkSupplierAnomaly', {
    historyCount: priorApprovedPaise.length,
    grandTotalPaise: grandTotalPaise ?? 'null',
  });

  if (grandTotalPaise === null) {
    return {
      check: 'supplier_amount_anomaly',
      pass: true,
      severity: 'LOW',
      skipped: true,
      detail: 'Skipped supplier anomaly check (numeric total unparseable).',
    };
  }

  if (priorApprovedPaise.length < 2) {
    return {
      check: 'supplier_amount_anomaly',
      pass: true,
      severity: 'LOW',
      detail:
        priorApprovedPaise.length === 0
          ? 'No prior approved bills for this supplier yet (baseline will start once approved).'
          : `Only 1 prior approved bill (${formatPaiseINR(priorApprovedPaise[0]!)}); need >=2 bills for outlier detection.`,
    };
  }

  const n = BigInt(priorApprovedPaise.length);
  const sorted = [...priorApprovedPaise].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1
      ? sorted[mid]!
      : (sorted[mid - 1]! + sorted[mid]!) / 2n;

  const sum = priorApprovedPaise.reduce((acc, v) => acc + v, 0n);
  const mean = sum / n;

  // Variance in paise^2
  const sumSqDiff = priorApprovedPaise.reduce((acc, v) => {
    const d = v - mean;
    return acc + d * d;
  }, 0n);
  const sd = bigIntSqrt(sumSqDiff / n);

  const threeXMedian = median * 3n;
  const meanPlus2Sd = mean + sd * 2n;

  const exceedsMedian = median > 0n && grandTotalPaise > threeXMedian;
  const exceedsMeanSd = sd > 0n && grandTotalPaise > meanPlus2Sd;

  if (exceedsMedian || exceedsMeanSd) {
    return {
      check: 'supplier_amount_anomaly',
      pass: false,
      severity: 'MEDIUM',
      detail: `Unusual bill size ${formatPaiseINR(grandTotalPaise)} vs supplier history (median ${formatPaiseINR(median)}, mean ${formatPaiseINR(mean)} across ${priorApprovedPaise.length} prior bills).`,
      meta: {
        historyCount: priorApprovedPaise.length,
        exceedsMedian,
        exceedsMeanSd,
      },
    };
  }

  return {
    check: 'supplier_amount_anomaly',
    pass: true,
    severity: 'LOW',
    detail: `Amount ${formatPaiseINR(grandTotalPaise)} is within normal range for this supplier (median ${formatPaiseINR(median)} across ${priorApprovedPaise.length} prior bills).`,
  };
}
