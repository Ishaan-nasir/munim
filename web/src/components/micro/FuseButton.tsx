/**
 * Feature: Fixed-Geometry Wrapper for Verbatim ReactBits FuseButton (`components/micro/FuseButton.tsx`)
 * Renders the exact `reactbits.dev/micro/fuse-button` burning-fuse undo control inside a fixed-width
 * slot so neighboring buttons (`Mail`, `WhatsApp`, `Copy`) NEVER shift horizontally during state transitions.
 */
import { Send } from 'lucide-react';
import { useRef } from 'react';
import RBFuseButton, { type FusePhase } from '../reactbits/FuseButton';

interface FuseButtonProps {
  idleLabel?: string;
  fuseDurationMs?: number;
  onStartQueue: () => Promise<string>;
  onUndoQueue: (actionId: string) => Promise<void>;
  onDispatched?: (actionId: string) => void;
  compact?: boolean;
  className?: string;
}

export function FuseButton({
  idleLabel = 'Send Reminder',
  fuseDurationMs = 5000,
  onStartQueue,
  onUndoQueue,
  onDispatched,
  compact = false,
  className = '',
}: FuseButtonProps) {
  const actionIdRef = useRef<string | null>(null);
  const queuePromiseRef = useRef<Promise<string> | null>(null);

  const handlePhase = (phase: FusePhase) => {
    if (phase === 'armed') {
      const p = onStartQueue();
      queuePromiseRef.current = p;
      void p
        .then((id) => {
          actionIdRef.current = id;
        })
        .catch(() => {
          actionIdRef.current = null;
        });
    }
  };

  const handleUndo = () => {
    const id = actionIdRef.current;
    if (id) {
      actionIdRef.current = null;
      void onUndoQueue(id).catch(() => {});
    } else if (queuePromiseRef.current) {
      void queuePromiseRef.current
        .then((resolvedId) => onUndoQueue(resolvedId))
        .catch(() => {});
    }
  };

  const handleCommit = () => {
    if (actionIdRef.current) {
      onDispatched?.(actionIdRef.current);
    } else if (queuePromiseRef.current) {
      void queuePromiseRef.current
        .then((resolvedId) => onDispatched?.(resolvedId))
        .catch(() => {});
    }
  };

  const widthCls = compact ? 'w-[126px]' : 'w-[168px]';

  return (
    <div className={`inline-flex shrink-0 items-center justify-start ${widthCls} ${className}`}>
      <RBFuseButton
        label={idleLabel}
        undoLabel="Undo"
        doneLabel="Dispatched"
        icon={<Send className="h-3.5 w-3.5" />}
        size="sm"
        radius={999}
        fuse="outline"
        fuseThickness={2}
        undoWindow={fuseDurationMs}
        commitOn="fuseEnd"
        settle="stay"
        pauseOnHover={false}
        background="#0F3321"
        color="#F5F7F5"
        fuseColor="#6EE7B7"
        onPhaseChange={handlePhase}
        onUndo={handleUndo}
        onCommit={handleCommit}
        className="w-full"
      />
    </div>
  );
}
