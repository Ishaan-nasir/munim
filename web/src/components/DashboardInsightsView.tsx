/**
 * Feature: Metior-Parity Statistics, Cash Insights & 13-Week Forecast View (`components/DashboardInsightsView.tsx`)
 * Use Cases:
 * - Displays BigInt-verified KPIs (`Cash position & runway`, `Accounts receivable + trapped GST`,
 *   `Accounts payable: Safe vs Hold`, `Net GSTR-3B payable`).
 * - Renders 3-curve 13-week SVG cash forecast (Likely / Cautious / On-Time), Spend by Category,
 *   Recurring Payees, and Pay-First Bill Priority queue.
 */
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Menu,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { WorkspaceSummary } from '../lib/api';

interface DashboardInsightsViewProps {
  summary: WorkspaceSummary | null;
  onOpenSidebarMobile: () => void;
  onAskMunim: (question: string) => void;
  onOpenInvoice: (invoiceId: string) => void;
  onOpenSection: (section: 'documents' | 'receivables' | 'gst' | 'brain') => void;
}

export function DashboardInsightsView({
  summary,
  onOpenSidebarMobile,
  onAskMunim,
  onOpenInvoice,
  onOpenSection,
}: DashboardInsightsViewProps) {
  const ins = summary?.insights;
  const forecast = ins?.forecast13Weeks ?? [];

  // Compute SVG polyline coordinates safely from BigInt-derived integer paise numbers
  const allVals = forecast.flatMap((p) => [p.likelyPaise, p.cautiousPaise, p.onTimePaise]);
  const minVal = allVals.length ? Math.min(...allVals) : 0;
  const maxVal = allVals.length ? Math.max(...allVals) : 1;
  const span = Math.max(1, maxVal - minVal);
  const wSvg = 520;
  const hSvg = 140;

  const toPolyline = (pick: (pt: (typeof forecast)[number]) => number) =>
    forecast
      .map((pt, i) => {
        const x = (i / Math.max(1, forecast.length - 1)) * (wSvg - 24) + 12;
        const y = hSvg - 16 - ((pick(pt) - minVal) / span) * (hSvg - 32);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#F5EFE6]">
      {/* Section Header */}
      <header className="flex items-center justify-between border-b border-[#E4DBCA] bg-[#FBF8F3] px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenSidebarMobile}
            aria-label="Open menu"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#DFD5C2] bg-[#F5EFE6] text-[#161B17] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#14532D]">
              Statistics &amp; Insights
            </div>
            <h1 className="text-base font-bold text-[#161B17]">Business Money &amp; Cash Forecast</h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onAskMunim('Give me my business cash runway, GST filing status & pending dues summary')}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-[#F5EFE6] hover:bg-[#1B5E3A]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Ask Munim
        </button>
      </header>

      <div className="munim-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-5xl space-y-5">
          {/* Top 4 KPI Cards (Metior parity in Beige & Forest Green) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl bg-[#14532D] p-4 text-[#F5EFE6] shadow-xs">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#B6D9C0]">
                <span>Cash Position</span>
                <ShieldCheck className="h-4 w-4 text-[#34D399]" />
              </div>
              <div className="font-mono-tabular mt-2 text-2xl font-bold">
                {ins?.openingCashFormatted ?? '₹4,85,000'}
              </div>
              <div className="mt-1 text-xs text-[#D1E7D7]">
                {ins ? `${ins.runwayWeeks} weeks runway · burn ${ins.monthlyBurnFormatted}/mo` : 'Loading...'}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onOpenSection('receivables')}
              className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4 text-left transition-colors hover:border-[#14532D]"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6B6559]">
                <span>Accounts Receivable</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[#14532D]" />
              </div>
              <div className="font-mono-tabular mt-2 text-2xl font-bold text-[#161B17]">
                {summary?.receivablesSummary.unpaidTotalFormatted ?? '₹0'}
              </div>
              <div className="mt-1 text-xs text-[#C2352B]">
                {summary?.receivablesSummary.overdueCount ?? 0} overdue (
                {summary?.receivablesSummary.overdueTotalFormatted ?? '₹0'}) · Trapped GST{' '}
                {summary?.receivablesSummary.totalTrappedGstFormatted ?? '₹0'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenSection('documents')}
              className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4 text-left transition-colors hover:border-[#14532D]"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6B6559]">
                <span>Payables &amp; Shield</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[#14532D]" />
              </div>
              <div className="font-mono-tabular mt-2 text-2xl font-bold text-[#161B17]">
                {summary?.pendingPayablesFormatted ?? '₹0'}
              </div>
              <div className="mt-1 text-xs text-[#5D574C]">
                Saved {summary?.savedByMunimFormatted ?? '₹0'} · Safe {summary?.pendingSafeFormatted ?? '₹0'} · Hold{' '}
                <span className="font-semibold text-[#C2352B]">
                  {summary?.pendingHoldFormatted ?? '₹0'}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenSection('gst')}
              className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4 text-left transition-colors hover:border-[#14532D]"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6B6559]">
                <span>Net GSTR-3B Payable</span>
                <CalendarClock className="h-3.5 w-3.5 text-[#14532D]" />
              </div>
              <div className="font-mono-tabular mt-2 text-2xl font-bold text-[#14532D]">
                {summary?.gstFilingsSummary.netGstPayableFormatted ?? '₹0'}
              </div>
              <div className="mt-1 text-xs text-[#5D574C]">
                Eligible ITC {summary?.eligibleItcFormatted ?? '₹0'} · Risk{' '}
                <span className="font-semibold text-[#C2352B]">
                  {summary?.blockedItcFormatted ?? '₹0'}
                </span>
              </div>
            </button>
          </div>

          {/* 13-Week 3-Line Cash Forecast + Pay-First Priority */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold text-[#161B17]">
                    <TrendingUp className="h-4 w-4 text-[#14532D]" />
                    13-Week Cash Forecast (Metior 3.0 Engine)
                  </h2>
                  <p className="text-xs text-[#6B6559]">
                    Likely vs Cautious vs On-time debtor collection curves in BigInt paise
                  </p>
                </div>
                {ins && (
                  <span className="rounded-full bg-[#EFE9DC] px-2.5 py-1 text-[11px] font-semibold text-[#14532D]">
                    Lowest week: {ins.lowestForecastWeek.label} ({ins.lowestForecastWeek.balanceFormatted})
                  </span>
                )}
              </div>

              {forecast.length > 0 && (
                <div className="mt-4">
                  <svg viewBox={`0 0 ${wSvg} ${hSvg}`} className="h-36 w-full overflow-visible">
                    <line x1="12" y1={hSvg - 16} x2={wSvg - 12} y2={hSvg - 16} stroke="#E4DBCA" strokeWidth="1" />
                    <polyline
                      fill="none"
                      stroke="#9CA3AF"
                      strokeWidth="1.75"
                      strokeDasharray="4 4"
                      points={toPolyline((p) => p.cautiousPaise)}
                    />
                    <polyline
                      fill="none"
                      stroke="#10B981"
                      strokeWidth="1.75"
                      points={toPolyline((p) => p.onTimePaise)}
                    />
                    <polyline
                      fill="none"
                      stroke="#14532D"
                      strokeWidth="2.75"
                      points={toPolyline((p) => p.likelyPaise)}
                    />
                  </svg>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B6559]">
                    <div className="flex items-center gap-4">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-4 rounded-full bg-[#14532D]" /> Likely
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-4 rounded-full bg-[#10B981]" /> On-time dues
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-4 rounded-full bg-[#9CA3AF]" /> Cautious
                      </span>
                    </div>
                    <span className="font-mono-tabular">W1 → W13</span>
                  </div>
                </div>
              )}
            </div>

            {/* Pay-First Priority Queue */}
            <div className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4 lg:col-span-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#161B17]">Bill Prioritization (Pay First)</h2>
                <button
                  type="button"
                  onClick={() => onOpenSection('documents')}
                  className="text-xs font-semibold text-[#14532D] hover:underline"
                >
                  Review all
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {(ins?.payFirstQueue ?? []).length === 0 ? (
                  <div className="rounded-xl bg-[#F4EEE2] p-3 text-xs text-[#6B6559]">
                    No pending supplier bills. Run a demo sample or upload a bill to see Pay-First ranking.
                  </div>
                ) : (
                  ins!.payFirstQueue.slice(0, 4).map((item) => (
                    <button
                      key={item.invoiceId}
                      type="button"
                      onClick={() => onOpenInvoice(item.invoiceId)}
                      className="flex w-full items-start justify-between gap-2 rounded-xl border border-[#E6DEC9] bg-[#FAF6EE] px-3 py-2 text-left hover:border-[#14532D]"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[#161B17]">
                          {item.supplierName} · #{item.invoiceNumber}
                        </div>
                        <div className="truncate text-[11px] text-[#6B6559]">{item.reason}</div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-mono-tabular text-xs font-bold text-[#161B17]">
                          {item.amountFormatted}
                        </div>
                        <span
                          className={`inline-flex items-center gap-0.5 text-[10px] font-bold ${
                            item.action === 'HOLD_RISK'
                              ? 'text-[#C2352B]'
                              : item.action === 'REVIEW_CEILING'
                                ? 'text-[#B45309]'
                                : 'text-[#15803D]'
                          }`}
                        >
                          {item.action === 'HOLD_RISK' ? (
                            <AlertTriangle className="h-2.5 w-2.5" />
                          ) : (
                            <CheckCircle2 className="h-2.5 w-2.5" />
                          )}
                          {item.action === 'HOLD_RISK'
                            ? 'HOLD'
                            : item.action === 'REVIEW_CEILING'
                              ? '> ₹25k'
                              : 'PAY FIRST'}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Spend by Category + Recurring Payees */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4">
              <h2 className="text-sm font-bold text-[#161B17]">Spend by Category</h2>
              <div className="mt-3 space-y-2.5">
                {(ins?.spendByCategory ?? []).map((cat) => (
                  <div key={cat.category}>
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-[#252B26]">{cat.category}</span>
                      <span className="font-mono-tabular font-semibold text-[#14532D]">
                        {cat.amountFormatted} ({cat.sharePct}%)
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#EAE1D0]">
                      <div
                        className="h-full rounded-full bg-[#1B5E3A]"
                        style={{ width: `${Math.min(100, Math.max(4, cat.sharePct))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4">
              <h2 className="text-sm font-bold text-[#161B17]">Recurring Monthly Outflows</h2>
              <div className="mt-3 space-y-2">
                {(ins?.recurringPayees ?? []).map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between rounded-xl border border-[#EAE1D0] bg-[#FAF6EE] px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[#161B17]">{rec.name}</div>
                      <div className="text-[11px] text-[#6B6559]">
                        {rec.category} · {rec.cadence}
                      </div>
                    </div>
                    <div className="font-mono-tabular font-bold text-[#14532D]">
                      {rec.amountFormatted}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
