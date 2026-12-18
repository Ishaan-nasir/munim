/**
 * Feature: Hinglish / English Gemini Live Voice Console (`web/src/components/VoiceConsole.tsx`)
 * Use Cases:
 * - Connects to `gemini-4-live` via constrained Ephemeral Token for hands-free Hindi/English Q&A.
 * - Provides 1-tap quick question chips (`"Ye bill pay karun?"`, `"Kya galat hai?"`,
 *   `"Supplier history?"`) backed by grounded backend tool lookup + spoken audio fallback when
 *   mic permissions or WebSockets are unavailable.
 */
import { Mic, MicOff, Send, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  type LiveVoiceStatus,
  MunimVoiceController,
  type VoiceTranscriptEntry,
} from '../lib/live-voice';

interface VoiceConsoleProps {
  activeInvoiceId?: string;
  activeInvoiceLabel?: string;
}

const QUICK_CHIPS = [
  'Ye bill pay karun?',
  'Kya galat hai?',
  'Supplier history batao',
];

/**
 * Renders the voice controls, live audio bars, quick chips, and transcript log.
 */
export function VoiceConsole({ activeInvoiceId, activeInvoiceLabel }: VoiceConsoleProps) {
  const [status, setStatus] = useState<LiveVoiceStatus>('idle');
  const [statusNote, setStatusNote] = useState<string>(
    'Tap mic or ask a question in Hindi or English.',
  );
  const [audioLevel, setAudioLevel] = useState(0);
  const [entries, setEntries] = useState<VoiceTranscriptEntry[]>([]);
  const [customText, setCustomText] = useState('');
  const controllerRef = useRef<MunimVoiceController | null>(null);

  useEffect(() => {
    const ctrl = new MunimVoiceController({
      onStatus: (nextStatus, detail) => {
        setStatus(nextStatus);
        if (detail) setStatusNote(detail);
        else if (nextStatus === 'idle') setStatusNote('Tap mic or ask a question in Hindi or English.');
        else if (nextStatus === 'listening') setStatusNote('Listening · Speak in Hindi or English');
        else if (nextStatus === 'speaking') setStatusNote('Munim speaking...');
      },
      onEntry: (entry) => {
        setEntries((prev) => [...prev.slice(-11), entry]);
      },
      onLevel: (lvl) => setAudioLevel(lvl),
    });
    controllerRef.current = ctrl;
    return () => {
      ctrl.stop(false);
    };
  }, []);

  const isLiveActive = status === 'connecting' || status === 'listening' || status === 'speaking';

  const handleToggleMic = () => {
    if (!controllerRef.current) return;
    if (isLiveActive) {
      controllerRef.current.stop();
    } else {
      void controllerRef.current.start(activeInvoiceId);
    }
  };

  const handleAsk = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || !controllerRef.current) return;
    void controllerRef.current.askQuestion(trimmed, activeInvoiceId);
  };

  return (
    <section className="rounded-lg border border-[#E5E2DA] bg-[#FFFFFF] p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#141413]">Ask Munim by voice</h2>
          <p className="mt-0.5 text-xs text-[#5C5A54]">
            {activeInvoiceLabel ? `Discussing ${activeInvoiceLabel}` : statusNote}
          </p>
        </div>

        <button
          type="button"
          onClick={handleToggleMic}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
            isLiveActive
              ? 'bg-[#C2352B] text-white hover:bg-[#A62B22]'
              : 'bg-[#1D4ED8] text-white hover:bg-[#1E40AF]'
          }`}
        >
          {isLiveActive ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          {isLiveActive ? 'Stop voice' : 'Start voice'}
        </button>
      </div>

      {/* Subtle reactive bar + status line */}
      <div className="mt-3 flex items-center justify-between gap-3 rounded-md border border-[#EEECE6] bg-[#FAFAF7] px-3 py-2">
        <div className="flex items-center gap-2 text-xs text-[#5C5A54]">
          <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" />
          <span>{statusNote}</span>
        </div>
        <div className="flex h-4 items-center gap-0.5" aria-hidden="true">
          {[0.35, 0.7, 1, 0.65, 0.4].map((w, idx) => {
            const h = isLiveActive ? Math.max(4, Math.round((0.25 + audioLevel * w) * 16)) : 4;
            return (
              <span
                key={idx}
                style={{ height: `${h}px` }}
                className={`w-1 rounded-full transition-all duration-100 ${
                  isLiveActive ? 'bg-[#1D4ED8]' : 'bg-[#CFCBC2]'
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Quick question chips (also works when mic/WSS unavailable) */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {QUICK_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => handleAsk(chip)}
            className="rounded-md border border-[#D6D3CB] bg-[#FAFAF7] px-2.5 py-1.5 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F0EFE9]"
          >
            "{chip}"
          </button>
        ))}
      </div>

      {/* Text input fallback */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!customText.trim()) return;
          handleAsk(customText);
          setCustomText('');
        }}
        className="mt-2.5 flex gap-2"
      >
        <input
          type="text"
          value={customText}
          onChange={(e) => setCustomText(e.target.value)}
          placeholder="Type a question in Hindi or English..."
          className="min-w-0 flex-1 rounded-md border border-[#D6D3CB] bg-[#FAFAF7] px-3 py-1.5 text-xs text-[#141413] placeholder:text-[#8A877E] focus:border-[#1D4ED8] focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Send question"
          className="inline-flex items-center gap-1 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F0EFE9]"
        >
          <Send className="h-3.5 w-3.5" />
          Ask
        </button>
      </form>

      {/* Transcript Feed */}
      {entries.length > 0 && (
        <div className="mt-3.5 max-h-48 space-y-2 overflow-y-auto border-t border-[#EEECE6] pt-3">
          {entries.map((entry) => (
            <div
              key={entry.id}
              className={`rounded px-2.5 py-1.5 text-xs ${
                entry.role === 'owner'
                  ? 'bg-[#FAFAF7] text-[#141413]'
                  : entry.role === 'tool'
                    ? 'font-mono-tabular bg-[#EFF6FF] text-[#1E40AF]'
                    : 'border border-[#E5E2DA] bg-[#FFFFFF] text-[#141413]'
              }`}
            >
              <span className="mr-1.5 font-semibold">
                {entry.role === 'owner' ? 'You:' : entry.role === 'tool' ? 'Tool:' : 'Munim:'}
              </span>
              <span>{entry.text}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
