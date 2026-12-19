/**
 * Feature: Editorial Fintech Overview — Synthesizing Deep Forest Wallet, Semi-Circular Health Gauge
 *          & Stacked Bank Alert Deck (`components/DashboardInsightsView.tsx`)
 * Use Cases:
 * - Combines the strongest visual elements from our 3 design references into Munim's forest +
 *   warm-alabaster brand: gradient Forest Wallet Hero w/ 4 quick-action glass tiles, tactile stacked
 *   HDFC/ICICI last-4 bank cards, semi-circular Cash & Shield Health Gauge, segmented 13-week
 *   forecast vs rounded-bar spend analytics, and avatar-led Payout Priority / Recurring rows.
 */
import {
  AlertTriangle,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  FolderOpen,
  Mic,
  Plus,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import type { GmailStatusResponse, WorkspaceSummary } from '../lib/api';
import { PageTopBar } from './PageTopBar';

interface DashboardInsightsViewProps {
  summary: WorkspaceSummary | null;
  gmailStatus?: GmailStatusResponse | null;
  onSyncInbox?: () => Promise<void>;
  syncingInbox?: boolean;
  onOpenSidebarMobile: () => void;
  onOpenSearch?: () => void;
  onOpenQueue?: () => void;
  reviewQueueCount?: number;
  onOpenFolderScan?: () => void;
  onStartLiveVoice?: () => void;
  onAskMunim: (question: string) => void;
  onOpenInvoice: (invoiceId: string) => void;
  onOpenSection: (section: 'documents' | 'receivables' | 'gst' | 'brain' | 'settings') => void;
}

function parseRupeeShort(val?: string): number {
  if (!val) return 0;
  const num = Number(val.replace(/[^\d.]/g, ''));
  return Number.isFinite(num) ? num : 0;
}

export function DashboardInsightsView({
  summary,
  gmailStatus,
  onSyncInbox,
  syncingInbox,
  onOpenSidebarMobile,
  onOpenSearch,
  onOpenQueue,
  reviewQueueCount = 0,
  onOpenFolderScan,
  onStartLiveVoice,
  onAskMunim,
  onOpenInvoice,
  onOpenSection,
}: DashboardInsightsViewProps) {
  const [chartTab, setChartTab] = useState<'curve' | 'bars'>('curve');

  const ins = summary?.insights;
  const forecast = ins?.forecast13Weeks ?? [];
  const spend = ins?.spendByCategory ?? [];
  const recurring = ins?.recurringPayees ?? [];
  const payFirst = ins?.payFirstQueue ?? [];
  const bankAccounts = gmailStatus?.bankAccounts ?? [];

  const overdueCount = summary?.receivablesSummary.overdueCount ?? 0;
  const pendingMatches = gmailStatus?.pendingCreditMatchesCount ?? 0;
  const bankConflicts = gmailStatus?.bankPaidConflictsCount ?? 0;
  const isFreshEmpty =
    (summary?.totalBills ?? 0) === 0 && (summary?.receivablesSummary.totalCount ?? 0) === 0;

  // Semi-circular Cash & Shield Health Gauge math (Ref 2)
  const openingNum = parseRupeeShort(ins?.openingCashFormatted);
  const heldNum = parseRupeeShort(summary?.pendingHoldFormatted);
  const safeRatio =
    openingNum > 0
      ? Math.max(0.08, Math.min(1, (openingNum - heldNum) / openingNum))
      : 1;
  const safePct = Math.round(safeRatio * 100);
  const arcRadius = 74;
  const semiCircumference = Math.PI * arcRadius;
  const arcDash = semiCircumference * safeRatio;

  // 13-week SVG curve coords
  const allVals = forecast.flatMap((p) => [p.likelyPaise, p.cautiousPaise, p.onTimePaise]);
  const minVal = allVals.length ? Math.min(...allVals) : 0;
  const maxVal = allVals.length ? Math.max(...allVals) : 1;
  const span = Math.max(1, maxVal - minVal);
  const wSvg = 560;
  const hSvg = 152;
  const toCoords = (pick: (pt: (typeof forecast)[number]) => number) =>
    forecast.map((pt, i) => ({
      x: Number(((i / Math.max(1, forecast.length - 1)) * (wSvg - 28) + 14).toFixed(1)),
      y: Number((hSvg - 16 - ((pick(pt) - minVal) / span) * (hSvg - 34)).toFixed(1)),
    }));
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

  const maxSpend = spend.length ? Math.max(...spend.map((s) => s.amountPaise), 1) : 1;
  const primaryBank = bankAccounts[0];
  const secondaryBank = bankAccounts[1];

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#F6F2EA]">
      <PageTopBar
        title="Overview"
        eyebrow="Cash & Payment Shield"
        onOpenSidebarMobile={onOpenSidebarMobile}
        onOpenSearch={onOpenSearch}
        onOpenQueue={onOpenQueue}
        onOpenSettings={() => onOpenSection('settings')}
        reviewQueueCount={reviewQueueCount}
        actions={
          <button
            type="button"
            onClick={() =>
              onAskMunim(
                'Give me a quick cash flow briefing: runway, overdue receivables, bank alerts, and any risky bills.',
              )
            }
            className="hidden items-center gap-1.5 rounded-full bg-[#0F3321] px-3.5 py-2 text-xs font-semibold text-[#F5EFE6] transition-colors hover:bg-[#14532D] sm:inline-flex"
          >
            <TrendingUp className="h-3.5 w-3.5 text-[#C8F05E]" />
            Briefing
          </button>
        }
      />

      <div className="munim-scroll flex-1 overflow-y-auto px-4 pt-5 pb-28 sm:px-6 lg:pb-10">
        <div className="mx-auto max-w-6xl space-y-5">
          {/* Top Row: Gradient Forest Wallet Hero (Ref 1) + Stacked Bank Alert Cards (Ref 3) */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Gradient Forest Wallet Hero w/ 4 Glass Quick-Action Tiles */}
            <div className="munim-hero-forest flex flex-col justify-between rounded-[28px] p-5 text-[#F5EFE6] sm:p-6 lg:col-span-7">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-medium text-[#C5DFCD]">
                    Opening Cash Balance
                  </p>
                  <p className="font-display mt-1 text-4xl font-semibold tracking-tight tabular-nums sm:text-[42px]">
                    {ins?.openingCashFormatted ?? '₹0'}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C8F05E] px-3 py-1 text-[11px] font-bold text-[#0F3321]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {ins?.runwayWeeks ? `${ins.runwayWeeks} weeks runway` : 'Ready'}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-[#D7EAE0]">
                <span>
                  Monthly Burn:{' '}
                  <strong className="font-mono-tabular text-white">
                    {ins?.monthlyBurnFormatted ?? '₹0'}
                  </strong>
                </span>
                <span>
                  Held by Shield:{' '}
                  <strong className="font-mono-tabular text-[#F6D78A]">
                    {summary?.pendingHoldFormatted ?? '₹0'}
                  </strong>
                </span>
                <span>
                  Blocked Fraud:{' '}
                  <strong className="font-mono-tabular text-[#C8F05E]">
                    {summary?.savedByMunimFormatted ?? '₹0'}
                  </strong>
                </span>
              </div>

              {/* 4 Translucent Quick-Action Glass Tiles inside Hero (Ref 1) */}
              <div className="mt-5 grid grid-cols-4 gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => onOpenSection('documents')}
                  className="flex flex-col items-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 px-2 py-2.5 text-[11px] font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
                >
                  <Camera className="h-4.5 w-4.5 text-[#C8F05E]" />
                  <span className="truncate">Snap Bill</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenFolderScan ? onOpenFolderScan() : onOpenSection('documents')
                  }
                  className="flex flex-col items-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 px-2 py-2.5 text-[11px] font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
                >
                  <FolderOpen className="h-4.5 w-4.5 text-[#C8F05E]" />
                  <span className="truncate">Scan Folder</span>
                </button>
                <button
                  type="button"
                  disabled={syncingInbox}
                  onClick={() => (onSyncInbox ? void onSyncInbox() : onOpenSection('settings'))}
                  className="flex flex-col items-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 px-2 py-2.5 text-[11px] font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20 disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-4.5 w-4.5 text-[#C8F05E] ${syncingInbox ? 'animate-spin' : ''}`}
                  />
                  <span className="truncate">Sync Bank</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onStartLiveVoice
                      ? onStartLiveVoice()
                      : onAskMunim('Start a quick voice check of my pending bills.')
                  }
                  className="flex flex-col items-center gap-1.5 rounded-2xl border border-[#C8F05E]/35 bg-[#C8F05E]/20 px-2 py-2.5 text-[11px] font-semibold text-[#F4FFCF] backdrop-blur-sm transition-colors hover:bg-[#C8F05E]/30"
                >
                  <Mic className="h-4.5 w-4.5 text-[#C8F05E]" />
                  <span className="truncate">Live Voice</span>
                </button>
              </div>
            </div>

            {/* Tactile Stacked Bank & Card Alert Deck (Ref 3) */}
            <div className="munim-card flex flex-col justify-between p-5 lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#141A16]">
                  Gmail &amp; Bank Alert Cards
                </p>
                <button
                  type="button"
                  onClick={() => onOpenSection('settings')}
                  className="inline-flex items-center gap-1 rounded-full bg-[#F4EFE6] px-2.5 py-1 text-[11px] font-semibold text-[#0F3321] hover:bg-[#EAE1D0]"
                >
                  <Plus className="h-3 w-3" />
                  Add Digits
                </button>
              </div>

              {/* Layered Cards */}
              <div className="relative mt-3 pt-6">
                {/* Back Brass Card */}
                <div className="munim-bank-card-secondary absolute inset-x-3 top-0 flex h-16 items-start justify-between rounded-t-[20px] px-4 pt-2.5 text-[#221B0D]">
                  <span className="text-[11px] font-bold tracking-tight">
                    {secondaryBank?.bankName ?? 'Add Collection A/c'}
                  </span>
                  <span className="font-mono-tabular text-[11px] font-bold tracking-wider">
                    {secondaryBank ? `•••• ${secondaryBank.last4}` : '•••• ----'}
                  </span>
                </div>

                {/* Front Forest Card */}
                <div className="munim-bank-card-primary relative flex flex-col justify-between rounded-[22px] p-4 text-[#F5EFE6]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#CDE5D4]">
                      {primaryBank?.bankName ?? 'No Bank Digits Yet'}
                    </span>
                    <span className="font-mono-tabular text-xs font-semibold tracking-widest text-white">
                      {primaryBank ? `•••• ${primaryBank.last4}` : 'LINK INBOX'}
                    </span>
                  </div>
                  <div className="mt-4 flex items-end justify-between gap-2">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-[#A9CEB7]">
                        Live Alerts Matched
                      </p>
                      <p className="font-mono-tabular mt-0.5 text-lg font-bold text-white">
                        {bankConflicts + pendingMatches}{' '}
                        <span className="text-[11px] font-normal text-[#CDE5D4]">
                          ({bankConflicts} debit · {pendingMatches} credit)
                        </span>
                      </p>
                    </div>
                    {pendingMatches > 0 ? (
                      <button
                        type="button"
                        onClick={() => onOpenSection('receivables')}
                        className="shrink-0 rounded-full bg-[#C8F05E] px-3 py-1.5 text-[11px] font-bold text-[#0F3321] transition-transform hover:scale-[1.02]"
                      >
                        Confirm Paid
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => (onSyncInbox ? void onSyncInbox() : onOpenSection('settings'))}
                        className="shrink-0 rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-white/25"
                      >
                        {syncingInbox ? 'Syncing…' : 'Sync'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#5D574C]">
                {bankConflicts > 0 && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#C2352B]">
                    <AlertTriangle className="h-3 w-3" />
                    {bankConflicts} already-paid UTR conflict
                  </span>
                )}
                {pendingMatches > 0 && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#15803D]">
                    <CheckCircle2 className="h-3 w-3" />
                    {pendingMatches} customer credit ready
                  </span>
                )}
                {bankConflicts === 0 && pendingMatches === 0 && (
                  <span>SPF/DKIM verified bank alert radar ready.</span>
                )}
              </p>
            </div>
          </div>

          {/* Empty Fresh Workspace Onboarding Hint */}
          {isFreshEmpty && (
            <div className="munim-card flex flex-col items-start justify-between gap-3 border-[#14532D]/15 bg-[#F2F8F3] p-5 sm:flex-row sm:items-center">
              <div>
                <p className="text-sm font-semibold text-[#0F3321]">
                  Your clean workspace is ready
                </p>
                <p className="mt-0.5 text-xs text-[#4C5A50]">
                  Zero demo records leaked. Upload a GST invoice, drop a folder of PDFs/CSVs, or sync Gmail bank alerts to populate your dashboard.
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onOpenFolderScan ? onOpenFolderScan() : onOpenSection('documents')
                  }
                  className="rounded-full bg-[#0F3321] px-4 py-2 text-xs font-semibold text-[#F5EFE6]"
                >
                  Scan Folder
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSection('documents')}
                  className="rounded-full border border-[#0F3321]/15 bg-white px-4 py-2 text-xs font-semibold text-[#0F3321]"
                >
                  Upload Bill
                </button>
              </div>
            </div>
          )}

          {/* Middle Row: Semi-Circular Health Gauge (Ref 2) + Analytics Card (Ref 1 & 2) */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Semi-Circular Cash & Shield Health Gauge Card (Ref 2) */}
            <div className="munim-card flex flex-col justify-between p-5 lg:col-span-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#141A16]">Shield Health Summary</h2>
                <button
                  type="button"
                  onClick={() => onOpenSection('gst')}
                  className="text-[11px] font-semibold text-[#14532D] hover:underline"
                >
                  GST &amp; ITC →
                </button>
              </div>

              <div className="relative mx-auto mt-2 flex flex-col items-center">
                <svg viewBox="0 0 200 112" className="w-full max-w-[240px]" aria-hidden="true">
                  <defs>
                    <linearGradient id="munimGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#0F3321" />
                      <stop offset="55%" stopColor="#1B8A4E" />
                      <stop offset="100%" stopColor="#C8F05E" />
                    </linearGradient>
                  </defs>
                  {/* Background track */}
                  <path
                    d={`M ${100 - arcRadius} 98 A ${arcRadius} ${arcRadius} 0 0 1 ${100 + arcRadius} 98`}
                    fill="none"
                    stroke="#ECE6DA"
                    strokeWidth="16"
                    strokeLinecap="round"
                  />
                  {/* Active safe cash arc */}
                  <path
                    d={`M ${100 - arcRadius} 98 A ${arcRadius} ${arcRadius} 0 0 1 ${100 + arcRadius} 98`}
                    fill="none"
                    stroke="url(#munimGaugeGrad)"
                    strokeWidth="16"
                    strokeLinecap="round"
                    strokeDasharray={`${arcDash} ${semiCircumference}`}
                  />
                </svg>
                <div className="-mt-12 text-center">
                  <p className="text-[11px] font-medium text-[#666055]">Safe Cash Ratio</p>
                  <p className="font-display text-3xl font-semibold tabular-nums text-[#0F3321]">
                    {safePct}%
                  </p>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenSection('receivables')}
                  className="rounded-2xl border border-[#0F3321]/8 bg-[#F8F6F1] px-3 py-2.5 text-left transition-colors hover:bg-[#F1ECE2]"
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#666055]">
                    Receivables (+)
                  </p>
                  <p className="font-mono-tabular mt-0.5 text-sm font-bold text-[#15803D]">
                    {summary?.receivablesSummary.unpaidTotalFormatted ?? '₹0'}
                  </p>
                  {overdueCount > 0 && (
                    <p className="text-[10px] font-semibold text-[#C2352B]">
                      {overdueCount} overdue
                    </p>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSection('documents')}
                  className="rounded-2xl border border-[#0F3321]/8 bg-[#F8F6F1] px-3 py-2.5 text-left transition-colors hover:bg-[#F1ECE2]"
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#666055]">
                    Pending Bills (−)
                  </p>
                  <p className="font-mono-tabular mt-0.5 text-sm font-bold text-[#141A16]">
                    {summary?.pendingPayablesFormatted ?? '₹0'}
                  </p>
                  <p className="text-[10px] font-medium text-[#666055]">
                    GSTR-3B: {summary?.gstFilingsSummary.netGstPayableFormatted ?? '₹0'}
                  </p>
                </button>
              </div>
            </div>

            {/* Segmented Analytics Card: 13-Week Curve vs Rounded Spend Bars (Ref 1 & 2) */}
            <div className="munim-card flex flex-col justify-between p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#141A16]">
                    {chartTab === 'curve' ? '13-Week Cash Forecast' : 'Spend Breakdown'}
                  </h2>
                  <p className="text-[11px] text-[#666055]">
                    {chartTab === 'curve'
                      ? 'Likely vs On-time vs Cautious collection scenarios'
                      : 'Category distribution computed in integer paise'}
                  </p>
                </div>

                <div className="inline-flex rounded-full border border-[#0F3321]/10 bg-[#F4EFE6] p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setChartTab('curve')}
                    className={`rounded-full px-3 py-1 transition-colors ${
                      chartTab === 'curve' ? 'bg-[#0F3321] text-white' : 'text-[#5D574C]'
                    }`}
                  >
                    13-Week
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartTab('bars')}
                    className={`rounded-full px-3 py-1 transition-colors ${
                      chartTab === 'bars' ? 'bg-[#0F3321] text-white' : 'text-[#5D574C]'
                    }`}
                  >
                    Spend Bars
                  </button>
                </div>
              </div>

              {chartTab === 'curve' ? (
                <div className="mt-4">
                  <div className="mb-3 grid grid-cols-3 gap-2 rounded-2xl bg-[#F8F6F1] p-2.5 text-[11px]">
                    <div>
                      <p className="text-[#666055]">Today</p>
                      <p className="font-mono-tabular font-bold text-[#141A16]">
                        {ins?.openingCashFormatted ?? '₹0'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#666055]">
                        Lowest ({ins?.lowestForecastWeek?.label ?? 'W1'})
                      </p>
                      <p className="font-mono-tabular font-bold text-[#B45309]">
                        {ins?.lowestForecastWeek?.balanceFormatted ?? '₹0'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#666055]">Week 13</p>
                      <p className="font-mono-tabular font-bold text-[#15803D]">
                        {forecast.length ? forecast[forecast.length - 1]!.likelyFormatted : '₹0'}
                      </p>
                    </div>
                  </div>
                  {forecast.length > 1 ? (
                    <svg viewBox={`0 0 ${wSvg} ${hSvg}`} className="h-36 w-full" aria-hidden="true">
                      <defs>
                        <linearGradient id="munimAreaFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#1B8A4E" stopOpacity="0.24" />
                          <stop offset="100%" stopColor="#1B8A4E" stopOpacity="0.01" />
                        </linearGradient>
                      </defs>
                      <path d={likelyAreaPath} fill="url(#munimAreaFill)" />
                      <polyline
                        fill="none"
                        stroke="#94A3B8"
                        strokeDasharray="4 4"
                        strokeWidth="1.8"
                        points={toPolyline((p) => p.cautiousPaise)}
                      />
                      <polyline
                        fill="none"
                        stroke="#15803D"
                        strokeWidth="2"
                        strokeOpacity="0.65"
                        points={toPolyline((p) => p.onTimePaise)}
                      />
                      <polyline
                        fill="none"
                        stroke="#0F3321"
                        strokeWidth="2.6"
                        strokeLinecap="round"
                        points={toPolyline((p) => p.likelyPaise)}
                      />
                    </svg>
                  ) : (
                    <div className="flex h-36 items-center justify-center rounded-2xl bg-[#F8F6F1] text-xs text-[#666055]">
                      Add bills or receivables to plot your 13-week runway.
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-4">
                  {spend.length > 0 ? (
                    <div className="flex h-44 items-end justify-around gap-3 rounded-2xl bg-[#F8F6F1] px-4 pt-10 pb-3">
                      {spend.slice(0, 5).map((cat, idx) => {
                        const pctH = Math.max(16, Math.round((cat.amountPaise / maxSpend) * 100));
                        const isTop = idx === 0;
                        return (
                          <div
                            key={cat.category}
                            className="relative flex h-full flex-1 flex-col items-center justify-end gap-2"
                          >
                            {isTop && (
                              <span className="font-mono-tabular -mb-1 whitespace-nowrap rounded-full bg-[#0F3321] px-2.5 py-0.5 text-[10px] font-bold text-[#C8F05E] shadow-xs">
                                {cat.amountFormatted}
                              </span>
                            )}
                            <div
                              style={{ height: `${pctH}%` }}
                              className={`w-full max-w-[46px] rounded-t-2xl rounded-b-lg transition-all ${
                                isTop
                                  ? 'bg-gradient-to-t from-[#0F3321] to-[#23864E]'
                                  : 'bg-[#DFDAD0] hover:bg-[#C6D2C9]'
                              }`}
                            />
                            <span className="max-w-full truncate text-[10px] font-medium text-[#4C483F]">
                              {cat.category.split(' ')[0]}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex h-44 items-center justify-center rounded-2xl bg-[#F8F6F1] text-xs text-[#666055]">
                      No supplier spend recorded yet.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Row: Avatar-Led Payout Priority + Recurring Outflows (Ref 2 & 3) */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="munim-card p-5 lg:col-span-7">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#141A16]">Payout Priority</h2>
                <button
                  type="button"
                  onClick={() => onOpenSection('documents')}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#14532D] hover:underline"
                >
                  Open Bills <ArrowUpRight className="h-3 w-3" />
                </button>
              </div>
              {payFirst.length === 0 ? (
                <p className="rounded-2xl bg-[#F8F6F1] px-4 py-6 text-center text-xs text-[#666055]">
                  No pending supplier bills awaiting approval.
                </p>
              ) : (
                <div className="space-y-2">
                  {payFirst.slice(0, 4).map((item) => {
                    const isHold = item.verdictTier === 'HIGH';
                    const initials = item.supplierName
                      .split(' ')
                      .slice(0, 2)
                      .map((w) => w[0] ?? '')
                      .join('')
                      .toUpperCase();
                    return (
                      <button
                        key={item.invoiceId}
                        type="button"
                        onClick={() => onOpenInvoice(item.invoiceId)}
                        className="flex w-full items-center gap-3 rounded-2xl border border-[#0F3321]/[0.06] bg-[#FAF8F4] px-3.5 py-2.5 text-left transition-colors hover:bg-white hover:shadow-xs"
                      >
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            isHold
                              ? 'bg-[#FEE2E2] text-[#B91C1C]'
                              : 'bg-[#E5F2E8] text-[#0F3321]'
                          }`}
                        >
                          {initials || 'SB'}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-[#141A16]">
                            {item.supplierName}
                          </p>
                          <p className="truncate text-[11px] text-[#666055]">{item.reason}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="font-mono-tabular text-xs font-bold text-[#141A16]">
                            {item.amountFormatted}
                          </p>
                          <span
                            className={`text-[10px] font-bold ${
                              isHold ? 'text-[#C2352B]' : 'text-[#15803D]'
                            }`}
                          >
                            {isHold ? 'HOLD' : item.action === 'REVIEW_CEILING' ? '> ₹25k' : 'SAFE'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="munim-card p-5 lg:col-span-5">
              <h2 className="mb-3 text-sm font-semibold text-[#141A16]">
                Recurring Monthly Outflows
              </h2>
              {recurring.length === 0 ? (
                <p className="rounded-2xl bg-[#F8F6F1] px-4 py-6 text-center text-xs text-[#666055]">
                  Fixed rent, payroll &amp; utility outflows appear here once added.
                </p>
              ) : (
                <div className="space-y-2">
                  {recurring.slice(0, 4).map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[#0F3321]/[0.06] bg-[#FAF8F4] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#141A16]">{r.name}</p>
                        <p className="truncate text-[11px] text-[#666055]">
                          {r.category} · {r.cadence}
                        </p>
                      </div>
                      <span className="font-mono-tabular shrink-0 text-xs font-bold text-[#141A16]">
                        {r.amountFormatted}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
