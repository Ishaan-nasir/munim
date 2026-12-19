/**
 * Feature: 5-Second Burning-Fuse Send / Undo Button (`components/micro/FuseButton.tsx`)
 * Inspired by `reactbits.dev/micro/fuse-button`, synchronized to the backend delayed-dispatch queue.
 */
import { Check, RotateCcw, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface FuseButtonProps {
  idleLabel?: string;
  fuseDurationMs?: number;
  onStartQueue: () => Promise<string>; // Returns backend `actionId`
  onUndoQueue: (actionId: string) => Promise<void>;
  onDispatched?: (actionId: string) => void;
  compact?: boolean;
  className?: string;
}

export function FuseButton({
  idleLabel = 'Send',
  fuseDurationMs = 5000,
  onStartQueue,
  onUndoQueue,
  onDispatched,
  compact = false,
  className = '',
}: FuseButtonProps) {
  const [phase, setPhase] = useState<'idle' | 'queuing' | 'fuse' | 'undoing' | 'sent' | 'undone'>('idle');
  const [progress, setProgress] = useState(1);
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(fuseDurationMs / 1000));
  const actionIdRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  const handleStart = async () => {
    if (phase !== 'idle' && phase !== 'undone') return;
    setPhase('queuing');
    try {
      const actionId = await onStartQueue();
      actionIdRef.current = actionId;
      startRef.current = Date.now();
      setProgress(1);
      setSecondsLeft(Math.ceil(fuseDurationMs / 1000));
      setPhase('fuse');

      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      timerRef.current = window.setInterval(() => {
        const elapsed = Date.now() - startRef.current;
        const left = Math.max(0, fuseDurationMs - elapsed);
        setProgress(left / fuseDurationMs);
        setSecondsLeft(Math.max(1, Math.ceil(left / 1000)));
        if (left <= 0) {
          if (timerRef.current !== null) window.clearInterval(timerRef.current);
          timerRef.current = null;
          setPhase('sent');
          onDispatched?.(actionId);
        }
      }, 60);
    } catch {
      setPhase('idle');
    }
  };

  const handleUndo = async () => {
    if (phase !== 'fuse' || !actionIdRef.current) return;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setPhase('undoing');
    try {
      await onUndoQueue(actionIdRef.current);
      actionIdRef.current = null;
      setPhase('undone');
      window.setTimeout(() => setPhase('idle'), 1400);
    } catch {
      setPhase('sent');
    }
  };

  const pad = compact ? 'px-3 py-1.5 text-[11px]' : 'px-4 py-2 text-xs';

  if (phase === 'fuse' || phase === 'undoing') {
    return (
      <button
        type="button"
        onClick={() => void handleUndo()}
        disabled={phase === 'undoing'}
        className={`munim-press relative inline-flex items-center justify-center gap-1.5 overflow-hidden rounded-full border border-[#D6B97B]/40 bg-[#14201A] font-semibold text-white ${pad} ${className}`}
      >
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#16A34A] to-[#C8F05E] transition-[width] duration-75"
          style={{ width: `${Math.max(0, progress * 100)}%`, opacity: 0.35 }}
        />
        <span className="relative z-10 inline-flex items-center gap-1.5">
          <RotateCcw className="h-3.5 w-3.5" />
          <span>{phase === 'undoing' ? 'Cancelling…' : `Undo · ${secondsLeft}s`}</span>
        </span>
      </button>
    );
  }

  if (phase === 'sent') {
    return (
      <span
        className={`inline-flex items-center justify-center gap-1.5 rounded-full bg-[#15803D] font-semibold text-white ${pad} ${className}`}
      >
        <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
        Dispatched
      </span>
    );
  }

  if (phase === 'undone') {
    return (
      <span
        className={`inline-flex items-center justify-center gap-1.5 rounded-full bg-[#3A433E] font-semibold text-white ${pad} ${className}`}
      >
        Cancelled
      </span>
    );
  }

  return (
    <button
      type="button"
      disabled={phase === 'queuing'}
      onClick={() => void handleStart()}
      className={`munim-press inline-flex items-center justify-center gap-1.5 rounded-full bg-[#0F3321] font-semibold text-white hover:bg-[#14532D] disabled:opacity-60 ${pad} ${className}`}
    >
      <Send className="h-3.5 w-3.5" />
      <span>{phase === 'queuing' ? 'Queuing…' : idleLabel}</span>
    </button>
  );
}
