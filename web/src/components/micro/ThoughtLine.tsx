/**
 * Feature: Agentic Reasoning Trace Dropdown (`components/micro/ThoughtLine.tsx`)
 * Inspired by `reactbits.dev/micro/thought-line`, using `LatticeLoader` instead of a star icon.
 */
import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { LatticeLoader } from './LatticeLoader';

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
  defaultOpen = false,
}: ThoughtLineProps) {
  const [open, setOpen] = useState(running || defaultOpen);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!running) return;
    const start = Date.now();
    setElapsed(0);
    setOpen(true);
    const id = window.setInterval(() => {
      setElapsed(Date.now() - start);
    }, 100);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (!running && !defaultOpen) {
      setOpen(false);
    }
  }, [running, defaultOpen]);

  if (steps.length === 0 && !running) return null;

  const latestLabel = steps[steps.length - 1]?.label ?? 'Checking workspace ledger';
  const secs = running
    ? (elapsed / 1000).toFixed(1)
    : ((durationMs ?? 1200) / 1000).toFixed(1);

  return (
    <div className="mb-2.5 text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#111714]/[0.07] bg-[#F2F1EC]/80 px-3 py-1.5 text-[11px] font-medium text-[#4C5A50] transition-colors hover:bg-[#EAE7DF]"
      >
        <LatticeLoader
          active={running}
          size={12}
          className={running ? 'text-[#15803D]' : 'text-[#6B6559]'}
        />
        <span className="truncate font-semibold text-[#111714]">
          {running ? `${latestLabel}…` : `Thought for ${secs}s`}
        </span>
        <span className="shrink-0 text-[#6B6559]">
          {running ? `${secs}s` : `· ${steps.length} step${steps.length === 1 ? '' : 's'}`}
        </span>
        <ChevronDown
          className={`h-3 w-3 shrink-0 text-[#6B6559] transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <div className={`munim-accordion ${open ? 'is-open' : ''}`}>
        <div>
          <div className="mt-2 space-y-1.5 rounded-2xl border border-[#111714]/[0.06] bg-[#FAF9F6]/70 px-3 py-2.5">
            {steps.map((st, idx) => {
              const isCurrent = running && idx === steps.length - 1;
              return (
                <div key={`${st.label}_${idx}`} className="flex items-start gap-2 text-[11px]">
                  <span className="mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full">
                    {isCurrent ? (
                      <LatticeLoader active size={9} className="text-[#15803D]" />
                    ) : (
                      <Check className="h-3 w-3 text-[#15803D]" strokeWidth={2.5} />
                    )}
                  </span>
                  <div className="min-w-0">
                    <span className={isCurrent ? 'font-semibold text-[#111714]' : 'text-[#4C5A50]'}>
                      {st.label}
                    </span>
                    {st.detail && (
                      <span className="ml-1.5 text-[10px] text-[#756F63]">— {st.detail}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
