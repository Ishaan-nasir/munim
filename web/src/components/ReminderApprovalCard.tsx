/**
 * Feature: Fixed-Geometry Email & Payment Reminder Card (`components/ReminderApprovalCard.tsx`)
 * Use Cases:
 * - Renders cleanly as a floating docked sheet directly above the typing bar (`docked={true}`),
 *   supporting BOTH invoice payment reminders (3 tones) AND custom business emails (e.g. advance requests).
 * - Uses verbatim ReactBits `FuseButton` locked inside a fixed-width slot so transitioning
 *   `Send Reminder` -> `Undo` -> `Dispatched` NEVER shifts `Mail`, `WhatsApp`, or `Copy`!
 */
import { Check, Copy, Mail, MessageCircle, X } from 'lucide-react';
import { useEffect, useState } from 'react';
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
  onClose?: () => void;
  docked?: boolean;
  compact?: boolean;
}

export function ReminderApprovalCard({
  initialDraft,
  onLogged,
  onClose,
  docked = false,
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

  useEffect(() => {
    setDraft(initialDraft);
    setSubject(initialDraft.subject);
    setBody(initialDraft.emailBody);
    setSentInfo(
      initialDraft.lastRemindedAt ? `Last sent ${initialDraft.lastRemindedAt.slice(0, 10)}` : null,
    );
  }, [initialDraft]);

  const isLinkedReceivable = Boolean(draft.receivableId && draft.receivableId !== 'custom');

  const handleToneChange = async (tone: 'friendly' | 'firm' | 'final') => {
    if (!isLinkedReceivable || tone === draft.tone || switchingTone) return;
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
    if (!isLinkedReceivable) {
      setSentInfo(`${label} ready`);
      return;
    }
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
              targetId: draft.receivableId || 'custom',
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
    <div
      className={
        docked
          ? 'munim-glass-heavy munim-modal-pop rounded-[26px] border border-[#111714]/12 p-3.5 text-sm shadow-2xl'
          : 'mt-3 rounded-2xl border border-[#111714]/[0.09] bg-[#FBF8F2]/90 p-3.5 text-sm shadow-xs'
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#15803D]">
            Email Preview · 5s Undo Fuse
          </div>
          <div className="mt-0.5 truncate text-[13px] font-bold text-[#161B17]">
            {draft.partyName}
            {draft.invoiceNumber && draft.invoiceNumber !== 'GENERAL'
              ? ` · ${draft.invoiceNumber}`
              : ''}
          </div>
          <div className="font-mono-tabular truncate text-[11px] text-[#5D574C]">
            {draft.amountFormatted && draft.amountFormatted !== '—'
              ? `Due ${draft.amountFormatted} · `
              : ''}
            {draft.daysOverdue > 0 ? `${draft.daysOverdue}d overdue · ` : ''}
            To {draft.toEmail}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isLinkedReceivable && (
            <div className="inline-flex rounded-xl border border-[#DED5C3] bg-[#F2ECE0] p-0.5 text-[10.5px]">
              {(['friendly', 'firm', 'final'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  disabled={switchingTone}
                  onClick={() => void handleToneChange(t)}
                  className={`rounded-lg px-2 py-1 font-medium capitalize transition-colors ${
                    draft.tone === t
                      ? 'bg-[#14532D] text-[#F5EFE6]'
                      : 'text-[#5D574C] hover:text-[#161B17]'
                  }`}
                >
                  {t === 'final' ? 'Final' : t}
                </button>
              ))}
            </div>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Minimize email preview"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#111714]/10 text-[#6B6559] hover:text-[#111714]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="mt-2.5 space-y-1.5">
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          aria-label="Email subject"
          className="w-full rounded-xl border border-[#E2D9C7] bg-white px-3 py-1.5 text-xs font-medium text-[#161B17] focus:border-[#14532D] focus:outline-none"
        />
        <textarea
          rows={docked ? 3 : 4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-label="Email message body"
          className="w-full rounded-xl border border-[#E2D9C7] bg-white px-3 py-2 text-xs leading-relaxed text-[#252B26] focus:border-[#14532D] focus:outline-none"
        />
      </div>

      {/* Fixed-Geometry Action Row: NEVER shifts when FuseButton transitions Send -> Undo -> Dispatched */}
      <div className="mt-2.5 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <FuseButton
            idleLabel="Send Reminder"
            onStartQueue={async () => {
              const res = await queueDelayedAction({
                kind: 'send_reminder',
                targetId: draft.receivableId || 'custom',
                delayMs: 5000,
                payload: { channel: 'email', subject, toEmail: draft.toEmail, body },
              });
              setSentInfo('Queued · 5s fuse to undo');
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
            className="inline-flex h-9 w-[76px] shrink-0 items-center justify-center gap-1 rounded-full border border-[#DFD5C2] bg-[#F4EFE4] text-xs font-medium text-[#313832] hover:bg-[#E9E1D0]"
          >
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span>Mail</span>
          </a>
          <a
            href={draft.whatsappUrl}
            target="_blank"
            rel="noreferrer"
            onClick={() => void recordAndSet('whatsapp', 'WhatsApp')}
            className="inline-flex h-9 w-[106px] shrink-0 items-center justify-center gap-1 rounded-full border border-[#14532D]/25 bg-[#E6F2EA] text-xs font-semibold text-[#14532D] hover:bg-[#D5EAD9]"
          >
            <MessageCircle className="h-3.5 w-3.5 shrink-0" />
            <span>WhatsApp</span>
          </a>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(`${subject}\n\n${body}`);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
              void recordAndSet('copy', 'Copy');
            }}
            className="inline-flex h-9 w-[76px] shrink-0 items-center justify-center gap-1 rounded-full border border-[#DFD5C2] bg-[#F4EFE4] text-xs font-medium text-[#313832] hover:bg-[#E9E1D0]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
            ) : (
              <Copy className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{copied ? 'Done' : 'Copy'}</span>
          </button>
        </div>

        {sentInfo && (
          <div className="h-4 truncate font-mono-tabular text-[10.5px] font-medium text-[#15803D]">
            {sentInfo}
          </div>
        )}
      </div>
    </div>
  );
}
