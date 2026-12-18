/**
 * Feature: Customer Receivables, MSMED Act s.16 Interest & 1-Tap Reminder View (`components/ReceivablesView.tsx`)
 * Use Cases:
 * - Tracks overdue & unpaid customer bills, trapped output GST on unpaid invoices, and compound
 *   MSMED Act s.16 late-payment interest (3x RBI Bank Rate) computed in exact `BigInt` paise.
 * - Lets owner compose/send Friendly/Firm/Final reminders or record Mark Paid in Firestore.
 */
import { CheckCircle2, Mail, Menu, Sparkles } from 'lucide-react';
import { useState } from 'react';
import {
  draftPaymentReminder,
  markReceivablePaid,
  type PaymentReminderDraft,
  type WorkspaceSummary,
} from '../lib/api';
import { ReminderApprovalCard } from './ReminderApprovalCard';

interface ReceivablesViewProps {
  summary: WorkspaceSummary | null;
  onOpenSidebarMobile: () => void;
  onAskMunim: (question: string) => void;
  onSummaryUpdated: (summary: WorkspaceSummary) => void;
  onWorkspaceRefresh: () => void;
}

export function ReceivablesView({
  summary,
  onOpenSidebarMobile,
  onAskMunim,
  onSummaryUpdated,
  onWorkspaceRefresh,
}: ReceivablesViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [activeDraft, setActiveDraft] = useState<PaymentReminderDraft | null>(null);

  const rec = summary?.receivablesSummary;

  const handleDraft = async (id: string, tone: 'friendly' | 'firm' | 'final' = 'firm') => {
    setBusyId(id);
    try {
      const res = await draftPaymentReminder(id, tone);
      setActiveDraft(res.draft);
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkPaid = async (id: string) => {
    setBusyId(id);
    try {
      const res = await markReceivablePaid(id);
      onSummaryUpdated(res.summary);
      if (activeDraft?.receivableId === id) {
        setActiveDraft(null);
      }
    } finally {
      setBusyId(null);
    }
  };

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
              Collections &amp; MSME Act s.16
            </div>
            <h1 className="text-base font-bold text-[#161B17]">Customer Receivables &amp; Follow-Up</h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onAskMunim("Who hasn't paid their bills yet and what MSME interest applies?")}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-[#F5EFE6]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Voice Follow-up
        </button>
      </header>

      <div className="munim-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-5xl space-y-5">
          {/* Statutory Metrics */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-[#F5C6C3] bg-[#FEF2F2] p-3.5">
              <div className="text-[10px] font-bold uppercase text-[#C2352B]">Overdue Dues</div>
              <div className="font-mono-tabular mt-1 text-xl font-bold text-[#C2352B]">
                {rec?.overdueTotalFormatted ?? '₹0'}
              </div>
              <div className="text-[11px] text-[#5D574C]">{rec?.overdueCount ?? 0} overdue parties</div>
            </div>
            <div className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-3.5">
              <div className="text-[10px] font-bold uppercase text-[#14532D]">MSMED s.16 Interest</div>
              <div className="font-mono-tabular mt-1 text-xl font-bold text-[#14532D]">
                {rec?.totalMsmeInterestFormatted ?? '₹0'}
              </div>
              <div className="text-[11px] text-[#6B6559]">3x RBI Bank Rate</div>
            </div>
            <div className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-3.5">
              <div className="text-[10px] font-bold uppercase text-[#B45309]">Trapped Output GST</div>
              <div className="font-mono-tabular mt-1 text-xl font-bold text-[#B45309]">
                {rec?.totalTrappedGstFormatted ?? '₹0'}
              </div>
              <div className="text-[11px] text-[#6B6559]">GST locked on unpaid sales</div>
            </div>
            <div className="rounded-2xl border border-[#BBF7D0] bg-[#ECFDF5] p-3.5">
              <div className="text-[10px] font-bold uppercase text-[#15803D]">Collected</div>
              <div className="font-mono-tabular mt-1 text-xl font-bold text-[#15803D]">
                {rec?.collectedTotalFormatted ?? '₹0'}
              </div>
              <div className="text-[11px] text-[#5D574C]">{rec?.paidCount ?? 0} settled invoices</div>
            </div>
          </div>

          {activeDraft && (
            <ReminderApprovalCard initialDraft={activeDraft} onLogged={onWorkspaceRefresh} />
          )}

          {/* Customer Invoice Cards */}
          <div className="space-y-2.5">
            {(rec?.items ?? []).map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#161B17]">{item.partyName}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        item.status === 'OVERDUE'
                          ? 'bg-[#FEF2F2] text-[#C2352B]'
                          : item.status === 'UNPAID'
                            ? 'bg-[#FFFBEB] text-[#B45309]'
                            : 'bg-[#ECFDF5] text-[#15803D]'
                      }`}
                    >
                      {item.status === 'OVERDUE'
                        ? `${item.daysOverdue} DAYS OVERDUE`
                        : item.status}
                    </span>
                  </div>
                  <div className="font-mono-tabular mt-1 text-xs text-[#5D574C]">
                    #{item.invoiceNumber} · Due {item.dueDate} · {item.email}
                  </div>
                  {item.status !== 'PAID' && (
                    <div className="mt-1 text-[11px] text-[#14532D]">
                      MSME Interest: {item.statutory.statutoryInterestFormatted} · GST Trapped:{' '}
                      {item.statutory.trappedGstFormatted}
                      {item.lastRemindedAt ? ` · Reminded ${item.lastRemindedAt.slice(0, 10)}` : ''}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="font-mono-tabular mr-2 text-base font-bold text-[#161B17]">
                    {item.amountFormatted}
                  </div>
                  {item.status !== 'PAID' ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleDraft(item.id, item.status === 'OVERDUE' ? 'firm' : 'friendly')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-[#F5EFE6] hover:bg-[#1B5E3A] disabled:opacity-50"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Draft reminder
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleMarkPaid(item.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD5C2] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#15803D] hover:bg-[#ECFDF5] disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark paid
                      </button>
                    </>
                  ) : (
                    <span className="text-xs font-semibold text-[#15803D]">Settled</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
