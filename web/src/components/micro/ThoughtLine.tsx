/**
 * Feature: Wrapper for Verbatim ReactBits ThoughtLine + LatticeLoader (`components/micro/ThoughtLine.tsx`)
 * Swaps the default star glyph inside `reactbits.dev/micro/thought-line` for the verbatim
 * `reactbits.dev/micro/lattice-loader` boxy 3x3 wave grid.
 */
import RBLatticeLoader from '../reactbits/LatticeLoader';
import RBThoughtLine from '../reactbits/ThoughtLine';

export interface ThoughtStep {
  label: string;
  detail?: string;
}

interface ThoughtLineProps {
  steps: ThoughtStep[];
  running: boolean;
  durationMs?: number;
  defaultOpen?: boolean;
}

export function ThoughtLine({
  steps,
  running,
  durationMs,
}: ThoughtLineProps) {
  if (steps.length === 0 && !running) return null;

  const latestLabel = steps[steps.length - 1]?.label ?? 'Checking workspace ledger';
  const stepLines = steps.map((st) => (st.detail ? `${st.label} — ${st.detail}` : st.label));
  const elapsedSec = !running && durationMs != null ? Number((durationMs / 1000).toFixed(1)) : undefined;

  return (
    <div className="mb-2.5 text-xs">
      <RBThoughtLine
        label={running ? `${latestLabel}…` : 'Thought for'}
        doneLabel="Thought for"
        working={running}
        elapsed={elapsedSec}
        steps={stepLines}
        collapsible
        collapseOnSettle
        fontSize={12.5}
        showTimer
        glyph={
          <RBLatticeLoader
            label=""
            doneLabel=""
            errorLabel=""
            showTimer={false}
            status={running ? 'working' : 'done'}
            cellSize={3.5}
            gap={1.5}
            shape="square"
            color={running ? '#15803D' : '#6B6559'}
            doneColor="#15803D"
            glow={running}
            glowColor="rgba(21,128,61,0.55)"
          />
        }
        className="text-[#4C5A50]"
      />
    </div>
  );
}
