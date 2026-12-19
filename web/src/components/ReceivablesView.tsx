/**
 * Feature: Editorial Customer Receivables, Bank Credit UTR Matches & MSME s.16 View (`components/ReceivablesView.tsx`)
 * Use Cases:
 * - Surfaces verified incoming bank credit alerts matching saved last-4 digits for 1-tap owner confirmation.
 * - Tracks overdue dues, MSMED Act s.16 interest, trapped output GST, and 1-tap payment reminders.
 */
import { CheckCircle2, Mail, MessageSquareText, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import {
  type BankAlertRecord,
  confirmBankAlert,
  dismissBankAlert,
  draftPaymentReminder,
  markReceivablePaid,
  type PaymentReminderDraft,
  type WorkspaceAlertItem,
  type WorkspaceSummary,
} from '../lib/api';
import { HoldConfirmModal } from './micro/HoldConfirmModal';
import { PageTopBar } from './PageTopBar';
import { ReminderApprovalCard } from './ReminderApprovalCard';

interface ReceivablesViewProps {
  summary: WorkspaceSummary | null;
  bankAlerts?: BankAlertRecord[];
  onOpenSidebarMobile: () => void;
  alerts?: WorkspaceAlertItem[];
  onSelectAlert?: (alert: WorkspaceAlertItem) => void;
  onOpenQueue?: () => void;
  reviewQueueCount?: number;
  onAskMunim: (question: string) => void;
  onSummaryUpdated: (summary: WorkspaceSummary) => void;
  onWorkspaceRefresh: () => void;
}

export function ReceivablesView({
  summary,
  bankAlerts = [],
  onOpenSidebarMobile,
  alerts,
  onSelectAlert,
  onOpenQueue,
  reviewQueueCount = 0,
  onAskMunim,
  onSummaryUpdated,
  onWorkspaceRefresh,
}: ReceivablesViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [activeDraft, setActiveDraft] = useState<PaymentReminderDraft | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    kind: 'mark_paid' | 'confirm_alert' | 'dismiss_alert';
    id: string;
    title: string;
    description: string;
  } | null>(null);

  const rec = summary?.receivablesSummary;
  const isNonZeroInr = (val?: string) => Boolean(val && val !== '₹0' && val !== '₹0.00');
  const hasOverdue = (rec?.overdueCount ?? 0) > 0 && isNonZeroInr(rec?.overdueTotalFormatted);
  const hasMsmeInterest = isNonZeroInr(rec?.totalMsmeInterestFormatted);
  const hasTrappedGst = isNonZeroInr(rec?.totalTrappedGstFormatted);

  const pendingCreditMatches = bankAlerts.filter(
    (a) => a.side === 'CREDIT' && a.status === 'MATCHED_PENDING_CONFIRM' && a.matchedReceivableId,
  );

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
      onWorkspaceRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmAlert = async (alertId: string) => {
    setBusyId(alertId);
    try {
      const res = await confirmBankAlert(alertId);
      onSummaryUpdated(res.summary);
      onWorkspaceRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleDismissAlert = async (alertId: string) => {
    setBusyId(alertId);
    try {
      await dismissBankAlert(alertId);
      onWorkspaceRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#F6F5F1]">
      <PageTopBar
        title="Receivables"
        eyebrow="Collections & Bank Credit Matches"
        onOpenSidebarMobile={onOpenSidebarMobile}
        alerts={alerts}
        onSelectAlert={onSelectAlert}
        onOpenQueue={onOpenQueue}
        reviewQueueCount={reviewQueueCount}
        actions={
          <button
            type="button"
            onClick={() => onAskMunim("Who hasn't paid their bills yet and what MSME interest applies?")}
            className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#0F3321] px-3.5 py-2 text-xs font-semibold text-[#F5EFE6] transition-colors hover:bg-[#14532D] sm:inline-flex"
          >
            <MessageSquareText className="h-3.5 w-3.5 text-[#C8F05E]" />
            <span>Follow up</span>
          </button>
        }
      />

      <div className="munim-scroll flex-1 overflow-y-auto px-4 py-5 pb-24 sm:px-6 lg:pb-8">
        <div className="mx-auto max-w-5xl space-y-5">
          {/* Verified Bank Credit Match Banner (Clyve v3 alert-match) */}
          {pendingCreditMatches.map((al) => (
            <div
              key={al.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#BBF7D0] bg-[#ECFDF5] px-4 py-3.5"
            >
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#15803D]" />
                <div className="text-xs">
                  <div className="font-bold text-[#0F3321]">
                    Bank Credit Match · {al.bankName} **{al.last4} ({al.amountFormatted})
                  </div>
                  <div className="mt-0.5 text-[#3D4840]">
                    Verified SPF/DKIM NEFT credit from <strong>{al.counterparty}</strong> (UTR{' '}
                    <span className="font-mono-tabular">{al.referenceUtr}</span>) matches invoice{' '}
                    <span className="font-mono-tabular">#{al.matchedReceivableNumber}</span>. Confirm to mark settled?
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={busyId === al.id}
                  onClick={() =>
                    setConfirmModal({
                      kind: 'confirm_alert',
                      id: al.id,
                      title: 'Confirm Bank Credit Match?',
                      description: `Press and hold to verify ${al.bankName} **${al.last4} credit of ${al.amountFormatted} (UTR ${al.referenceUtr}) and settle #${al.matchedReceivableNumber}.`,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#14532D] px-3.5 py-1.5 text-xs font-semibold text-[#F5EFE6] hover:bg-[#0F3321] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Confirm Paid</span>
                </button>
                <button
                  type="button"
                  disabled={busyId === al.id}
                  onClick={() =>
                    setConfirmModal({
                      kind: 'dismiss_alert',
                      id: al.id,
                      title: 'Dismiss Bank Match?',
                      description: `Press and hold to dismiss the UTR ${al.referenceUtr} match banner without marking the invoice paid.`,
                    })
                  }
                  aria-label="Dismiss match"
                  className="rounded-lg p-1.5 text-[#5D574C] hover:bg-black/5"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}

          {/* Statutory Metrics */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-[#DFD5C2] bg-[#FDFBF7] p-4">
              <div className="text-xs font-medium text-[#5D574C]">Overdue Dues</div>
              <div
                className={`font-display tabular-nums mt-1.5 text-2xl font-semibold ${
                  hasOverdue ? 'text-[#B3261E]' : 'text-[#161B17]'
                }`}
              >
                {rec?.overdueTotalFormatted ?? '₹0'}
              </div>
              <div className="mt-1 text-[11px] text-[#6B6559]">{rec?.overdueCount ?? 0} overdue parties</div>
            </div>
            <div className="rounded-2xl border border-[#DFD5C2] bg-[#FDFBF7] p-4">
              <div className="text-xs font-medium text-[#5D574C]">MSME s.16 Interest</div>
              <div
                className={`font-display tabular-nums mt-1.5 text-2xl font-semibold ${
                  hasMsmeInterest ? 'text-[#14532D]' : 'text-[#161B17]'
                }`}
              >
                {rec?.totalMsmeInterestFormatted ?? '₹0'}
              </div>
              <div className="mt-1 text-[11px] text-[#6B6559]">3x RBI Bank Rate</div>
            </div>
            <div className="rounded-2xl border border-[#DFD5C2] bg-[#FDFBF7] p-4">
              <div className="text-xs font-medium text-[#5D574C]">Trapped Output GST</div>
              <div
                className={`font-display tabular-nums mt-1.5 text-2xl font-semibold ${
                  hasTrappedGst ? 'text-[#B45309]' : 'text-[#161B17]'
                }`}
              >
                {rec?.totalTrappedGstFormatted ?? '₹0'}
              </div>
              <div className="mt-1 text-[11px] text-[#6B6559]">GST locked on unpaid sales</div>
            </div>
            <div className="rounded-2xl border border-[#DFD5C2] bg-[#FDFBF7] p-4">
              <div className="text-xs font-medium text-[#5D574C]">Collected</div>
              <div className="font-display tabular-nums mt-1.5 text-2xl font-semibold text-[#15803D]">
                {rec?.collectedTotalFormatted ?? '₹0'}
              </div>
              <div className="mt-1 text-[11px] text-[#6B6559]">{rec?.paidCount ?? 0} settled invoices</div>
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
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DFD5C2] bg-[#FDFBF7] p-4 transition-colors hover:border-[#C9BFA9]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#161B17]">{item.partyName}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        item.status === 'OVERDUE'
                          ? 'bg-[#FEF2F2] text-[#B3261E]'
                          : item.status === 'UNPAID'
                            ? 'bg-[#FFFBEB] text-[#B45309]'
                            : 'bg-[#ECFDF5] text-[#15803D]'
                      }`}
                    >
                      {item.status === 'OVERDUE'
                        ? `${item.daysOverdue}d overdue`
                        : item.status}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#5D574C]">
                    <span className="font-mono-tabular">#{item.invoiceNumber}</span>
                    <span>· Due {item.dueDate}</span>
                    <span className="truncate">· {item.email}</span>
                  </div>
                  {item.status !== 'PAID' && (
                    <div className="tabular-nums mt-1.5 text-[11px] text-[#14532D]">
                      MSME Interest: {item.statutory.statutoryInterestFormatted} · Trapped GST:{' '}
                      {item.statutory.trappedGstFormatted}
                      {item.lastRemindedAt ? ` · Reminded ${item.lastRemindedAt.slice(0, 10)}` : ''}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="tabular-nums mr-1 text-base font-bold text-[#161B17]">
                    {item.amountFormatted}
                  </div>
                  {item.status !== 'PAID' ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleDraft(item.id, item.status === 'OVERDUE' ? 'firm' : 'friendly')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F3321] px-3 py-1.5 text-xs font-semibold text-[#F5EFE6] hover:bg-[#14532D] disabled:opacity-50"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        <span>Draft reminder</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() =>
                          setConfirmModal({
                            kind: 'mark_paid',
                            id: item.id,
                            title: 'Settle Receivable Manually?',
                            description: `Press and hold to mark ${item.partyName} #${item.invoiceNumber} (${item.amountFormatted}) as PAID.`,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD5C2] bg-white px-3 py-1.5 text-xs font-semibold text-[#15803D] hover:bg-[#ECFDF5] disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Mark paid</span>
                      </button>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Settled
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <HoldConfirmModal
        open={Boolean(confirmModal)}
        variant={confirmModal?.kind === 'dismiss_alert' ? 'red' : 'green'}
        title={confirmModal?.title ?? ''}
        description={confirmModal?.description ?? ''}
        holdLabel={
          confirmModal?.kind === 'dismiss_alert'
            ? 'Hold to Dismiss'
            : confirmModal?.kind === 'confirm_alert'
              ? 'Hold to Confirm Paid'
              : 'Hold to Settle Due'
        }
        onClose={() => setConfirmModal(null)}
        onConfirm={async () => {
          if (!confirmModal) return;
          const target = confirmModal;
          setConfirmModal(null);
          if (target.kind === 'mark_paid') await handleMarkPaid(target.id);
          else if (target.kind === 'confirm_alert') await handleConfirmAlert(target.id);
          else await handleDismissAlert(target.id);
        }}
      />
    </div>
  );
}
