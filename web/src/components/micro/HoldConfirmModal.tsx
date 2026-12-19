/**
 * Feature: Centered Frosted Confirmation Popup wrapping Verbatim ReactBits HoldButton
 * (`components/micro/HoldConfirmModal.tsx`)
 * Renders the exact `reactbits.dev/micro/hold-button` liquid water-bottle fill (`fillDirection="up"`, `wave={true}`).
 */
import { ShieldCheck, Trash2 } from 'lucide-react';
import RBHoldButton from '../reactbits/HoldButton';

interface HoldConfirmModalProps {
  open: boolean;
  variant: 'green' | 'red';
  title: string;
  description: string;
  holdLabel: string;
  cancelLabel?: string;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}

export function HoldConfirmModal({
  open,
  variant,
  title,
  description,
  holdLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onClose,
}: HoldConfirmModalProps) {
  if (!open) return null;

  const isRed = variant === 'red';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 px-5 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="munim-glass-heavy munim-modal-pop w-full max-w-sm rounded-[32px] p-6 text-center shadow-2xl"
      >
        <div
          className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full border-4 shadow-md ${
            isRed
              ? 'border-[#FEE2E2] bg-[#B91C1C] text-white'
              : 'border-[#DCFCE7] bg-[#0F3321] text-[#6EE7B7]'
          }`}
        >
          {isRed ? <Trash2 className="h-7 w-7" /> : <ShieldCheck className="h-7 w-7" />}
        </div>

        <h3 className="font-display mt-4 text-lg font-bold text-[#111714]">{title}</h3>
        <p className="mt-1.5 text-xs leading-relaxed text-[#6B6559]">{description}</p>

        <div className="mt-6 flex flex-col gap-2.5">
          <div className="w-full">
            <RBHoldButton
              size="lg"
              radius={14}
              fillDirection="right"
              wave
              waveAmplitude={6}
              glow
              holdTime={1200}
              releaseTime={260}
              resetAfter={0}
              backgroundColor={isRed ? '#27272a' : '#122119'}
              fillColor={isRed ? '#dc3745' : '#16a34a'}
              textColor="#ffffff"
              fillTextColor="#ffffff"
              icon={isRed ? <Trash2 className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
              doneLabel="Confirmed"
              className="w-full justify-center"
              onHold={() => {
                void Promise.resolve(onConfirm()).finally(() => {
                  window.setTimeout(onClose, 280);
                });
              }}
            >
              {holdLabel}
            </RBHoldButton>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="munim-press w-full rounded-[14px] border border-[#111714]/10 bg-[#F2F1EC] py-3 text-sm font-semibold text-[#111714] hover:bg-[#E7E4DC]"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
