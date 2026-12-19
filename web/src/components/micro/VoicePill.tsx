/**
 * Feature: Voice-to-Text Dictation Pill (`components/micro/VoicePill.tsx`)
 * Inspired by `reactbits.dev/micro/voice-pill`, recording audio for `POST /api/voice/transcribe`
 * (`gemini-transcribe-1`) directly into the chat input box (separate from full Live Voice Mode).
 */
import { Check, Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { transcribeDictationAudio } from '../../lib/api';

interface VoicePillProps {
  onTranscribed: (text: string) => void;
  onCancel: () => void;
  onError?: (msg: string) => void;
}

export function VoicePill({ onTranscribed, onCancel, onError }: VoicePillProps) {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [busy, setBusy] = useState(false);
  const [level, setLevel] = useState(0.25);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const cancelFlagRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    const timer = window.setInterval(() => {
      if (active && !busy) setElapsedSec((s) => s + 1);
    }, 1000);

    void (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        // Lightweight mic energy meter
        try {
          const audioCtx = new AudioContext();
          const src = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 64;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const sample = () => {
            if (!active) return;
            analyser.getByteFrequencyData(data);
            const avg = data.reduce((a, b) => a + b, 0) / Math.max(1, data.length);
            setLevel(Math.max(0.18, Math.min(1, avg / 95)));
            rafRef.current = window.requestAnimationFrame(sample);
          };
          rafRef.current = window.requestAnimationFrame(sample);
        } catch {
          // AudioContext optional
        }

        const rec = new MediaRecorder(stream);
        chunksRef.current = [];
        rec.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        rec.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          if (cancelFlagRef.current) {
            onCancel();
            return;
          }
          const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
          if (blob.size < 250) {
            onCancel();
            return;
          }
          setBusy(true);
          try {
            const res = await transcribeDictationAudio(blob);
            if (res.transcript?.trim()) {
              onTranscribed(res.transcript.trim());
            } else {
              onCancel();
            }
          } catch (err) {
            onError?.(err instanceof Error ? err.message : 'Transcription failed.');
            onCancel();
          } finally {
            setBusy(false);
          }
        };
        recRef.current = rec;
        rec.start();
      } catch (err) {
        onError?.(err instanceof Error ? err.message : 'Microphone permission denied.');
        onCancel();
      }
    })();

    return () => {
      active = false;
      window.clearInterval(timer);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (recRef.current && recRef.current.state !== 'inactive') {
        cancelFlagRef.current = true;
        recRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const handleConfirm = () => {
    if (busy || !recRef.current || recRef.current.state === 'inactive') return;
    cancelFlagRef.current = false;
    recRef.current.stop();
  };

  const handleCancel = () => {
    cancelFlagRef.current = true;
    if (recRef.current && recRef.current.state !== 'inactive') {
      recRef.current.stop();
    } else {
      onCancel();
    }
  };

  const mins = Math.floor(elapsedSec / 60);
  const secs = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div className="flex w-full items-center justify-between gap-2 px-1">
      <button
        type="button"
        onClick={handleCancel}
        aria-label="Cancel dictation"
        className="munim-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F2F1EC] text-[#5D574C] hover:text-[#C2352B]"
      >
        <X className="h-4 w-4" />
      </button>

      <div className="flex min-w-0 flex-1 items-center justify-center gap-2.5">
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#DC2626]" />
        <div className="flex h-6 items-center gap-[3px]">
          {[0.45, 0.85, 1, 0.65, 0.9, 0.5, 0.75, 0.4, 0.8, 0.55].map((mul, idx) => (
            <span
              key={idx}
              className="munim-voice-bar w-[3px] rounded-full bg-[#15803D]"
              style={{
                height: `${Math.max(5, Math.round(mul * level * 22))}px`,
                animationDelay: `${idx * 0.08}s`,
              }}
            />
          ))}
        </div>
        <span className="font-num text-xs font-semibold text-[#111714]">
          {busy ? 'Transcribing…' : `${mins}:${secs}`}
        </span>
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={handleConfirm}
        aria-label="Insert transcribed text"
        className="munim-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0F3321] text-white disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
      </button>
    </div>
  );
}
