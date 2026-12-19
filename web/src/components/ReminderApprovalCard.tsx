/**
 * Feature: Human-in-the-Loop Payment Reminder Approval Card w/ 5s Backend Fuse Send (`components/ReminderApprovalCard.tsx`)
 * Use Cases:
 * - Displays editable email/WhatsApp payment follow-up draft composed by backend code + Gemini 4
 *   in 3 tones (`friendly`, `firm`, `final` MSMED s.16).
 * - Uses `FuseButton` wired to the real backend 5-second delayed dispatch queue so the user can
 *   undo before the email reminder is actually finalized & logged in Cloud Firestore.
 */
import { Check, Copy, Mail, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import {
  draftPaymentReminder,
  logReminderSent,
  type PaymentReminderDraft,
  queueDelayedAction,
  undoDelayedAction,
} from '../lib/api';
import { FuseButton } from './micro/FuseButton';

interface ReminderApprovalCardProps {
  initialDraft: PaymentReminderDraft;
  onLogged?: () => void;
  compact?: boolean;
}

export function ReminderApprovalCard({
  initialDraft,
  onLogged,
  compact = false,
}: ReminderApprovalCardProps) {
  const [draft, setDraft] = useState<PaymentReminderDraft>(initialDraft);
  const [subject, setSubject] = useState(initialDraft.subject);
  const [body, setBody] = useState(initialDraft.emailBody);
  const [switchingTone, setSwitchingTone] = useState(false);
  const [sentInfo, setSentInfo] = useState<string | null>(
    initialDraft.lastRemindedAt ? `Last sent ${initialDraft.lastRemindedAt.slice(0, 10)}` : null,
  );
  const [copied, setCopied] = useState(false);

  const handleToneChange = async (tone: 'friendly' | 'firm' | 'final') => {
    if (tone === draft.tone || switchingTone) return;
    setSwitchingTone(true);
    try {
      const res = await draftPaymentReminder(draft.receivableId, tone);
      setDraft(res.draft);
      setSubject(res.draft.subject);
      setBody(res.draft.emailBody);
    } catch {
      // Retain existing text cleanly
    } finally {
      setSwitchingTone(false);
    }
  };

  const mailHref = `mailto:${encodeURIComponent(draft.toEmail)}?subject=${encodeURIComponent(
    subject,
  )}&body=${encodeURIComponent(body)}`;

  const recordAndSet = async (channel: 'email' | 'whatsapp' | 'copy', label: string) => {
    try {
      await logReminderSent(draft.receivableId, channel, subject);
      setSentInfo(`Logged ${label}`);
      onLogged?.();
    } catch {
      setSentInfo(`${label} opened`);
    }
  };

  if (compact) {
    return (
      <div className="munim-glass-heavy flex w-full max-w-md items-center justify-between gap-3 rounded-2xl border border-white/15 px-3.5 py-2.5 text-white shadow-xl">
        <div className="min-w-0">
          <div className="truncate text-[11px] font-semibold text-white/95">
            {draft.partyName} · {draft.amountFormatted}
          </div>
          <div className="truncate text-[10px] text-white/65">
            #{draft.invoiceNumber} · {draft.toEmail}
          </div>
        </div>
        <FuseButton
          compact
          idleLabel="Send"
          onStartQueue={async () => {
            const res = await queueDelayedAction({
              kind: 'send_reminder',
              targetId: draft.receivableId,
              delayMs: 5000,
              payload: { channel: 'email', subject, toEmail: draft.toEmail, body },
            });
            return res.actionId;
          }}
          onUndoQueue={async (actionId) => {
            await undoDelayedAction(actionId);
          }}
          onDispatched={() => {
            onLogged?.();
          }}
        />
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-2xl border border-[#111714]/[0.09] bg-[#FBF8F2]/90 p-3.5 text-sm shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#15803D]">
            Action Preview · 5s Undo Buffer
          </div>
          <div className="mt-0.5 truncate font-semibold text-[#161B17]">
            {draft.partyName} · {draft.invoiceNumber}
          </div>
          <div className="font-mono-tabular truncate text-[11px] text-[#5D574C]">
            Due {draft.amountFormatted} ({draft.daysOverdue}d overdue) · To {draft.toEmail}
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-[#DED5C3] bg-[#F2ECE0] p-0.5 text-[11px]">
          {(['friendly', 'firm', 'final'] as const).map((t) => (
            <button
              key={t}
              type="button"
              disabled={switchingTone}
              onClick={() => void handleToneChange(t)}
              className={`rounded-lg px-2.5 py-1 font-medium capitalize transition-colors ${
                draft.tone === t
                  ? 'bg-[#14532D] text-[#F5EFE6]'
                  : 'text-[#5D574C] hover:text-[#161B17]'
              }`}
            >
              {t === 'final' ? 'Final MSME' : t}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 space-y-2">
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          aria-label="Reminder email subject"
          className="w-full rounded-xl border border-[#E2D9C7] bg-white px-3 py-1.5 text-xs font-medium text-[#161B17] focus:border-[#14532D] focus:outline-none"
        />
        <textarea
          rows={4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-label="Reminder message body"
          className="w-full rounded-xl border border-[#E2D9C7] bg-white px-3 py-2 text-xs leading-relaxed text-[#252B26] focus:border-[#14532D] focus:outline-none"
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <FuseButton
            idleLabel="Send Reminder"
            onStartQueue={async () => {
              const res = await queueDelayedAction({
                kind: 'send_reminder',
                targetId: draft.receivableId,
                delayMs: 5000,
                payload: { channel: 'email', subject, toEmail: draft.toEmail, body },
              });
              setSentInfo('Queued — 5s to undo');
              return res.actionId;
            }}
            onUndoQueue={async (actionId) => {
              await undoDelayedAction(actionId);
              setSentInfo('Cancelled before send');
            }}
            onDispatched={() => {
              setSentInfo('Dispatched & logged');
              onLogged?.();
            }}
          />
          <a
            href={mailHref}
            onClick={() => void recordAndSet('email', 'Mail App')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#DFD5C2] bg-[#F4EFE4] px-3 py-1.5 text-xs font-medium text-[#313832] hover:bg-[#E9E1D0]"
          >
            <Mail className="h-3.5 w-3.5" />
            Mail
          </a>
          <a
            href={draft.whatsappUrl}
            target="_blank"
            rel="noreferrer"
            onClick={() => void recordAndSet('whatsapp', 'WhatsApp')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#14532D]/25 bg-[#E6F2EA] px-3 py-1.5 text-xs font-semibold text-[#14532D] hover:bg-[#D5EAD9]"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            WhatsApp
          </a>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(`${subject}\n\n${body}`);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
              void recordAndSet('copy', 'Copy');
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#DFD5C2] bg-[#F4EFE4] px-3 py-1.5 text-xs font-medium text-[#313832] hover:bg-[#E9E1D0]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#15803D]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        {sentInfo && (
          <span className="font-mono-tabular text-[11px] font-medium text-[#15803D]">
            {sentInfo}
          </span>
        )}
      </div>
    </div>
  );
}
