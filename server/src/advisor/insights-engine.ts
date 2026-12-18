/**
 * Feature: Pure-Code Financial Insights, MSME Interest & 13-Week Forecast (`advisor/insights-engine.ts`)
 * Use Cases:
 * - Ported from Metior 3.0 / Clyve `compliance/msme-interest.ts`, `ledger/cash-forecast.ts`, and
 *   `advisor/loop/pay-first-tools.ts` in exact `BigInt` paise (zero floats).
 * - Computes statutory MSMED Act s.16 late-payment interest (3x RBI Bank Rate), GST cash trapped
 *   on unpaid sales invoices, 13-week cash forecast curves (Likely/Cautious/On-Time), Spend by
 *   Category, Recurring Payees, and Pay-First Bill Priority queue.
 */
import { formatPaiseINR, mulDivRoundHalfUp, paiseToSafeNumber } from '../checks/money.js';
import { logCall } from '../config/logger.js';
import type { InvoiceRecord } from '../schemas/invoice.js';
import type { ReceivableRecord, RecurringDebit } from '../store/workspace-data.js';

export interface MsmeInterestBreakdown {
  principalPaise: number;
  principalFormatted: string;
  daysOverdue: number;
  statutoryInterestPaise: number;
  statutoryInterestFormatted: string;
  trappedGstPaise: number;
  trappedGstFormatted: string;
}

export interface ForecastWeekPoint {
  week: number;
  label: string;
  likelyPaise: number;
  cautiousPaise: number;
  onTimePaise: number;
  likelyFormatted: string;
}

export interface CategorySpendItem {
  category: string;
  amountPaise: number;
  amountFormatted: string;
  sharePct: number;
}

export interface PayFirstBillItem {
  invoiceId: string;
  supplierName: string;
  invoiceNumber: string;
  amountFormatted: string;
  verdictTier: 'LOW' | 'MEDIUM' | 'HIGH';
  action: 'PAY_FIRST' | 'REVIEW_CEILING' | 'HOLD_RISK';
  reason: string;
}

export interface WorkspaceInsights {
  openingCashPaise: number;
  openingCashFormatted: string;
  monthlyBurnPaise: number;
  monthlyBurnFormatted: string;
  runwayWeeks: number;
  lowestForecastWeek: { week: number; label: string; balanceFormatted: string };
  totalMsmeInterestPaise: number;
  totalMsmeInterestFormatted: string;
  totalTrappedGstPaise: number;
  totalTrappedGstFormatted: string;
  forecast13Weeks: ForecastWeekPoint[];
  spendByCategory: CategorySpendItem[];
  recurringPayees: RecurringDebit[];
  payFirstQueue: PayFirstBillItem[];
}

const REVIEW_CEILING_PAISE = 2_500_000n; // ₹25,000 Metior review ceiling

/**
 * Computes MSMED Act s.16 late-payment interest in integer paise: 3x RBI Bank Rate (default 6.75% * 3 = 20.25% p.a.).
 */
export function computeMsmeInterestPaise(
  principalPaise: bigint,
  daysOverdue: number,
  bankRateBps = 675n,
): bigint {
  if (principalPaise <= 0n || daysOverdue <= 0) return 0n;
  // annual rate bp = 3 * bankRateBps (2025 bp = 20.25%)
  const annualRateBp = bankRateBps * 3n;
  return mulDivRoundHalfUp(principalPaise * annualRateBp, BigInt(daysOverdue), 365n * 10_000n);
}

/**
 * Computes approximate output GST (18% inclusive -> 18/118) locked up in unpaid sales invoices.
 */
export function computeTrappedGstPaise(unpaidAmountPaise: bigint): bigint {
  if (unpaidAmountPaise <= 0n) return 0n;
  return mulDivRoundHalfUp(unpaidAmountPaise, 18n, 118n);
}

/**
 * Enriches a receivable record with deterministic MSME interest and trapped GST metrics.
 */
export function computeReceivableStatutoryMetrics(rec: ReceivableRecord): MsmeInterestBreakdown {
  const principal = BigInt(rec.amountPaise || 0);
  const interest = rec.status === 'OVERDUE' ? computeMsmeInterestPaise(principal, rec.daysOverdue) : 0n;
  const trappedGst = rec.status === 'PAID' ? 0n : computeTrappedGstPaise(principal);
  return {
    principalPaise: paiseToSafeNumber(principal),
    principalFormatted: formatPaiseINR(principal),
    daysOverdue: rec.daysOverdue,
    statutoryInterestPaise: paiseToSafeNumber(interest),
    statutoryInterestFormatted: formatPaiseINR(interest),
    trappedGstPaise: paiseToSafeNumber(trappedGst),
    trappedGstFormatted: formatPaiseINR(trappedGst),
  };
}

