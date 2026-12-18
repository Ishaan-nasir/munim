/**
 * Feature: GST Filing Calendar, Clyve v4 Keep/Reverse ITC & CA CSV Export (`components/GstReportsView.tsx`)
 * Use Cases:
 * - Displays GSTR-1 / GSTR-3B filing status, ARN codes, and Net GST Payable calculation.
 * - Implements Clyve v4 interactive Keep ITC vs Reverse ITC toggles per bill, recalculating
 *   Claimable ITC and Net Payable live in Cloud Firestore + reflecting inside Purchase Register CSV.
 */
import { CalendarCheck2, Download, Menu, MessageSquareText } from 'lucide-react';
import { useState } from 'react';
import {
  getPurchaseRegisterCsvUrl,
  setItcDecision,
  type WorkspaceSummary,
} from '../lib/api';

interface GstReportsViewProps {
  summary: WorkspaceSummary | null;
  onOpenSidebarMobile: () => void;
  onAskMunim: (question: string) => void;
  onSummaryUpdated: (summary: WorkspaceSummary) => void;
}

export function GstReportsView({
  summary,
  onOpenSidebarMobile,
  onAskMunim,
  onSummaryUpdated,
}: GstReportsViewProps) {
  const [busyInvoiceId, setBusyInvoiceId] = useState<string | null>(null);
  const gst = summary?.gstFilingsSummary;
  const hasBlockedItc = Boolean(
    gst?.blockedItcFormatted && gst.blockedItcFormatted !== '₹0' && gst.blockedItcFormatted !== '₹0.00',
  );

  const handleToggleItc = async (invoiceId: string, decision: 'KEEP' | 'REVERSE') => {
    setBusyInvoiceId(invoiceId);
    try {
      const res = await setItcDecision(invoiceId, decision);
      onSummaryUpdated(res.summary);
    } finally {
      setBusyInvoiceId(null);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#F5EFE6]">
      <header className="flex items-center justify-between gap-2 border-b border-[#E4DBCA] bg-[#FBF8F3] px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenSidebarMobile}
            aria-label="Open menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#DFD5C2] bg-[#F5EFE6] text-[#161B17] hover:bg-[#EAE1D0] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <h1 className="font-display truncate text-lg font-semibold text-[#161B17]">GST &amp; ITC</h1>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <a
            href={getPurchaseRegisterCsvUrl()}
            download="munim-purchase-register.csv"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#D8CEBB] bg-[#F5EFE6] px-2.5 py-1.5 text-xs font-semibold text-[#14532D] hover:bg-[#EAE1D0]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </a>
          <button
            type="button"
            onClick={() => onAskMunim('Is my Nov GST filed and how much Net GSTR-3B is payable?')}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-[#F5EFE6] hover:bg-[#1B5E3A]"
          >
            <MessageSquareText className="h-3.5 w-3.5" />
            <span>Ask</span>
          </button>
        </div>
      </header>

      <div className="munim-scroll flex-1 overflow-y-auto px-4 py-5 pb-24 sm:px-6 lg:pb-8">
        <div className="mx-auto max-w-5xl space-y-5">
          {/* GSTR-3B Net Computation Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4">
              <div className="text-xs font-medium text-[#5D574C]">Output Tax</div>
              <div className="tabular-nums mt-1.5 text-xl font-bold text-[#161B17]">
                {gst?.outputGstFormatted ?? '₹0'}
              </div>
              <div className="mt-0.5 text-[11px] text-[#6B6559]">From sales ledger</div>
            </div>
            <div className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4">
              <div className="text-xs font-medium text-[#5D574C]">Claimable ITC</div>
              <div className="tabular-nums mt-1.5 text-xl font-bold text-[#15803D]">
                {gst?.eligibleItcFormatted ?? '₹0'}
              </div>
              <div className="mt-0.5 text-[11px] text-[#6B6559]">Verified purchases</div>
            </div>
            <div className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4">
              <div className="text-xs font-medium text-[#5D574C]">Reversed / Held</div>
              <div
                className={`tabular-nums mt-1.5 text-xl font-bold ${
                  hasBlockedItc ? 'text-[#B3261E]' : 'text-[#161B17]'
                }`}
              >
                {gst?.blockedItcFormatted ?? '₹0'}
              </div>
              <div className="mt-0.5 text-[11px] text-[#6B6559]">Excluded from 3B claim</div>
            </div>
            <div className="rounded-2xl bg-[#14532D] p-4 text-[#F5EFE6]">
              <div className="text-xs font-medium text-[#C5DFCD]">Net 3B Payable</div>
              <div className="tabular-nums mt-1.5 text-xl font-bold">
                {gst?.netGstPayableFormatted ?? '₹0'}
              </div>
              <div className="mt-0.5 text-[11px] text-[#D1E7D7]">Output − Claimable ITC</div>
            </div>
          </div>

          {/* Filing Calendar */}
          <div className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#161B17]">
              <CalendarCheck2 className="h-4 w-4 text-[#14532D]" />
              Statutory Filing Calendar
            </h2>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {(gst?.filings ?? []).map((f) => (
                <div
                  key={f.id}
                  className="rounded-xl border border-[#EAE1D0] bg-[#FAF6EE] p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#161B17]">
                      {f.returnType} · {f.periodLabel}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        f.status === 'FILED'
                          ? 'bg-[#ECFDF5] text-[#15803D]'
                          : f.status === 'DUE_SOON'
                            ? 'bg-[#FFFBEB] text-[#B45309]'
                            : 'bg-[#EFE9DC] text-[#5D574C]'
                      }`}
                    >
                      {f.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="tabular-nums mt-1.5 text-[#5D574C]">
                    Output Tax: {f.outputTaxFormatted}
                  </div>
                  <div className="font-mono-tabular mt-0.5 text-[11px] text-[#6B6559]">
                    {f.arn ? `ARN ${f.arn} (${f.filedAt})` : `Due ${f.dueDate}`}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Interactive Clyve v4 Keep / Reverse ITC Working Draft Table */}
          <div className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#161B17]">
                  GSTR-3B Input Tax Credit Review (Keep vs Reverse)
                </h2>
                <p className="text-xs text-[#6B6559]">
                  Reversing an invoice immediately takes its GST out of Claimable ITC and updates Net Payable &amp; CA CSV export.
                </p>
              </div>
            </div>

            <div className="mt-3 space-y-2">
              {(gst?.itcCandidates ?? []).map((row) => (
                <div
                  key={row.invoiceId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EAE1D0] bg-[#FFFFFF] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#161B17]">
                      {row.supplierName} · #{row.invoiceNumber}
                    </div>
                    <div className="truncate text-[11px] text-[#6B6559]">{row.reason}</div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="tabular-nums font-bold text-[#14532D]">
                        Tax {row.taxAmountFormatted}
                      </div>
                      <div className="tabular-nums text-[10px] text-[#6B6559]">
                        Bill {row.grandTotalFormatted}
                      </div>
                    </div>

                    <div className="inline-flex rounded-lg border border-[#DFD5C2] bg-[#F5EFE6] p-0.5">
                      <button
                        type="button"
                        disabled={busyInvoiceId === row.invoiceId}
                        onClick={() => void handleToggleItc(row.invoiceId, 'KEEP')}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                          row.effectiveDecision === 'KEEP'
                            ? 'bg-[#15803D] text-white'
                            : 'text-[#5D574C]'
                        }`}
                      >
                        Keep ITC
                      </button>
                      <button
                        type="button"
                        disabled={busyInvoiceId === row.invoiceId}
                        onClick={() => void handleToggleItc(row.invoiceId, 'REVERSE')}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                          row.effectiveDecision === 'REVERSE'
                            ? 'bg-[#C2352B] text-white'
                            : 'text-[#5D574C]'
                        }`}
                      >
                        Reverse
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
