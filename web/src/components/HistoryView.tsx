/**
 * Feature: Workspace Audit Trail & Action History (`components/HistoryView.tsx`)
 * Use Cases:
 * - Shows a chronological, tamper-evident log of every bill approval, rejection, void, ITC
 *   decision, reminder sent, import, and profile update — with the named actor and timestamp.
 */
import { History, Menu, UserCheck } from 'lucide-react';
import type { HistoryTimelineEntry } from '../lib/api';

interface HistoryViewProps {
  entries: HistoryTimelineEntry[];
  onOpenSidebarMobile: () => void;
}

function formatIndianTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function HistoryView({ entries, onOpenSidebarMobile }: HistoryViewProps) {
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
              Accountability Ledger
            </div>
            <h1 className="text-base font-bold text-[#161B17]">History &amp; Audit Trail</h1>
          </div>
        </div>
      </header>

      <div className="munim-scroll flex-1 overflow-y-auto px-4 py-5 pb-24 sm:px-6 lg:pb-8">
        <div className="mx-auto max-w-4xl space-y-2.5">
          {entries.length === 0 ? (
            <div className="flex flex-col items-center rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] px-6 py-12 text-center">
              <History className="h-8 w-8 text-[#756F63]" />
              <div className="mt-3 text-sm font-bold text-[#161B17]">No recorded actions yet</div>
              <p className="mt-1 text-xs text-[#5D574C]">
                Approving bills, sending reminders, or editing settings records an entry here.
              </p>
            </div>
          ) : (
            entries.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] px-4 py-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#E8EFE9] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#14532D]">
                      {entry.action.replace(/_/g, ' ')}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#3D4840]">
                      <UserCheck className="h-3.5 w-3.5 text-[#14532D]" />
                      {entry.actorLabel}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-[#161B17]">{entry.summary}</p>
                </div>
                <div className="shrink-0 text-xs tabular-nums text-[#756F63]">
                  {formatIndianTime(entry.createdAt)}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
