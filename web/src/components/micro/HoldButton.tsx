/**
 * Feature: Tactile Press-and-Hold Confirmation Button (`components/micro/HoldButton.tsx`)
 * Inspired by `reactbits.dev/micro/hold-button` with rising liquid fill progress & haptic tick.
 */
import { Check } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

interface HoldButtonProps {
  label: string;
  holdingLabel?: string;
  completedLabel?: string;
  variant?: 'green' | 'red';
  durationMs?: number;
  icon?: ReactNode;
  disabled?: boolean;
  onComplete: () => Promise<void> | void;
  className?: string;
}

export function HoldButton({
  label,
  holdingLabel = 'Keep holding…',
  completedLabel = 'Done',
  variant = 'green',
  durationMs = 1200,
  icon,
  disabled = false,
  onComplete,
  className = '',
}: HoldButtonProps) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const [done, setDone] = useState(false);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  const stop = () => {
    setHolding(false);
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (!done) setProgress(0);
  };

  useEffect(() => stop, []);

  const begin = () => {
    if (disabled || done) return;
    setHolding(true);
    startRef.current = performance.now();

    const tick = (now: number) => {
      const pct = Math.min(1, (now - startRef.current) / durationMs);
      setProgress(pct);
      if (pct >= 1) {
        rafRef.current = null;
        setHolding(false);
        setDone(true);
        try {
          navigator.vibrate?.(25);
        } catch {
          // Ignore unsupported vibrate API
        }
        void onComplete();
        return;
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
  };

  const baseBg =
    variant === 'red'
      ? 'bg-[#B91C1C]/90 text-white border-[#F87171]/35'
      : 'bg-[#0F3321] text-white border-[#6EE7B7]/30';
  const fillBg =
    variant === 'red'
      ? 'bg-gradient-to-r from-[#DC2626] to-[#F87171]'
      : 'bg-gradient-to-r from-[#16A34A] to-[#6EE7B7]';

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={begin}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) begin();
      }}
      onKeyUp={stop}
      className={`relative flex w-full select-none items-center justify-center gap-2 overflow-hidden rounded-full border py-3.5 text-sm font-semibold shadow-lg transition-transform disabled:opacity-50 ${
        holding ? 'scale-[0.98]' : ''
      } ${baseBg} ${className}`}
      style={{ touchAction: 'none' }}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 left-0 ${fillBg}`}
        style={{
          width: `${progress * 100}%`,
          opacity: done ? 1 : 0.48,
        }}
      />
      <span className="relative z-10 inline-flex items-center gap-2">
        {done ? <Check className="h-4 w-4" strokeWidth={2.6} /> : icon}
        <span>{done ? completedLabel : holding ? holdingLabel : label}</span>
      </span>
    </button>
  );
}
