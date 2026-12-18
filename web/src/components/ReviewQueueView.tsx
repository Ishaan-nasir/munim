/**
 * Feature: Unified Pending Review Queue (`components/ReviewQueueView.tsx`)
 * Use Cases:
 * - Gathers every item awaiting the owner's decision in one screen (high-risk & safe pending bills,
 *   overdue customer receivables, and due/overdue GST returns) with 1-tap navigation.
 */
import { AlertTriangle, ArrowRight, CheckCircle2, FileCheck2, FileSpreadsheet, Menu, ReceiptIndianRupee } from 'lucide-react';
import { useState } from 'react';
import type { ReviewQueueItem, ReviewQueueResponse } from '../lib/api';

interface ReviewQueueViewProps {
  queue: ReviewQueueResponse | null;
  onOpenItem: (item: ReviewQueueItem) => void;
  onOpenSidebarMobile: () => void;
}

export function ReviewQueueView({
  queue,
  onOpenItem,
  onOpenSidebarMobile,
}: ReviewQueueViewProps) {
  const [filter, setFilter] = useState<'all' | 'bill' | 'receivable' | 'gst'>('all');
  const items = (queue?.items ?? []).filter((item) => filter === 'all' || item.kind === filter);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#F5EFE6]">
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
              Unified Inbox
            </div>
            <h1 className="text-base font-bold text-[#161B17]">
              Review Queue ({queue?.totalCount ?? 0})
            </h1>
          </div>
        </div>
      </header>

      <div className="munim-scroll flex-1 overflow-y-auto px-4 py-5 pb-24 sm:px-6 lg:pb-8">
        <div className="mx-auto max-w-4xl space-y-4">
          {/* Filter Pills */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all' as const, label: `All (${queue?.totalCount ?? 0})` },
              { id: 'bill' as const, label: `Bills (${queue?.pendingBillsCount ?? 0})` },
              { id: 'receivable' as const, label: `Overdue Dues (${queue?.overdueReceivablesCount ?? 0})` },
              { id: 'gst' as const, label: `GST Filings (${queue?.urgentFilingsCount ?? 0})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  filter === tab.id
                    ? 'bg-[#14532D] text-[#F5EFE6]'
                    : 'border border-[#DFD5C2] bg-[#FBF8F3] text-[#3D4840] hover:bg-[#EAE1D0]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {items.length === 0 ? (
            <div className="flex flex-col items-center rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] px-6 py-12 text-center">
              <CheckCircle2 className="h-8 w-8 text-[#15803D]" />
              <div className="mt-3 text-sm font-bold text-[#161B17]">All caught up</div>
              <p className="mt-1 text-xs text-[#5D574C]">
                No pending bills, overdue customers, or urgent GST returns in this filter.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {items.map((item) => {
                const Icon =
                  item.kind === 'bill'
                    ? FileCheck2
                    : item.kind === 'receivable'
                      ? ReceiptIndianRupee
                      : FileSpreadsheet;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenItem(item)}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4 text-left transition-colors hover:border-[#14532D]"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          item.severity === 'HIGH'
                            ? 'bg-[#FEF2F2] text-[#B3261E]'
                            : 'bg-[#E8EFE9] text-[#14532D]'
                        }`}
                      >
                        {item.severity === 'HIGH' ? (
                          <AlertTriangle className="h-4 w-4" />
                        ) : (
                          <Icon className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#161B17]">{item.title}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              item.severity === 'HIGH'
                                ? 'bg-[#FEE2E2] text-[#B3261E]'
                                : item.severity === 'MEDIUM'
                                  ? 'bg-[#FEF3C7] text-[#B45309]'
                                  : 'bg-[#E6F2EA] text-[#14532D]'
                            }`}
                          >
                            {item.severity}
                          </span>
                        </div>
                        <div className="mt-1 line-clamp-2 text-xs text-[#5D574C]">{item.subtitle}</div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-sm font-bold tabular-nums text-[#161B17]">
                        {item.amountFormatted}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#14532D]">
                        {item.actionLabel}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
