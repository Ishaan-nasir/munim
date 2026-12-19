/**
 * Feature: Pixel-Style Frosted Universal Search Sheet & Viewport-Clamped Alerts Popover
 * (`components/SearchNotificationsBar.tsx`)
 */
import {
  Bell,
  Bookmark,
  ChevronRight,
  ClipboardCheck,
  FileCheck2,
  FileSpreadsheet,
  Landmark,
  Mail,
  MessageSquareText,
  Phone,
  ReceiptIndianRupee,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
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
  onOpenSection: (section: 'receivables' | 'gst' | 'brain' | 'queue' | 'documents') => void;
  onQuickAsk?: (prompt: string) => void;
}

const SUGGESTED_CHIPS = ['shrma', 'fraud', 'bank utr', 'gst due', 'overdue'];

export function GlobalSearchModal({
  open,
  onClose,
  onSelectBill,
  onSelectChat,
  onOpenSection,
  onQuickAsk,
}: SearchModalProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<WorkspaceSearchResponse | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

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
    }, 150);
    return () => window.clearTimeout(timer);
  }, [open, query]);

  if (!open) return null;

  const bankAlerts = results?.bankAlerts ?? [];
  const reviewQueue = results?.reviewQueue ?? [];
  const totalHits = results
    ? results.bills.length +
      bankAlerts.length +
      reviewQueue.length +
      results.receivables.length +
      results.filings.length +
      results.brain.length +
      results.chats.length
    : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Universal workspace search"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-xs sm:items-start sm:px-4 sm:pt-14"
      onClick={onClose}
    >
      <div
        className="munim-glass-heavy munim-modal-pop flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[30px] border border-[#111714]/12 shadow-2xl sm:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pixel-launcher drag handle */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <span className="h-1 w-10 rounded-full bg-[#6B6559]/40" />
        </div>

        {/* Search Input Header */}
        <div className="flex items-center gap-3 border-b border-[#111714]/[0.08] px-4 py-3.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0F3321]/10 text-[#0F3321]">
            <Search className="h-4 w-4" />
          </span>
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search bills, typos like “shrma”, fraud, UTR, chats…"
            className="min-w-0 flex-1 bg-transparent text-[15px] font-medium text-[#111714] placeholder:text-[#756F63] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear query"
              className="rounded-full p-1.5 text-[#5D574C] hover:bg-[#111714]/8"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="rounded-full border border-[#111714]/10 px-2.5 py-1 text-[11px] font-semibold text-[#5D574C] hover:bg-[#111714]/8"
          >
            Esc
          </button>
        </div>

        {/* Quick fuzzy chips when idle */}
        {!query.trim() && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[#111714]/[0.06] px-4 py-2.5">
            <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-[#756F63]">
              Try
            </span>
            {SUGGESTED_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setQuery(chip)}
                className="rounded-full border border-[#111714]/10 bg-[#FAF9F6]/70 px-2.5 py-1 text-[11px] font-semibold text-[#111714] transition-colors hover:bg-[#E3DAC6]"
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        {/* Grouped Results */}
        <div className="munim-scroll flex-1 overflow-y-auto px-3 py-3 text-xs">
          {searching && (
            <div className="px-2 py-5 text-center text-[#756F63]">
              Searching with typo &amp; meaning matching…
            </div>
          )}

          {!searching && !results && (
            <div className="space-y-2 px-2 py-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#756F63]">
                Search in Sections
              </div>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {(
                  [
                    { id: 'queue', label: 'Review Queue', icon: ClipboardCheck },
                    { id: 'documents', label: 'Supplier Bills', icon: FileCheck2 },
                    { id: 'receivables', label: 'Receivables & Dues', icon: ReceiptIndianRupee },
                    { id: 'gst', label: 'GST & Returns', icon: FileSpreadsheet },
                    { id: 'brain', label: 'Business Memory', icon: Bookmark },
                  ] as const
                ).map((sec) => {
                  const Icon = sec.icon;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => {
                        onOpenSection(sec.id);
                        onClose();
                      }}
                      className="flex items-center justify-between rounded-2xl px-3 py-2.5 text-left font-medium text-[#111714] transition-colors hover:bg-[#111714]/[0.06]"
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 text-[#15803D]" />
                        <span>{sec.label}</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-[#756F63]" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!searching && results && (
            <div className="space-y-4">
              {results.receivables.length > 0 && (
                <section>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenSection('receivables');
                      onClose();
                    }}
                    className="mb-1.5 flex w-full items-center justify-between px-2 text-[11px] font-bold text-[#111714]"
                  >
                    <span>Receivables &amp; Parties</span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#756F63]" />
                  </button>
                  <div className="space-y-1">
                    {results.receivables.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 rounded-2xl px-2.5 py-2 hover:bg-[#111714]/[0.05]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onOpenSection('receivables');
                            onClose();
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#15803D]/12 text-xs font-bold text-[#15803D]">
                            {r.partyName.slice(0, 1).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-[#111714]">
                              {r.partyName}
                            </div>
                            <div className="truncate text-[10.5px] text-[#6B6559]">
                              #{r.invoiceNumber} · {r.amountFormatted} · {r.status}
                            </div>
                          </div>
                        </button>
                        <div className="flex shrink-0 items-center gap-1">
                          {r.phone && (
                            <a
                              href={`tel:${r.phone}`}
                              onClick={(e) => e.stopPropagation()}
                              aria-label={`Call ${r.partyName}`}
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#111714]/[0.06] text-[#111714] hover:bg-[#15803D]/15"
                            >
                              <Phone className="h-3.5 w-3.5" />
                            </a>
                          )}
                          {onQuickAsk && (
                            <button
                              type="button"
                              onClick={() => {
                                onQuickAsk(`Draft a payment reminder for ${r.partyName}`);
                                onClose();
                              }}
                              aria-label={`Remind ${r.partyName}`}
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#111714]/[0.06] text-[#111714] hover:bg-[#15803D]/15"
                            >
                              <Mail className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {bankAlerts.length > 0 && (
                <section>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenSection('queue');
                      onClose();
                    }}
                    className="mb-1.5 flex w-full items-center justify-between px-2 text-[11px] font-bold text-[#111714]"
                  >
                    <span>Bank Alerts (Gmail)</span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#756F63]" />
                  </button>
                  <div className="space-y-1">
                    {bankAlerts.map((al) => (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() => {
                          onOpenSection('queue');
                          onClose();
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-2xl px-2.5 py-2 text-left hover:bg-[#111714]/[0.05]"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0F3321]/10 text-[#15803D]">
                            <Landmark className="h-4 w-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate font-semibold text-[#111714]">
                              {al.bankName} **{al.last4} {al.side} · {al.counterparty}
                            </span>
                            <span className="block truncate text-[10.5px] text-[#6B6559]">
                              UTR {al.referenceUtr} · {al.status}
                            </span>
                          </span>
                        </span>
                        <span className="font-num shrink-0 font-bold text-[#15803D]">
                          {al.amountFormatted}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {results.bills.length > 0 && (
                <section>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenSection('documents');
                      onClose();
                    }}
                    className="mb-1.5 flex w-full items-center justify-between px-2 text-[11px] font-bold text-[#111714]"
                  >
                    <span>Bills &amp; Artifacts</span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#756F63]" />
                  </button>
                  <div className="space-y-1">
                    {results.bills.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          onSelectBill(b.id);
                          onClose();
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-2xl px-2.5 py-2 text-left hover:bg-[#111714]/[0.05]"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <FileCheck2 className="h-4 w-4 shrink-0 text-[#15803D]" />
                          <span className="min-w-0">
                            <span className="block truncate font-semibold text-[#111714]">
                              {b.supplierName} (#{b.invoiceNumber})
                            </span>
                            <span className="block text-[10.5px] text-[#6B6559]">
                              {b.tier} risk · {b.status}
                            </span>
                          </span>
                        </span>
                        <span className="font-num shrink-0 font-bold text-[#111714]">
                          {b.amountFormatted}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {reviewQueue.length > 0 && (
                <section>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenSection('queue');
                      onClose();
                    }}
                    className="mb-1.5 flex w-full items-center justify-between px-2 text-[11px] font-bold text-[#111714]"
                  >
                    <span>Review Queue</span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#756F63]" />
                  </button>
                  <div className="space-y-1">
                    {reviewQueue.map((rq) => (
                      <button
                        key={rq.id}
                        type="button"
                        onClick={() => {
                          onOpenSection('queue');
                          onClose();
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-2xl px-2.5 py-2 text-left hover:bg-[#111714]/[0.05]"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-[#111714]">
                            {rq.title}
                          </span>
                          <span className="block truncate text-[10.5px] text-[#6B6559]">
                            {rq.subtitle}
                          </span>
                        </span>
                        <span className="font-num shrink-0 font-semibold text-[#15803D]">
                          {rq.amountFormatted}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {results.chats.length > 0 && (
                <section>
                  <div className="mb-1.5 px-2 text-[11px] font-bold text-[#111714]">
                    Advisor Chats
                  </div>
                  <div className="space-y-1">
                    {results.chats.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          onSelectChat(c.id);
                          onClose();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left hover:bg-[#111714]/[0.05]"
                      >
                        <MessageSquareText className="h-4 w-4 shrink-0 text-[#15803D]" />
                        <span className="min-w-0 truncate font-medium text-[#111714]">
                          {c.title}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {results.filings.length > 0 && (
                <section>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenSection('gst');
                      onClose();
                    }}
                    className="mb-1.5 flex w-full items-center justify-between px-2 text-[11px] font-bold text-[#111714]"
                  >
                    <span>GST Filings</span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#756F63]" />
                  </button>
                  <div className="space-y-1">
                    {results.filings.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          onOpenSection('gst');
                          onClose();
                        }}
                        className="flex w-full items-center justify-between rounded-2xl px-2.5 py-2 text-left hover:bg-[#111714]/[0.05]"
                      >
                        <span className="font-medium text-[#111714]">
                          {f.returnType} · {f.periodLabel}
                        </span>
                        <span className="text-[#6B6559]">{f.status}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {results.brain.length > 0 && (
                <section>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenSection('brain');
                      onClose();
                    }}
                    className="mb-1.5 flex w-full items-center justify-between px-2 text-[11px] font-bold text-[#111714]"
                  >
                    <span>Business Memory</span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#756F63]" />
                  </button>
                  <div className="space-y-1">
                    {results.brain.map((fact) => (
                      <button
                        key={fact.id}
                        type="button"
                        onClick={() => {
                          onOpenSection('brain');
                          onClose();
                        }}
                        className="flex w-full items-center gap-2 rounded-2xl px-2.5 py-2 text-left hover:bg-[#111714]/[0.05]"
                      >
                        <Bookmark className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                        <span className="truncate text-[#111714]">{fact.text}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {totalHits === 0 && (
                <div className="px-2 py-6 text-center text-[#756F63]">
                  <p>No direct match for “{query}”.</p>
                  {onQuickAsk && (
                    <button
                      type="button"
                      onClick={() => {
                        onQuickAsk(query);
                        onClose();
                      }}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#0F3321] px-4 py-2 text-xs font-semibold text-white"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Ask Advisor about “{query}”
                    </button>
                  )}
                </div>
              )}

              {onQuickAsk && totalHits > 0 && (
                <div className="border-t border-[#111714]/[0.06] pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onQuickAsk(query);
                      onClose();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left font-semibold text-[#15803D] hover:bg-[#111714]/[0.05]"
                  >
                    <Sparkles className="h-4 w-4 shrink-0" />
                    <span className="truncate">Ask Advisor: “{query}”</span>
                  </button>
                </div>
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
        className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#111714]/10 bg-white/90 text-[#161B17] shadow-[0_2px_8px_rgba(15,51,33,0.04)] transition-colors hover:bg-[#ECE3D3]"
      >
        <Bell className="h-4 w-4" />
        {alerts.length > 0 && (
          <span className="font-mono-tabular absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#C2352B] px-1 text-[9px] font-bold text-white ring-2 ring-[#FBF9F5]">
            {alerts.length > 99 ? '99+' : alerts.length}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="munim-modal-pop fixed inset-x-3 top-16 z-50 rounded-3xl border border-[#111714]/12 bg-[#FBF9F5]/[0.97] p-2.5 shadow-2xl backdrop-blur-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-80">
            <div className="flex items-center justify-between px-2.5 py-1.5">
              <span className="text-xs font-bold text-[#111714]">Alerts ({alerts.length})</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-[11px] font-medium text-[#756F63] hover:text-[#111714]"
              >
                Close
              </button>
            </div>
            {alerts.length === 0 ? (
              <div className="px-2.5 py-5 text-center text-xs text-[#756F63]">
                No active alerts.
              </div>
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
                    className="w-full rounded-2xl p-2.5 text-left transition-colors hover:bg-[#111714]/[0.06]"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#111714]">
                      <span className="truncate">{al.title}</span>
                      <span
                        className={`shrink-0 text-[10px] font-bold ${
                          al.severity === 'HIGH' ? 'text-[#C2352B]' : 'text-[#B45309]'
                        }`}
                      >
                        {al.severity}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-[#5D574C]">{al.detail}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
