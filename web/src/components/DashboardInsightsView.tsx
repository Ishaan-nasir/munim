/**
 * Feature: Flagship Editorial Fintech Overview (`components/DashboardInsightsView.tsx`)
 * Use Cases:
 * - Direct 1:1 synthesis of all 3 references in Munim's clean alabaster & deep-forest identity:
 *   1. Ref 1: Centered Wallet Balance hero (`Manrope` geometric sans) + 4 uniform glass action tiles
 *      + dark emerald glowing-dot bar chart with floating white callout pill.
 *   2. Ref 2: Multi-stop semi-circular Safe Cash gauge with fine outer radial tick marks & animated sweep.
 *   3. Ref 3: Tactile stacked HDFC/ICICI last-4 bank alert cards + crisp white avatar-led rows.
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
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import type { GmailStatusResponse, WorkspaceAlertItem, WorkspaceSummary } from '../lib/api';
import { PageTopBar } from './PageTopBar';

interface DashboardInsightsViewProps {
  summary: WorkspaceSummary | null;
  gmailStatus?: GmailStatusResponse | null;
  onSyncInbox?: () => Promise<void>;
  syncingInbox?: boolean;
  onOpenSidebarMobile: () => void;
  alerts?: WorkspaceAlertItem[];
  onSelectAlert?: (alert: WorkspaceAlertItem) => void;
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
  alerts,
  onSelectAlert,
  onOpenQueue,
  reviewQueueCount = 0,
  onOpenFolderScan,
  onStartLiveVoice,
  onAskMunim,
  onOpenInvoice,
  onOpenSection,
}: DashboardInsightsViewProps) {
  const [chartTab, setChartTab] = useState<'curve' | 'bars'>('bars');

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

  // Semi-circular Health Gauge math with fine outer radial ticks (Ref 2)
  const openingNum = parseRupeeShort(ins?.openingCashFormatted);
  const heldNum = parseRupeeShort(summary?.pendingHoldFormatted);
  const safeRatio =
    openingNum > 0 ? Math.max(0.08, Math.min(1, (openingNum - heldNum) / openingNum)) : 1;
  const safePct = Math.round(safeRatio * 100);
  const arcRadius = 70;
  const semiCircumference = Math.PI * arcRadius;
  const arcDash = semiCircumference * safeRatio;
  const tickAngles = Array.from({ length: 29 }, (_, idx) => Math.PI + (idx / 28) * Math.PI);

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
    <div className="flex h-full flex-col overflow-hidden bg-[#F6F5F1]">
      <PageTopBar
        title="Overview"
        eyebrow="Cash & Payment Shield"
        onOpenSidebarMobile={onOpenSidebarMobile}
        alerts={alerts}
        onSelectAlert={onSelectAlert}
        onOpenQueue={onOpenQueue}
        reviewQueueCount={reviewQueueCount}
        actions={
          <button
            type="button"
            onClick={() =>
              onAskMunim(
                'Give me a quick cash flow briefing: runway, overdue receivables, bank alerts, and any risky bills.',
              )
            }
            className="munim-press hidden items-center gap-1.5 rounded-full bg-[#0F3321] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14532D] sm:inline-flex"
          >
            <TrendingUp className="h-3.5 w-3.5 text-[#C8F05E]" />
            Briefing
          </button>
        }
      />

      <div className="munim-scroll flex-1 overflow-y-auto overflow-x-hidden px-4 pt-5 pb-24 sm:px-6 lg:pb-10">
        <div className="mx-auto max-w-6xl space-y-5">
          {/* Top Row: Ref 1 Centered Wallet Balance Hero + Ref 3 Stacked Bank Alert Cards */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Ref 1 — Wallet Balance Hero (1:1 proportions, geometric Manrope sans, 4 uniform glass tiles) */}
            <div className="munim-hero-forest munim-rise flex min-w-0 flex-col justify-between rounded-[28px] p-6 text-white lg:col-span-7">
              <div className="flex flex-col items-center text-center sm:items-start sm:text-left">
                <div className="flex items-center gap-2.5">
                  <span className="text-[13px] font-medium text-white/75">Wallet Balance</span>
                  <span className="rounded-full bg-[#C8F05E] px-2.5 py-0.5 text-[11px] font-bold tracking-tight text-[#0F3321]">
                    {ins?.runwayWeeks ? `${ins.runwayWeeks} wks runway` : 'Ready'}
                  </span>
                </div>

                <p className="font-display mt-2 text-[42px] leading-none font-bold tracking-[-0.04em] tabular-nums text-white sm:text-[48px]">
                  {ins?.openingCashFormatted ?? '₹0'}
                </p>

                <p className="font-num mt-2.5 text-[12px] font-medium text-white/65">
                  Burn {ins?.monthlyBurnFormatted ?? '₹0'}/mo · Held{' '}
                  <span className="text-[#F6DC93]">{summary?.pendingHoldFormatted ?? '₹0'}</span> ·
                  Saved{' '}
                  <span className="text-[#C8F05E]">{summary?.savedByMunimFormatted ?? '₹0'}</span>
                </p>
              </div>

              {/* 4 UNIFORM glassmorphic squircle tiles (exact Ref 1 rhythm) */}
              <div className="mt-6 grid grid-cols-4 gap-2.5 sm:gap-3">
                {[
                  {
                    label: 'Snap',
                    icon: Camera,
                    onClick: () => onOpenSection('documents'),
                  },
                  {
                    label: 'Folder',
                    icon: FolderOpen,
                    onClick: () =>
                      onOpenFolderScan ? onOpenFolderScan() : onOpenSection('documents'),
                  },
                  {
                    label: syncingInbox ? 'Syncing' : 'Sync',
                    icon: RefreshCw,
                    spin: Boolean(syncingInbox),
                    disabled: Boolean(syncingInbox),
                    onClick: () => (onSyncInbox ? void onSyncInbox() : onOpenSection('settings')),
                  },
                  {
                    label: 'Voice',
                    icon: Mic,
                    onClick: () =>
                      onStartLiveVoice
                        ? onStartLiveVoice()
                        : onAskMunim('Start a quick voice check of my pending bills.'),
                  },
                ].map((act) => {
                  const Icon = act.icon;
                  return (
                    <button
                      key={act.label}
                      type="button"
                      disabled={act.disabled}
                      onClick={act.onClick}
                      className="munim-press flex flex-col items-center justify-center gap-1.5 rounded-[18px] border border-white/[0.09] bg-white/[0.11] px-2 py-3 text-[12px] font-medium text-white/95 backdrop-blur-md hover:bg-white/[0.18] disabled:opacity-60"
                    >
                      <Icon
                        className={`h-[19px] w-[19px] text-white ${act.spin ? 'animate-spin' : ''}`}
                        strokeWidth={1.75}
                      />
                      <span className="truncate">{act.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Ref 3 — Tactile Stacked Bank & Card Alert Deck */}
            <div className="munim-card munim-rise munim-delay-1 flex min-w-0 flex-col justify-between p-5 sm:p-6 lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[15px] font-bold text-[#111714]">
                  Bank Alert Cards
                </h2>
                <button
                  type="button"
                  onClick={() => onOpenSection('settings')}
                  className="munim-press inline-flex items-center gap-1 rounded-full bg-[#F2F1EC] px-3 py-1.5 text-[11px] font-semibold text-[#0F3321] hover:bg-[#E7E4DC]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Card
                </button>
              </div>

              <div className="relative mt-4 pt-7">
                {/* Back Brushed Brass Card */}
                <div className="munim-bank-card-secondary absolute inset-x-3 top-0 flex h-16 items-start justify-between rounded-t-[20px] px-4 pt-3 text-[#261D0B]">
                  <span className="text-[11px] font-bold tracking-tight">
                    {secondaryBank?.bankName ?? 'Add Collection A/c'}
                  </span>
                  <span className="font-num text-[11px] font-bold tracking-[0.06em]">
                    {secondaryBank ? `•••• ${secondaryBank.last4}` : '•••• ----'}
                  </span>
                </div>

                {/* Front Deep Forest Card */}
                <div className="munim-bank-card-primary relative flex flex-col justify-between rounded-[22px] p-4.5 text-white">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="h-5 w-7 rounded-[5px] border border-white/25 bg-gradient-to-br from-[#F3D78C] to-[#C9A55C] opacity-90" />
                      <span className="text-[12px] font-semibold text-white/90">
                        {primaryBank?.bankName ?? 'Link Gmail Inbox'}
                      </span>
                    </div>
                    <span className="font-num text-[12px] font-semibold tracking-[0.08em] text-white/95">
                      {primaryBank ? `•••• ${primaryBank.last4}` : 'UNLINKED'}
                    </span>
                  </div>

                  <div className="mt-5 flex items-end justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-white/60">
                        Verified Alerts
                      </p>
                      <p className="font-display mt-0.5 text-[22px] leading-none font-bold tabular-nums text-white">
                        {bankConflicts + pendingMatches}{' '}
                        <span className="text-[12px] font-medium text-white/70">
                          ({bankConflicts} debit · {pendingMatches} credit)
                        </span>
                      </p>
                    </div>
                    {pendingMatches > 0 ? (
                      <button
                        type="button"
                        onClick={() => onOpenSection('receivables')}
                        className="munim-press shrink-0 rounded-full bg-[#C8F05E] px-3.5 py-1.5 text-[11px] font-bold text-[#0F3321]"
                      >
                        Confirm Paid
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onSyncInbox ? void onSyncInbox() : onOpenSection('settings')
                        }
                        className="munim-press shrink-0 rounded-full bg-white/15 px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/25"
                      >
                        {syncingInbox ? 'Syncing…' : 'Sync'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-[#5C625D]">
                {bankConflicts > 0 && (
                  <span className="inline-flex items-center gap-1 text-[#C2352B]">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {bankConflicts} UTR duplicate caught
                  </span>
                )}
                {pendingMatches > 0 && (
                  <span className="inline-flex items-center gap-1 text-[#15803D]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {pendingMatches} credit match ready
                  </span>
                )}
                {bankConflicts === 0 && pendingMatches === 0 && (
                  <span>SPF/DKIM verified bank alert radar ready.</span>
                )}
              </div>
            </div>
          </div>

          {/* Empty Fresh Workspace Banner */}
          {isFreshEmpty && (
            <div className="munim-card munim-rise flex flex-col items-start justify-between gap-3 border-[#14532D]/15 bg-[#F2F8F3] p-5 sm:flex-row sm:items-center">
              <div>
                <p className="font-display text-sm font-bold text-[#0F3321]">
                  Your clean workspace is ready
                </p>
                <p className="mt-0.5 text-xs text-[#4C5A50]">
                  Zero demo records leaked. Upload a GST bill, scan a folder of PDFs/CSVs, or sync Gmail bank alerts.
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onOpenFolderScan ? onOpenFolderScan() : onOpenSection('documents')
                  }
                  className="munim-press rounded-full bg-[#0F3321] px-4 py-2 text-xs font-semibold text-white"
                >
                  Scan Folder
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSection('documents')}
                  className="munim-press rounded-full border border-[#0F3321]/15 bg-white px-4 py-2 text-xs font-semibold text-[#0F3321]"
                >
                  Upload Bill
                </button>
              </div>
            </div>
          )}

          {/* Middle Row: Ref 2 Semi-Circular Summary Gauge + Ref 1 Dark Glowing-Dot Bar Analytics */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Ref 2 — Multi-Stop Semi-Circular Health Gauge w/ Outer Radial Tick Marks */}
            <div className="munim-card munim-rise munim-delay-2 flex min-w-0 flex-col justify-between p-5 sm:p-6 lg:col-span-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[15px] font-bold text-[#111714]">Summary</h2>
                <button
                  type="button"
                  onClick={() => onOpenSection('gst')}
                  className="rounded-full bg-[#F2F1EC] px-3 py-1 text-[11px] font-semibold text-[#3C423E] hover:bg-[#E7E4DC]"
                >
                  GST &amp; ITC →
                </button>
              </div>

              <div className="relative mx-auto mt-1 flex flex-col items-center">
                <svg viewBox="0 0 220 124" className="w-full max-w-[260px]" aria-hidden="true">
                  <defs>
                    <linearGradient id="munimGaugeSmooth" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#0D9488" />
                      <stop offset="48%" stopColor="#16A34A" />
                      <stop offset="82%" stopColor="#C8F05E" />
                      <stop offset="100%" stopColor="#F4B88A" />
                    </linearGradient>
                  </defs>
                  {/* Fine outer radial tick scale (Ref 2 signature detail) */}
                  {tickAngles.map((ang, i) => {
                    const r1 = 83;
                    const r2 = i % 7 === 0 ? 90 : 87;
                    return (
                      <line
                        key={i}
                        x1={(110 + Math.cos(ang) * r1).toFixed(1)}
                        y1={(108 + Math.sin(ang) * r1).toFixed(1)}
                        x2={(110 + Math.cos(ang) * r2).toFixed(1)}
                        y2={(108 + Math.sin(ang) * r2).toFixed(1)}
                        stroke={i / 28 <= safeRatio ? '#16A34A' : '#DDDAD2'}
                        className={i / 28 <= safeRatio ? '' : 'munim-gauge-tick-off'}
                        strokeWidth={i % 7 === 0 ? '1.8' : '1.1'}
                        strokeLinecap="round"
                      />
                    );
                  })}
                  <path
                    d={`M ${110 - arcRadius} 108 A ${arcRadius} ${arcRadius} 0 0 1 ${110 + arcRadius} 108`}
                    fill="none"
                    stroke="#ECEAE4"
                    className="munim-gauge-track"
                    strokeWidth="15"
                    strokeLinecap="round"
                  />
                  <path
                    d={`M ${110 - arcRadius} 108 A ${arcRadius} ${arcRadius} 0 0 1 ${110 + arcRadius} 108`}
                    fill="none"
                    stroke="url(#munimGaugeSmooth)"
                    strokeWidth="15"
                    strokeLinecap="round"
                    strokeDasharray={`${arcDash} ${semiCircumference}`}
                    className="munim-arc-sweep"
                  />
                </svg>
                <div className="-mt-12 text-center">
                  <p className="text-[11px] font-medium text-[#6C726E]">Safe Cash Ratio</p>
                  <p className="font-display text-[36px] leading-tight font-bold tabular-nums text-[#111714]">
                    {safePct}%
                  </p>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenSection('receivables')}
                  className="munim-press rounded-2xl border border-[#111714]/[0.05] bg-[#F7F6F2] px-3.5 py-3 text-left hover:bg-[#EFECE6]"
                >
                  <p className="text-[11px] font-medium text-[#6C726E]">Receivables</p>
                  <p className="font-num mt-0.5 text-[15px] font-bold text-[#15803D]">
                    +{summary?.receivablesSummary.unpaidTotalFormatted ?? '₹0'}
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
                  className="munim-press rounded-2xl border border-[#111714]/[0.05] bg-[#F7F6F2] px-3.5 py-3 text-left hover:bg-[#EFECE6]"
                >
                  <p className="text-[11px] font-medium text-[#6C726E]">Pending Bills</p>
                  <p className="font-num mt-0.5 text-[15px] font-bold text-[#111714]">
                    −{summary?.pendingPayablesFormatted ?? '₹0'}
                  </p>
                  <p className="text-[10px] font-medium text-[#6C726E]">
                    GSTR-3B {summary?.gstFilingsSummary.netGstPayableFormatted ?? '₹0'}
                  </p>
                </button>
              </div>
            </div>

            {/* Ref 1 — Segmented Analytics w/ Dark Emerald Glowing-Dot Vertical Bars */}
            <div className="munim-card munim-rise munim-delay-2 flex min-w-0 flex-col justify-between p-5 sm:p-6 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-[15px] font-bold text-[#111714]">
                    {chartTab === 'bars' ? 'Total Spend Breakdown' : '13-Week Cash Forecast'}
                  </h2>
                  <p className="text-[11px] font-medium text-[#6C726E]">
                    {chartTab === 'bars'
                      ? 'Computed deterministically in integer paise'
                      : 'Likely vs On-time vs Cautious collection curves'}
                  </p>
                </div>

                {/* Ref 1 signature Lime/Forest pill toggle */}
                <div className="inline-flex rounded-full bg-[#0F3321] p-1 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setChartTab('bars')}
                    className={`munim-press rounded-full px-3.5 py-1 transition-all ${
                      chartTab === 'bars'
                        ? 'bg-[#C8F05E] text-[#0F3321]'
                        : 'text-white/75 hover:text-white'
                    }`}
                  >
                    Spend Bars
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartTab('curve')}
                    className={`munim-press rounded-full px-3.5 py-1 transition-all ${
                      chartTab === 'curve'
                        ? 'bg-[#C8F05E] text-[#0F3321]'
                        : 'text-white/75 hover:text-white'
                    }`}
                  >
                    13-Week
                  </button>
                </div>
              </div>

              {chartTab === 'bars' ? (
                <div className="munim-analytics-dark mt-4 rounded-[24px] px-4 pt-5 pb-4 text-white sm:px-6">
                  <div className="mb-2 flex items-baseline justify-between">
                    <div>
                      <p className="text-[11px] font-medium text-white/60">Top spend category</p>
                      <p className="font-display text-[22px] font-bold tabular-nums text-white">
                        {spend[0]?.amountFormatted ?? '₹0'}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold text-[#C8F05E]">
                      {spend[0]?.category ?? 'No data'}
                    </span>
                  </div>

                  {spend.length > 0 ? (
                    <div className="flex h-[184px] items-end justify-around gap-3 pt-10">
                      {spend.slice(0, 5).map((cat, idx) => {
                        const pctH = Math.max(22, Math.round((cat.amountPaise / maxSpend) * 100));
                        const isTop = idx === 0;
                        return (
                          <div
                            key={cat.category}
                            className="relative flex h-full flex-1 flex-col items-center justify-end gap-2"
                          >
                            {isTop && (
                              <div className="relative mb-0.5 flex flex-col items-center">
                                <span className="font-num whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F3321] shadow-md">
                                  {cat.amountFormatted}
                                </span>
                                <span className="-mt-1 h-2 w-2 rotate-45 bg-white" />
                              </div>
                            )}

                            {/* Glowing bar dot + rounded vertical pillar (exact Ref 1) */}
                            <div className="relative flex w-full flex-1 items-end justify-center">
                              <div
                                style={{
                                  height: `${pctH}%`,
                                  animationDelay: `${idx * 65}ms`,
                                }}
                                className={`munim-bar-grow relative w-full max-w-[44px] rounded-t-2xl rounded-b-xl ${
                                  isTop
                                    ? 'bg-gradient-to-t from-[#75B93A] via-[#A9E04C] to-[#C8F05E] shadow-[0_0_24px_rgba(200,240,94,0.38)]'
                                    : 'bg-white/[0.16] hover:bg-white/[0.24]'
                                }`}
                              >
                                <span
                                  className={`absolute left-1/2 -top-1.5 h-2.5 w-2.5 -translate-x-1/2 rounded-full ${
                                    isTop
                                      ? 'bg-white shadow-[0_0_10px_rgba(255,255,255,0.9)]'
                                      : 'bg-[#C8F05E]/85'
                                  }`}
                                />
                              </div>
                            </div>

                            <span className="max-w-full truncate text-[11px] font-medium text-white/75">
                              {cat.category.split(' ')[0]}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex h-[184px] items-center justify-center text-xs text-white/60">
                      No supplier spend recorded yet.
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-4">
                  <div className="mb-3 grid grid-cols-3 gap-2 rounded-2xl bg-[#F7F6F2] p-3 text-[11px]">
                    <div>
                      <p className="text-[#6C726E]">Today</p>
                      <p className="font-num mt-0.5 text-[14px] font-bold text-[#111714]">
                        {ins?.openingCashFormatted ?? '₹0'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#6C726E]">
                        Lowest ({ins?.lowestForecastWeek?.label ?? 'W1'})
                      </p>
                      <p className="font-num mt-0.5 text-[14px] font-bold text-[#B45309]">
                        {ins?.lowestForecastWeek?.balanceFormatted ?? '₹0'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#6C726E]">Week 13</p>
                      <p className="font-num mt-0.5 text-[14px] font-bold text-[#15803D]">
                        {forecast.length ? forecast[forecast.length - 1]!.likelyFormatted : '₹0'}
                      </p>
                    </div>
                  </div>
                  {forecast.length > 1 ? (
                    <svg viewBox={`0 0 ${wSvg} ${hSvg}`} className="h-44 w-full" aria-hidden="true">
                      <defs>
                        <linearGradient id="munimAreaClean" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#16A34A" stopOpacity="0.22" />
                          <stop offset="100%" stopColor="#16A34A" stopOpacity="0.01" />
                        </linearGradient>
                      </defs>
                      <path d={likelyAreaPath} fill="url(#munimAreaClean)" />
                      <polyline
                        fill="none"
                        stroke="#A1A8A3"
                        strokeDasharray="4 4"
                        strokeWidth="1.8"
                        points={toPolyline((p) => p.cautiousPaise)}
                      />
                      <polyline
                        fill="none"
                        stroke="#16A34A"
                        strokeWidth="2"
                        strokeOpacity="0.65"
                        points={toPolyline((p) => p.onTimePaise)}
                      />
                      <polyline
                        fill="none"
                        stroke="#0F3321"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        points={toPolyline((p) => p.likelyPaise)}
                      />
                    </svg>
                  ) : (
                    <div className="flex h-44 items-center justify-center rounded-2xl bg-[#F7F6F2] text-xs text-[#6C726E]">
                      Add bills or receivables to plot your 13-week runway.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Row: Ref 2/3 Avatar-Led Payout Priority & Recurring Outflows */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="munim-card munim-rise munim-delay-3 min-w-0 overflow-hidden p-5 sm:p-6 lg:col-span-7">
              <div className="mb-3.5 flex items-center justify-between">
                <h2 className="font-display text-[15px] font-bold text-[#111714]">
                  Payout Priority
                </h2>
                <button
                  type="button"
                  onClick={() => onOpenSection('documents')}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F3321] hover:underline"
                >
                  See All <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
              {payFirst.length === 0 ? (
                <p className="rounded-2xl bg-[#F7F6F2] px-4 py-6 text-center text-xs text-[#6C726E]">
                  No pending supplier bills awaiting approval.
                </p>
              ) : (
                <div className="space-y-2.5">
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
                        className="munim-press flex w-full min-w-0 items-center gap-3 rounded-2xl border border-[#111714]/[0.05] bg-[#FAF9F6] px-3 py-3 text-left hover:bg-white hover:shadow-xs sm:gap-3.5 sm:px-3.5"
                      >
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            isHold
                              ? 'bg-[#FEE2E2] text-[#B91C1C]'
                              : 'bg-[#E3F1E7] text-[#0F3321]'
                          }`}
                        >
                          {initials || 'SB'}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-semibold text-[#111714]">
                            {item.supplierName}
                          </p>
                          <p className="truncate text-[11px] text-[#6C726E]">{item.reason}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="font-num text-[14px] font-bold text-[#111714]">
                            {item.amountFormatted}
                          </p>
                          <span
                            className={`text-[10px] font-bold tracking-wide ${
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

            <div className="munim-card munim-rise munim-delay-4 min-w-0 overflow-hidden p-5 sm:p-6 lg:col-span-5">
              <h2 className="font-display mb-3.5 text-[15px] font-bold text-[#111714]">
                Recurring Monthly Outflows
              </h2>
              {recurring.length === 0 ? (
                <p className="rounded-2xl bg-[#F7F6F2] px-4 py-6 text-center text-xs text-[#6C726E]">
                  Fixed rent, payroll &amp; utility outflows appear here once added.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {recurring.slice(0, 4).map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[#111714]/[0.05] bg-[#FAF9F6] px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-[#111714]">{r.name}</p>
                        <p className="truncate text-[11px] text-[#6C726E]">
                          {r.category} · {r.cadence}
                        </p>
                      </div>
                      <span className="font-num shrink-0 text-[14px] font-bold text-[#111714]">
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