function classifyInvoiceCategory(inv: InvoiceRecord): string {
  const blob = `${inv.supplierName} ${inv.extracted?.lineItems?.map((l) => l.description).join(' ') ?? ''}`.toLowerCase();
  if (/wire|cable|switch|electric|copper|led|motor/.test(blob)) return 'Electrical & Wiring';
  if (/bolt|fastener|steel|iron|pipe|valve|spares|machin/.test(blob)) return 'Hardware & Fasteners';
  if (/pack|box|freight|transport|logistics|courier/.test(blob)) return 'Packaging & Freight';
  return 'General Supplies';
}

/**
 * Computes pure-code 13-week cash forecast, category spend, MSME interest, and Pay-First queue.
 */
export function computeWorkspaceInsights(input: {
  invoices: readonly InvoiceRecord[];
  receivables: readonly ReceivableRecord[];
  openingCashPaise: number;
  recurringDebits: readonly RecurringDebit[];
}): WorkspaceInsights {
  logCall('computeWorkspaceInsights', {
    invoices: input.invoices.length,
    receivables: input.receivables.length,
  });

  const nonVoid = input.invoices.filter((i) => i.status !== 'VOIDED');
  const openingCashBig = BigInt(input.openingCashPaise || 0);

  let recurringMonthlyBig = 0n;
  for (const r of input.recurringDebits) {
    recurringMonthlyBig += BigInt(r.amountPaise || 0);
  }

  // Category spend (Invoices + Recurring)
  const catTotals = new Map<string, bigint>();
  let totalCategorySpendBig = 0n;

  for (const inv of nonVoid) {
    if (inv.status === 'REJECTED') continue;
    const amt = BigInt(inv.grandTotalPaise || 0);
    if (amt <= 0n) continue;
    const cat = classifyInvoiceCategory(inv);
    catTotals.set(cat, (catTotals.get(cat) ?? 0n) + amt);
    totalCategorySpendBig += amt;
  }
  for (const rec of input.recurringDebits) {
    const amt = BigInt(rec.amountPaise || 0);
    catTotals.set(rec.category, (catTotals.get(rec.category) ?? 0n) + amt);
    totalCategorySpendBig += amt;
  }

  const spendByCategory: CategorySpendItem[] = Array.from(catTotals.entries())
    .map(([category, amountBig]) => ({
      category,
      amountPaise: paiseToSafeNumber(amountBig),
      amountFormatted: formatPaiseINR(amountBig),
      sharePct:
        totalCategorySpendBig > 0n
          ? Number((amountBig * 100n) / totalCategorySpendBig)
          : 0,
    }))
    .sort((a, b) => b.amountPaise - a.amountPaise);

  // MSME interest & trapped GST across receivables
  let totalMsmeInterestBig = 0n;
  let totalTrappedGstBig = 0n;
  let overdueInflowBig = 0n;
  let unpaidUpcomingBig = 0n;

  for (const rec of input.receivables) {
    const m = computeReceivableStatutoryMetrics(rec);
    totalMsmeInterestBig += BigInt(m.statutoryInterestPaise);
    totalTrappedGstBig += BigInt(m.trappedGstPaise);
    if (rec.status === 'OVERDUE') overdueInflowBig += BigInt(rec.amountPaise);
    if (rec.status === 'UNPAID') unpaidUpcomingBig += BigInt(rec.amountPaise);
  }

  // Pending safe payables
  let safePayablesBig = 0n;
  for (const inv of nonVoid) {
    if (inv.status === 'PENDING_APPROVAL' && inv.verdict.tier === 'LOW') {
      safePayablesBig += BigInt(inv.grandTotalPaise || 0);
    }
  }

  // Monthly burn = recurring monthly debits + safe pending payables (if > 0)
  const monthlyBurnBig = recurringMonthlyBig + (safePayablesBig > 0n ? safePayablesBig : 3_500_000n);
  const weeklyBurnBig = monthlyBurnBig / 4n;
  const runwayWeeks =
    weeklyBurnBig > 0n ? Number(openingCashBig / weeklyBurnBig) : 52;

  // Deterministic 13-week cash forecast (3 curves: Likely, Cautious, On-Time)
  const forecast13Weeks: ForecastWeekPoint[] = [];
  let lowestPoint = { week: 1, balanceBig: openingCashBig, label: 'Wk 1' };

  let likelyBal = openingCashBig;
  let cautiousBal = openingCashBig;
  let onTimeBal = openingCashBig;

  for (let w = 1; w <= 13; w += 1) {
    // Weekly recurring outflow (~recurringMonthly / 4)
    const weeklyFixedOut = recurringMonthlyBig / 4n;
    likelyBal -= weeklyFixedOut;
    cautiousBal -= weeklyFixedOut;
    onTimeBal -= weeklyFixedOut;

    // Safe pending payables settle in Week 1
    if (w === 1) {
      likelyBal -= safePayablesBig;
      cautiousBal -= safePayablesBig;
      onTimeBal -= safePayablesBig;
      // On-Time collects overdue in Week 1; Likely waits until Week 3
      onTimeBal += overdueInflowBig;
    }
    if (w === 2) {
      onTimeBal += unpaidUpcomingBig;
      likelyBal += overdueInflowBig / 2n;
    }
    if (w === 3) {
      likelyBal += overdueInflowBig - overdueInflowBig / 2n;
      cautiousBal += overdueInflowBig / 3n;
    }
    if (w === 4) {
      likelyBal += unpaidUpcomingBig;
    }
    if (w === 6) {
      cautiousBal += unpaidUpcomingBig / 2n;
    }

    const label = `W${w}`;
    if (w === 1 || likelyBal < lowestPoint.balanceBig) {
      lowestPoint = { week: w, balanceBig: likelyBal, label };
    }

    forecast13Weeks.push({
      week: w,
      label,
      likelyPaise: paiseToSafeNumber(likelyBal),
      cautiousPaise: paiseToSafeNumber(cautiousBal),
      onTimePaise: paiseToSafeNumber(onTimeBal),
      likelyFormatted: formatPaiseINR(likelyBal),
    });
  }

  // Pay-First priority queue (pending bills ranked: Safe Low-risk <= ceiling first, then above ceiling, then Hold Risk)
  const pendingBills = nonVoid.filter((i) => i.status === 'PENDING_APPROVAL');
  const payFirstQueue: PayFirstBillItem[] = pendingBills
    .map((inv): PayFirstBillItem => {
      const amtBig = BigInt(inv.grandTotalPaise || 0);
      if (inv.verdict.tier === 'HIGH') {
        const firstFail = inv.checks.find((c) => !c.pass)?.detail ?? 'High-risk fraud flag';
        return {
          invoiceId: inv.id,
          supplierName: inv.supplierName,
          invoiceNumber: inv.invoiceNumberRaw,
          amountFormatted: inv.grandTotalFormatted,
          verdictTier: inv.verdict.tier,
          action: 'HOLD_RISK',
          reason: firstFail,
        };
      }
      if (amtBig > REVIEW_CEILING_PAISE || inv.verdict.tier === 'MEDIUM') {
        return {
          invoiceId: inv.id,
          supplierName: inv.supplierName,
          invoiceNumber: inv.invoiceNumberRaw,
          amountFormatted: inv.grandTotalFormatted,
          verdictTier: inv.verdict.tier,
          action: 'REVIEW_CEILING',
          reason:
            inv.verdict.tier === 'MEDIUM'
              ? 'Caution signal flagged — confirm before release'
              : 'Exceeds ₹25,000 Metior review ceiling',
        };
      }
      return {
        invoiceId: inv.id,
        supplierName: inv.supplierName,
        invoiceNumber: inv.invoiceNumberRaw,
        amountFormatted: inv.grandTotalFormatted,
        verdictTier: inv.verdict.tier,
        action: 'PAY_FIRST',
        reason: 'All checks passed · Safe for immediate payout',
      };
    })
    .sort((a, b) => {
      const rank = { PAY_FIRST: 0, REVIEW_CEILING: 1, HOLD_RISK: 2 };
      return rank[a.action] - rank[b.action];
    });

  return {
    openingCashPaise: paiseToSafeNumber(openingCashBig),
    openingCashFormatted: formatPaiseINR(openingCashBig),
    monthlyBurnPaise: paiseToSafeNumber(monthlyBurnBig),
    monthlyBurnFormatted: formatPaiseINR(monthlyBurnBig),
    runwayWeeks,
    lowestForecastWeek: {
      week: lowestPoint.week,
      label: lowestPoint.label,
      balanceFormatted: formatPaiseINR(lowestPoint.balanceBig),
    },
    totalMsmeInterestPaise: paiseToSafeNumber(totalMsmeInterestBig),
    totalMsmeInterestFormatted: formatPaiseINR(totalMsmeInterestBig),
    totalTrappedGstPaise: paiseToSafeNumber(totalTrappedGstBig),
    totalTrappedGstFormatted: formatPaiseINR(totalTrappedGstBig),
    forecast13Weeks,
    spendByCategory,
    recurringPayees: [...input.recurringDebits],
    payFirstQueue,
  };
}
