/**
 * Feature: Editorial Business Overview, Cash Insights & 13-Week Forecast (`components/DashboardInsightsView.tsx`)
 * Use Cases:
 * - Mercury/Ramp-inspired editorial financial overview on warm archival stationery.
 * - Highlights Net Cash Hero, Shielded Risk, Gmail/Bank Alert status, Receivables, Bills, Net 3B,
 *   gradient-filled 13-week SVG cash forecast, Pay-First Priority, and Spend Breakdown.
 */
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  MailCheck,
  Menu,
  MessageSquareText,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import type { GmailStatusResponse, WorkspaceSummary } from '../lib/api';

interface DashboardInsightsViewProps {
  summary: WorkspaceSummary | null;
  gmailStatus?: GmailStatusResponse | null;
  onSyncInbox?: () => Promise<void>;
  syncingInbox?: boolean;
  onOpenSidebarMobile: () => void;
  onAskMunim: (question: string) => void;
  onOpenInvoice: (invoiceId: string) => void;
  onOpenSection: (section: 'documents' | 'receivables' | 'gst' | 'brain' | 'settings') => void;
}

export function DashboardInsightsView({
  summary,
  gmailStatus,
  onSyncInbox,
  syncingInbox,
  onOpenSidebarMobile,
  onAskMunim,
  onOpenInvoice,
  onOpenSection,
}: DashboardInsightsViewProps) {
  const ins = summary?.insights;
  const forecast = ins?.forecast13Weeks ?? [];

  const isNonZeroInr = (val?: string) => Boolean(val && val !== '₹0' && val !== '₹0.00');
  const overdueCount = summary?.receivablesSummary.overdueCount ?? 0;
  const hasPendingHold = isNonZeroInr(summary?.pendingHoldFormatted);
  const hasBlockedItc = isNonZeroInr(summary?.blockedItcFormatted);
  const week13 = forecast.length > 0 ? forecast[forecast.length - 1] : null;

  const allVals = forecast.flatMap((p) => [p.likelyPaise, p.cautiousPaise, p.onTimePaise]);
  const minVal = allVals.length ? Math.min(...allVals) : 0;
  const maxVal = allVals.length ? Math.max(...allVals) : 1;
  const span = Math.max(1, maxVal - minVal);
  const wSvg = 560;
  const hSvg = 152;

  const toCoords = (pick: (pt: (typeof forecast)[number]) => number) =>
    forecast.map((pt, i) => {
      const x = (i / Math.max(1, forecast.length - 1)) * (wSvg - 24) + 12;
      const y = hSvg - 16 - ((pick(pt) - minVal) / span) * (hSvg - 32);
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
    });

  const likelyCoords = toCoords((p) => p.likelyPaise);
  const toPolyline = (pick: (pt: (typeof forecast)[number]) => number) =>
    toCoords(pick)
      .map((c) => `${c.x},${c.y}`)
      .join(' ');
  const likelyAreaPath =
    likelyCoords.length > 1
      ? `M ${likelyCoords[0]!.x},${hSvg - 16} ` +
        likelyCoords.map((c) => `L ${c.x},${c.y}`).join(' ') +
        ` L ${likelyCoords[likelyCoords.length - 1]!.x},${hSvg - 16} Z`
      : '';

  const pendingMatches = gmailStatus?.pendingCreditMatchesCount ?? 0;
  const bankConflicts = gmailStatus?.bankPaidConflictsCount ?? 0;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#F4EFE6]">
      <header className="flex items-center justify-between gap-2 border-b border-[#E2D9C8] bg-[#FDFBF7] px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenSidebarMobile}
            aria-label="Open menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#DFD5C2] bg-[#F4EFE6] text-[#161B17] hover:bg-[#EAE1D0] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <h1 className="font-display truncate text-xl font-semibold text-[#0F3321]">Overview</h1>
        </div>

        <button
          type="button"
          onClick={() => onAskMunim('Give me my business cash runway, GST filing status & pending dues summary')}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#0F3321] px-3.5 py-1.5 text-xs font-semibold text-[#F5EFE6] transition-colors hover:bg-[#14532D]"
        >
          <MessageSquareText className="h-3.5 w-3.5" />
          <span>Briefing</span>
        </button>
      </header>

      <div className="munim-scroll flex-1 overflow-y-auto px-4 py-5 pb-24 sm:px-6 lg:pb-8">
        <div className="mx-auto max-w-5xl space-y-5">
          {/* Editorial Hero Cash & Bank Radar Band */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="relative overflow-hidden rounded-3xl bg-[#0F3321] p-6 text-[#F5EFE6] shadow-sm lg:col-span-7">
              <div className="flex items-center justify-between text-xs font-medium text-[#B8D4C2]">
                <span>Opening Cash Balance</span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C9A55C]/35 bg-[#C9A55C]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#F0D69A]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {ins ? `${ins.runwayWeeks} weeks runway` : 'Calculating'}
                </span>
              </div>
              <div className="font-display tabular-nums mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                {ins?.openingCashFormatted ?? '₹4,85,000'}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-white/10 pt-3 text-xs text-[#D1E7D7]">
                <span>Monthly Burn: <strong className="tabular-nums text-[#F5EFE6]">{ins?.monthlyBurnFormatted ?? '₹0'}</strong></span>
                <span>Held by Shield: <strong className="tabular-nums text-[#F0D69A]">{summary?.pendingHoldFormatted ?? '₹0'}</strong></span>
                <span>Blocked Fraud Saved: <strong className="tabular-nums text-[#F5EFE6]">{summary?.savedByMunimFormatted ?? '₹0'}</strong></span>
              </div>
            </div>

            {/* Bank Alert & Inbox Radar Card */}
            <div className="flex flex-col justify-between rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] p-5 lg:col-span-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F3321]">
                    <MailCheck className="h-4 w-4 text-[#14532D]" />
                    <span>Inbox &amp; Bank Digits Radar</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenSection('settings')}
                    className="text-[11px] font-semibold text-[#14532D] hover:underline"
                  >
                    Manage digits
                  </button>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {(gmailStatus?.bankAccounts ?? []).slice(0, 3).map((b) => (
                    <span
                      key={b.id}
                      className="font-mono-tabular rounded-full border border-[#E2D9C8] bg-[#F4EFE6] px-2.5 py-0.5 text-[11px] font-medium text-[#3D4840]"
                    >
                      {b.bankName} **{b.last4}
                    </span>
                  ))}
                  {(!gmailStatus || gmailStatus.bankAccounts.length === 0) && (
                    <span className="text-xs text-[#6B6559]">Add bank last-4 digits in Settings</span>
                  )}
                </div>
                <p className="mt-2.5 text-xs text-[#5D574C]">
                  {bankConflicts > 0 || pendingMatches > 0 ? (
                    <>
                      {bankConflicts > 0 && (
                        <span className="font-semibold text-[#B3261E]">{bankConflicts} paid-at-bank UTR conflict</span>
                      )}
                      {bankConflicts > 0 && pendingMatches > 0 && ' · '}
                      {pendingMatches > 0 && (
                        <span className="font-semibold text-[#14532D]">{pendingMatches} customer credit match</span>
                      )}
                    </>
                  ) : (
                    'Matches HDFC/ICICI/SBI NEFT & UPI email alerts automatically by last-4 digits.'
                  )}
                </p>
              </div>

              <div className="mt-3 flex items-center gap-2">
                {onSyncInbox && (
                  <button
                    type="button"
                    disabled={syncingInbox}
                    onClick={() => void onSyncInbox()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#E8EFE9] px-3 py-1.5 text-xs font-semibold text-[#0F3321] transition-colors hover:bg-[#DCE9DF] disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncingInbox ? 'animate-spin' : ''}`} />
                    <span>{syncingInbox ? 'Syncing…' : 'Sync Inbox Alerts'}</span>
                  </button>
                )}
                {pendingMatches > 0 && (
                  <button
                    type="button"
                    onClick={() => onOpenSection('receivables')}
                    className="text-xs font-semibold text-[#14532D] hover:underline"
                  >
                    Confirm match →
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 3-Column Drilldown Ledger Metrics */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => onOpenSection('receivables')}
              className="group rounded-2xl border border-[#DFD5C2] bg-[#FDFBF7] p-4 text-left transition-all hover:border-[#14532D]"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#5D574C]">
                <span>Accounts Receivable</span>
                <ArrowUpRight className="h-4 w-4 text-[#14532D] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </div>
              <div className="font-display tabular-nums mt-2 text-2xl font-semibold text-[#161B17]">
                {summary?.receivablesSummary.unpaidTotalFormatted ?? '₹0'}
              </div>
              <div className="mt-1.5 text-xs text-[#5D574C]">
                <span className={overdueCount > 0 ? 'font-semibold text-[#B3261E]' : ''}>
                  {overdueCount} overdue ({summary?.receivablesSummary.overdueTotalFormatted ?? '₹0'})
                </span>{' '}
                · GST {summary?.receivablesSummary.totalTrappedGstFormatted ?? '₹0'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenSection('documents')}
              className="group rounded-2xl border border-[#DFD5C2] bg-[#FDFBF7] p-4 text-left transition-all hover:border-[#14532D]"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#5D574C]">
                <span>Pending Supplier Bills</span>
                <ArrowUpRight className="h-4 w-4 text-[#14532D] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </div>
              <div className="font-display tabular-nums mt-2 text-2xl font-semibold text-[#161B17]">
                {summary?.pendingPayablesFormatted ?? '₹0'}
              </div>
              <div className="mt-1.5 text-xs text-[#5D574C]">
                Safe {summary?.pendingSafeFormatted ?? '₹0'} · Hold{' '}
                <span className={hasPendingHold ? 'font-semibold text-[#B3261E]' : 'font-medium'}>
                  {summary?.pendingHoldFormatted ?? '₹0'}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenSection('gst')}
              className="group rounded-2xl border border-[#DFD5C2] bg-[#FDFBF7] p-4 text-left transition-all hover:border-[#14532D]"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#5D574C]">
                <span>Net GSTR-3B Payable</span>
                <CalendarClock className="h-4 w-4 text-[#14532D]" />
              </div>
              <div className="font-display tabular-nums mt-2 text-2xl font-semibold text-[#0F3321]">
                {summary?.gstFilingsSummary.netGstPayableFormatted ?? '₹0'}
              </div>
              <div className="mt-1.5 text-xs text-[#5D574C]">
                Claimable {summary?.eligibleItcFormatted ?? '₹0'} · Held{' '}
                <span className={hasBlockedItc ? 'font-semibold text-[#B3261E]' : 'font-medium'}>
                  {summary?.blockedItcFormatted ?? '₹0'}
                </span>
              </div>
            </button>
          </div>

          {/* 13-Week 3-Curve Cash Forecast + Pay-First Queue */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold text-[#161B17]">
                    <TrendingUp className="h-4 w-4 text-[#14532D]" />
                    <span>13-Week Cash Forecast</span>
                  </h2>
                  <p className="text-xs text-[#6B6559]">
                    Likely vs Cautious vs On-time customer collections
                  </p>
                </div>
              </div>

              {ins && (
                <div className="mt-3 grid grid-cols-3 gap-2 rounded-2xl border border-[#E5DEC9] bg-[#FAF6EE] px-3.5 py-2.5 text-xs">
                  <div>
                    <div className="text-[11px] text-[#6B6559]">Today</div>
                    <div className="tabular-nums font-bold text-[#161B17]">
                      {ins.openingCashFormatted}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#6B6559]">Lowest ({ins.lowestForecastWeek.label})</div>
                    <div className="tabular-nums font-bold text-[#0F3321]">
                      {ins.lowestForecastWeek.balanceFormatted}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#6B6559]">Week 13</div>
                    <div className="tabular-nums font-bold text-[#161B17]">
                      {week13?.likelyFormatted ?? ins.openingCashFormatted}
                    </div>
                  </div>
                </div>
              )}

              {forecast.length > 0 && (
                <div className="mt-3">
                  <svg viewBox={`0 0 ${wSvg} ${hSvg}`} className="h-40 w-full overflow-visible">
                    <defs>
                      <linearGradient id="munimCashGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#14532D" stopOpacity="0.18" />
                        <stop offset="100%" stopColor="#14532D" stopOpacity="0.01" />
                      </linearGradient>
                    </defs>
                    <line x1="12" y1={hSvg - 16} x2={wSvg - 12} y2={hSvg - 16} stroke="#E4DBCA" strokeWidth="1" />
                    {likelyAreaPath && <path d={likelyAreaPath} fill="url(#munimCashGrad)" />}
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
                      stroke="#0F3321"
                      strokeWidth="2.75"
                      points={toPolyline((p) => p.likelyPaise)}
                    />
                  </svg>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B6559]">
                    <div className="flex items-center gap-4">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-4 rounded-full bg-[#0F3321]" /> Likely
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

            {/* Pay-First Bill Priority */}
            <div className="rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] p-5 lg:col-span-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#161B17]">Payout Priority</h2>
                <button
                  type="button"
                  onClick={() => onOpenSection('documents')}
                  className="text-xs font-semibold text-[#14532D] hover:underline"
                >
                  Open bills
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {(ins?.payFirstQueue ?? []).length === 0 ? (
                  <div className="rounded-2xl bg-[#F4EEE2] p-4 text-xs text-[#6B6559]">
                    No pending supplier bills. Upload or sync a bill to rank payouts.
                  </div>
                ) : (
                  ins!.payFirstQueue.slice(0, 4).map((item) => (
                    <button
                      key={item.invoiceId}
                      type="button"
                      onClick={() => onOpenInvoice(item.invoiceId)}
                      className="flex w-full items-start justify-between gap-2.5 rounded-2xl border border-[#E6DEC9] bg-[#FAF6EE] px-3.5 py-2.5 text-left transition-colors hover:border-[#14532D]"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[#161B17]">
                          {item.supplierName} · #{item.invoiceNumber}
                        </div>
                        <div className="truncate text-[11px] text-[#6B6559]">{item.reason}</div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="tabular-nums text-xs font-bold text-[#161B17]">
                          {item.amountFormatted}
                        </div>
                        <span
                          className={`inline-flex items-center gap-0.5 text-[10px] font-bold ${
                            item.action === 'HOLD_RISK'
                              ? 'text-[#B3261E]'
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

          {/* Spend Breakdown & Recurring Outflows */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] p-5">
              <h2 className="text-sm font-bold text-[#161B17]">Spend by Category</h2>
              <div className="mt-3.5 space-y-3">
                {(ins?.spendByCategory ?? []).map((cat) => (
                  <div key={cat.category}>
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-[#252B26]">{cat.category}</span>
                      <span className="tabular-nums font-semibold text-[#0F3321]">
                        {cat.amountFormatted} ({cat.sharePct}%)
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#EAE1D0]">
                      <div
                        className="h-full rounded-full bg-[#14532D]"
                        style={{ width: `${Math.min(100, Math.max(4, cat.sharePct))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] p-5">
              <h2 className="text-sm font-bold text-[#161B17]">Recurring Monthly Outflows</h2>
              <div className="mt-3.5 space-y-2.5">
                {(ins?.recurringPayees ?? []).map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between rounded-2xl border border-[#EAE1D0] bg-[#FAF6EE] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[#161B17]">{rec.name}</div>
                      <div className="text-[11px] text-[#6B6559]">
                        {rec.category} · {rec.cadence}
                      </div>
                    </div>
                    <div className="tabular-nums font-bold text-[#0F3321]">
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
