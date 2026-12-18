/**
 * Feature: Global Search Modal & Notifications Alert Drawer (`components/SearchNotificationsBar.tsx`)
 * Use Cases:
 * - Search across bills, GSTINs, customer receivables, GST filings, Company Brain rules, and chats.
 * - Notifications bell popover surfaces actionable high-risk bills, due GST returns, and overdue dues.
 */
import { Bell, FileCheck2, MessageSquareText, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  searchWorkspace,
  type WorkspaceAlertItem,
  type WorkspaceSearchResponse,
} from '../lib/api';

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  onSelectBill: (invoiceId: string) => void;
  onSelectChat: (chatId: string) => void;
  onOpenSection: (section: 'receivables' | 'gst' | 'brain') => void;
}

export function GlobalSearchModal({
  open,
  onClose,
  onSelectBill,
  onSelectChat,
  onOpenSection,
}: SearchModalProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<WorkspaceSearchResponse | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setSearching(true);
      void searchWorkspace(trimmed)
        .then((res) => setResults(res))
        .catch(() => setResults(null))
        .finally(() => setSearching(false));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, query]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search workspace"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/35 px-4 pt-16 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-[#E4DBCA] px-4 py-3">
          <Search className="h-4 w-4 text-[#14532D]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search bills, GSTIN, vendors, receivables, or chats…"
            className="min-w-0 flex-1 bg-transparent text-sm text-[#161B17] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="rounded-lg p-1 text-[#5D574C] hover:bg-[#EAE1D0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="munim-scroll max-h-96 overflow-y-auto p-3 text-xs">
          {searching && <div className="px-2 py-3 text-[#756F63]">Searching…</div>}
          {!searching && !results && (
            <div className="px-2 py-4 text-[#756F63]">
              Type a supplier name, GSTIN, invoice number, customer, or chat keyword.
            </div>
          )}
          {!searching && results && (
            <div className="space-y-3">
              {results.bills.length > 0 && (
                <div>
                  <div className="mb-1 px-2 text-[10px] font-bold uppercase tracking-wider text-[#756F63]">
                    Bills
                  </div>
                  {results.bills.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        onSelectBill(b.id);
                        onClose();
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-[#EFE9DC]"
                    >
                      <span className="flex items-center gap-2 font-medium text-[#161B17]">
                        <FileCheck2 className="h-3.5 w-3.5 text-[#14532D]" />
                        {b.supplierName} (#{b.invoiceNumber})
                      </span>
                      <span className="tabular-nums font-semibold text-[#14532D]">
                        {b.amountFormatted}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results.receivables.length > 0 && (
                <div>
                  <div className="mb-1 px-2 text-[10px] font-bold uppercase tracking-wider text-[#756F63]">
                    Receivables
                  </div>
                  {results.receivables.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        onOpenSection('receivables');
                        onClose();
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-[#EFE9DC]"
                    >
                      <span className="font-medium text-[#161B17]">
                        {r.partyName} (#{r.invoiceNumber})
                      </span>
                      <span className="tabular-nums text-[#5D574C]">{r.amountFormatted}</span>
                    </button>
                  ))}
                </div>
              )}

              {results.filings.length > 0 && (
                <div>
                  <div className="mb-1 px-2 text-[10px] font-bold uppercase tracking-wider text-[#756F63]">
                    GST Filings
                  </div>
                  {results.filings.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        onOpenSection('gst');
                        onClose();
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-[#EFE9DC]"
                    >
                      <span className="font-medium text-[#161B17]">
                        {f.returnType} · {f.periodLabel}
                      </span>
                      <span className="text-[#5D574C]">{f.status}</span>
                    </button>
                  ))}
                </div>
              )}

              {results.chats.length > 0 && (
                <div>
                  <div className="mb-1 px-2 text-[10px] font-bold uppercase tracking-wider text-[#756F63]">
                    Advisor Chats
                  </div>
                  {results.chats.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        onSelectChat(c.id);
                        onClose();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[#EFE9DC]"
                    >
                      <MessageSquareText className="h-3.5 w-3.5 shrink-0 text-[#14532D]" />
                      <span className="truncate font-medium text-[#161B17]">{c.title}</span>
                    </button>
                  ))}
                </div>
              )}

              {results.bills.length +
                results.receivables.length +
                results.filings.length +
                results.brain.length +
                results.chats.length ===
                0 && (
                <div className="px-2 py-4 text-[#756F63]">No matching records found.</div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function NotificationsBellPopover({
  alerts,
  onSelectAlert,
}: {
  alerts: WorkspaceAlertItem[];
  onSelectAlert: (alert: WorkspaceAlertItem) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications (${alerts.length})`}
        className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E4DBCA] bg-[#FBF8F3] text-[#161B17] hover:bg-[#ECE3D3]"
      >
        <Bell className="h-4 w-4" />
        {alerts.length > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B3261E] px-1 text-[10px] font-bold text-white">
            {alerts.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 w-72 rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-2 shadow-xl">
          <div className="flex items-center justify-between px-2.5 py-1.5">
            <span className="text-xs font-bold text-[#161B17]">Alerts ({alerts.length})</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-[11px] font-medium text-[#756F63] hover:text-[#161B17]"
            >
              Close
            </button>
          </div>
          {alerts.length === 0 ? (
            <div className="px-2.5 py-4 text-xs text-[#756F63]">No active alerts.</div>
          ) : (
            <div className="munim-scroll max-h-72 space-y-1 overflow-y-auto">
              {alerts.map((al) => (
                <button
                  key={al.id}
                  type="button"
                  onClick={() => {
                    onSelectAlert(al);
                    setOpen(false);
                  }}
                  className="w-full rounded-xl p-2.5 text-left hover:bg-[#EFE9DC]"
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#161B17]">
                    <span className="truncate">{al.title}</span>
                    <span
                      className={`shrink-0 text-[10px] font-bold ${
                        al.severity === 'HIGH' ? 'text-[#B3261E]' : 'text-[#B45309]'
                      }`}
                    >
                      {al.severity}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#5D574C]">{al.detail}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
