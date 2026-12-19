/**
 * Feature: Dictation Wrapper around Verbatim ReactBits VoicePill (`components/micro/VoicePill.tsx`)
 * Uses the exact `reactbits.dev/micro/voice-pill` swelling capsule with live equalizer bars,
 * timer, and slide-to-cancel, paired with `MediaRecorder` -> `POST /api/voice/transcribe`.
 */
import { Loader2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { transcribeDictationAudio } from '../../lib/api';
import RBVoicePill from '../reactbits/VoicePill';

interface VoicePillProps {
  onTranscribed: (text: string) => void;
  onCancel?: () => void;
  onError?: (msg: string) => void;
  onActiveChange?: (active: boolean) => void;
  isDark?: boolean;
}

export function VoicePill({
  onTranscribed,
  onCancel,
  onError,
  onActiveChange,
  isDark = false,
}: VoicePillProps) {
  const [transcribing, setTranscribing] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef(false);

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const handleStart = () => {
    cancelledRef.current = false;
    setListening(true);
    onActiveChange?.(true);
    void (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const rec = new MediaRecorder(stream);
        chunksRef.current = [];
        rec.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        rec.onstop = async () => {
          stopTracks();
          setListening(false);
          onActiveChange?.(false);
          if (cancelledRef.current) {
            onCancel?.();
            return;
          }
          const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
          if (blob.size < 250) {
            onCancel?.();
            return;
          }
          setTranscribing(true);
          try {
            const res = await transcribeDictationAudio(blob);
            if (res.transcript?.trim()) {
              onTranscribed(res.transcript.trim());
            } else {
              onCancel?.();
            }
          } catch (err) {
            onError?.(err instanceof Error ? err.message : 'Transcription failed.');
            onCancel?.();
          } finally {
            setTranscribing(false);
          }
        };
        recRef.current = rec;
        rec.start();
      } catch (err) {
        setListening(false);
        onActiveChange?.(false);
        onError?.(err instanceof Error ? err.message : 'Microphone permission denied.');
        onCancel?.();
      }
    })();
  };

  const handleStop = (info: { reason: string }) => {
    cancelledRef.current = info.reason === 'cancel' || info.reason === 'escape';
    if (recRef.current && recRef.current.state !== 'inactive') {
      recRef.current.stop();
    } else {
      stopTracks();
      setListening(false);
      onActiveChange?.(false);
      if (cancelledRef.current) onCancel?.();
    }
  };

  if (transcribing) {
    return (
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0F3321] text-white">
        <Loader2 className="h-4 w-4 animate-spin" />
      </span>
    );
  }

  return (
    <RBVoicePill
      size={36}
      shape="pill"
      mode="toggle"
      reactive="mic"
      showTime
      waveform
      slideToCancel={listening}
      reach={96}
      background={isDark ? '#1e3c2d' : '#dde8e0'}
      iconColor={isDark ? '#dcebe2' : '#0F3321'}
      accentColor={isDark ? '#6ee7b7' : '#0F3321'}
      ariaLabel="Dictate message"
      onStart={handleStart}
      onStop={handleStop}
    />
  );
}
