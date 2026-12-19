/**
 * Feature: Unified Pending Review Queue (`components/ReviewQueueView.tsx`)
 * Consolidates pending bills, verified bank-alert confirmations, overdue receivables, and GST returns
 * with clean Filter + Sort dropdowns and HoldConfirmModal for destructive clears.
 */
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  FileSpreadsheet,
  Landmark,
  ReceiptIndianRupee,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import type { ReviewQueueItem, ReviewQueueResponse, WorkspaceAlertItem } from '../lib/api';
import { HoldConfirmModal } from './micro/HoldConfirmModal';
import { PageTopBar } from './PageTopBar';

interface ReviewQueueViewProps {
  queue: ReviewQueueResponse | null;
  onOpenItem: (item: ReviewQueueItem) => void;
  onDismissItem?: (item: ReviewQueueItem) => Promise<void>;
  onOpenSidebarMobile: () => void;
  alerts?: WorkspaceAlertItem[];
  onSelectAlert?: (alert: WorkspaceAlertItem) => void;
}

const SEVERITY_RANK: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

function parseAmount(val: string): number {
  const num = Number(val.replace(/[^\d.]/g, ''));
  return Number.isFinite(num) ? num : 0;
}

export function ReviewQueueView({
  queue,
  onOpenItem,
  onDismissItem,
  onOpenSidebarMobile,
  alerts,
  onSelectAlert,
}: ReviewQueueViewProps) {
  const [filter, setFilter] = useState<'all' | 'bill' | 'bank_alert' | 'receivable' | 'gst'>('all');
  const [sortBy, setSortBy] = useState<'severity' | 'amount' | 'kind'>('severity');
  const [confirmClearItem, setConfirmClearItem] = useState<ReviewQueueItem | null>(null);

  const items = (queue?.items ?? [])
    .filter((item) => filter === 'all' || item.kind === filter)
    .sort((a, b) => {
      if (sortBy === 'amount') return parseAmount(b.amountFormatted) - parseAmount(a.amountFormatted);
      if (sortBy === 'kind') return a.kind.localeCompare(b.kind);
      return (SEVERITY_RANK[a.severity] ?? 3) - (SEVERITY_RANK[b.severity] ?? 3);
    });

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#F6F5F1]">
      <PageTopBar
        title={`Review Queue (${queue?.totalCount ?? 0})`}
        eyebrow="Action Required"
        onOpenSidebarMobile={onOpenSidebarMobile}
        alerts={alerts}
        onSelectAlert={onSelectAlert}
      />

      <div className="munim-scroll flex-1 overflow-y-auto px-4 py-5 pb-24 sm:px-6 lg:pb-8">
        <div className="mx-auto max-w-4xl space-y-4">
          {/* Clean Filter + Sort Dropdown Bar (no cluttered 3-pill strip!) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#111714]/[0.08] bg-white/80 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-[#5D574C]">
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
              <span>Showing {items.length}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter queue items"
                value={filter}
                onChange={(e) => setFilter(e.target.value as typeof filter)}
                className="rounded-xl border border-[#DFD5C2] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#111714] focus:border-[#15803D] focus:outline-none"
              >
                <option value="all">All ({queue?.totalCount ?? 0})</option>
                <option value="bill">Bills ({queue?.pendingBillsCount ?? 0})</option>
                <option value="bank_alert">Bank Alerts ({queue?.bankAlertsCount ?? 0})</option>
                <option value="receivable">Overdue Dues ({queue?.overdueReceivablesCount ?? 0})</option>
                <option value="gst">GST Filings ({queue?.urgentFilingsCount ?? 0})</option>
              </select>

              <select
                aria-label="Sort queue items"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="rounded-xl border border-[#DFD5C2] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#111714] focus:border-[#15803D] focus:outline-none"
              >
                <option value="severity">Sort: Risk Priority</option>
                <option value="amount">Sort: Highest Amount</option>
                <option value="kind">Sort: Category</option>
              </select>
            </div>
          </div>

          {items.length === 0 ? (
            <div className="flex flex-col items-center rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] px-6 py-12 text-center">
              <CheckCircle2 className="h-8 w-8 text-[#15803D]" />
              <div className="mt-3 text-sm font-bold text-[#161B17]">All caught up</div>
              <p className="mt-1 text-xs text-[#5D574C]">
                No pending bills, bank alerts, overdue customers, or urgent GST returns in this filter.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {items.map((item) => {
                const Icon =
                  item.kind === 'bill'
                    ? FileCheck2
                    : item.kind === 'bank_alert'
                      ? Landmark
                      : item.kind === 'receivable'
                        ? ReceiptIndianRupee
                        : FileSpreadsheet;
                const canClear = Boolean(
                  onDismissItem && (item.kind === 'bill' || item.kind === 'bank_alert'),
                );
                return (
                  <div
                    key={item.id}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#DFD5C2] bg-[#FDFBF7] p-4 transition-colors hover:border-[#0F3321]"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenItem(item)}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                    >
                      <span
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          item.severity === 'HIGH'
                            ? 'bg-[#FEF2F2] text-[#B3261E]'
                            : 'bg-[#E8EFE9] text-[#0F3321]'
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
                    </button>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenItem(item)}
                        className="flex flex-col items-end gap-1 text-right"
                      >
                        <span className="font-num text-sm font-bold text-[#161B17]">
                          {item.amountFormatted}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#14532D]">
                          {item.actionLabel}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                      </button>
                      {canClear && (
                        <button
                          type="button"
                          onClick={() => setConfirmClearItem(item)}
                          aria-label={`Dismiss ${item.title}`}
                          title="Reject or clear from queue"
                          className="rounded-xl p-2 text-[#756F63] hover:bg-[#FEF2F2] hover:text-[#C2352B]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <HoldConfirmModal
        open={Boolean(confirmClearItem)}
        variant="red"
        title={confirmClearItem?.kind === 'bill' ? 'Hold & Reject Bill?' : 'Dismiss Bank Alert?'}
        description={
          confirmClearItem
            ? `Press and hold to clear "${confirmClearItem.title}" (${confirmClearItem.amountFormatted}) from your Review Queue.`
            : ''
        }
        holdLabel={confirmClearItem?.kind === 'bill' ? 'Hold to Reject Bill' : 'Hold to Dismiss'}
        onClose={() => setConfirmClearItem(null)}
        onConfirm={async () => {
          if (!confirmClearItem || !onDismissItem) return;
          const target = confirmClearItem;
          setConfirmClearItem(null);
          await onDismissItem(target);
        }}
      />
    </div>
  );
}
