/**
 * Feature: Gemini-Mobile-Style Live Voice, Camera & Screenshare Overlay (`components/GeminiLiveOverlay.tsx`)
 * Use Cases:
 * - Full-screen archival forest (`#0F3321`) + warm paper (`#F5EFE6`) + brass (`#C9A55C`) voice & vision
 *   call experience modeled on Gemini Live mobile app.
 * - Streams phone camera (`Camera` / `Flip`) or desktop screenshare (`Share Screen`) frames directly
 *   to `gemini-4-live`, shows live captions, lets the owner ask naturally or tap "Check bill now",
 *   and slides up an inline code-verified Approve/Reject bill card without leaving the call.
 */
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  RefreshCw,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { InvoiceRecord, StoredChatMessage } from '../lib/api';
import type { LiveVideoMode, LiveVoiceStatus } from '../lib/live-voice';
import { MunimMark } from './MunimMark';

interface GeminiLiveOverlayProps {
  voiceLabel: string;
  voiceStatus: LiveVoiceStatus;
  voiceDetail?: string;
  audioLevel: number;
  videoMode: LiveVideoMode;
  videoStream: MediaStream | null;
  liveVerifiedInvoice: InvoiceRecord | null;
  recentMessages: StoredChatMessage[];
  onStartCamera: () => Promise<void>;
  onFlipCamera: () => Promise<void>;
  onStartScreenShare: () => Promise<void>;
  onStopVideo: () => void;
  onToggleMute: (muted: boolean) => void;
  onCheckFrameNow: () => Promise<void>;
  onDecision: (invoiceId: string, decision: 'APPROVED' | 'REJECTED') => Promise<void>;
  onDismissVerifiedCard: () => void;
  onEndCall: () => Promise<void>;
}

export function GeminiLiveOverlay({
  voiceLabel,
  voiceStatus,
  voiceDetail,
  audioLevel,
  videoMode,
  videoStream,
  liveVerifiedInvoice,
  recentMessages,
  onStartCamera,
  onFlipCamera,
  onStartScreenShare,
  onStopVideo,
  onToggleMute,
  onCheckFrameNow,
  onDecision,
  onDismissVerifiedCard,
  onEndCall,
}: GeminiLiveOverlayProps) {
  const [muted, setMuted] = useState(false);
  const [checkingFrame, setCheckingFrame] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [videoErr, setVideoErr] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (videoRef.current && videoStream) {
      videoRef.current.srcObject = videoStream;
      void videoRef.current.play().catch(() => {});
    }
  }, [videoStream, videoMode]);

  const latestOwner = [...recentMessages].reverse().find((m) => m.role === 'user');
  const latestMunim = [...recentMessages].reverse().find((m) => m.role === 'assistant');

  const handleCameraToggle = async () => {
    setVideoErr(null);
    try {
      if (videoMode === 'camera') {
        onStopVideo();
      } else {
        await onStartCamera();
      }
    } catch (err) {
      setVideoErr(err instanceof Error ? err.message : 'Camera permission unavailable.');
    }
  };

  const handleScreenToggle = async () => {
    setVideoErr(null);
    try {
      if (videoMode === 'screen') {
        onStopVideo();
      } else {
        await onStartScreenShare();
      }
    } catch (err) {
      setVideoErr(err instanceof Error ? err.message : 'Screen sharing cancelled or unavailable.');
    }
  };

  const handleCheckNow = async () => {
    if (checkingFrame) return;
    setCheckingFrame(true);
    setVideoErr(null);
    try {
      await onCheckFrameNow();
    } catch (err) {
      setVideoErr(err instanceof Error ? err.message : 'Could not verify frame.');
    } finally {
      setCheckingFrame(false);
    }
  };

  const handleMuteToggle = () => {
    const next = !muted;
    setMuted(next);
    onToggleMute(next);
  };

  const scaleLevel = 1 + Math.min(0.45, audioLevel * 0.45);
  const canShareScreen =
    typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Munim Live Voice and Vision"
      className="fixed inset-0 z-50 flex flex-col justify-between bg-gradient-to-b from-[#0C2618] via-[#0F3321] to-[#133E28] text-[#F5EFE6]"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between px-4 pt-4 pb-2 sm:px-6">
        <div className="flex items-center gap-2.5">
          <MunimMark size={28} />
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold">
              <span>Munim · {voiceLabel}</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#C9A55C]/20 px-2 py-0.5 text-[10px] font-semibold text-[#F0D69A]">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#34D399]" />
                {voiceStatus === 'connecting'
                  ? 'Connecting'
                  : voiceStatus === 'speaking'
                    ? 'Speaking'
                    : muted
                      ? 'Muted'
                      : voiceDetail || 'Live'}
              </span>
            </div>
            <div className="text-[11px] text-[#B8D4C2]">
              Gemini 4 Live · Point camera or share screen to verify any bill by voice
            </div>
          </div>
        </div>
      </div>

      {/* Main Live Stage: Viewfinder OR Dot-Wave Visualizer */}
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center px-4 py-3">
        {videoErr && (
          <div className="mb-3 rounded-xl border border-[#F5C6C3]/40 bg-[#B3261E]/25 px-3 py-1.5 text-xs text-[#FEE2E2]">
            {videoErr}
          </div>
        )}

        {videoMode !== 'none' && videoStream ? (
          <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-[#C9A55C]/40 bg-black/50 shadow-2xl">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="aspect-[3/4] max-h-[48dvh] w-full object-cover sm:aspect-video"
            />
            {/* Brass corner viewfinder brackets */}
            <div className="pointer-events-none absolute inset-4 rounded-2xl border border-dashed border-[#C9A55C]/45" />
            <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-2 px-3">
              <button
                type="button"
                disabled={checkingFrame}
                onClick={() => void handleCheckNow()}
                className="inline-flex items-center gap-2 rounded-full bg-[#F5EFE6] px-4 py-2 text-xs font-bold text-[#0F3321] shadow-lg transition-transform hover:scale-105 disabled:opacity-60"
              >
                <ScanSearch className="h-4 w-4 text-[#14532D]" />
                <span>{checkingFrame ? 'Running BigInt Checks…' : 'Check this bill now'}</span>
              </button>
              {videoMode === 'camera' && (
                <button
                  type="button"
                  onClick={() => void onFlipCamera()}
                  title="Flip camera"
                  aria-label="Flip camera"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-[#F5EFE6] backdrop-blur-md hover:bg-black/80"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center">
            <div className="relative flex h-40 w-40 items-center justify-center">
              <span
                className="absolute inset-0 rounded-full bg-[#C9A55C]/20 blur-xl transition-transform duration-150"
                style={{ transform: `scale(${scaleLevel})` }}
              />
              <span
                className="relative flex h-24 w-24 items-center justify-center rounded-full border border-[#C9A55C]/50 bg-[#14532D] shadow-2xl transition-transform duration-150"
                style={{ transform: `scale(${1 + Math.min(0.22, audioLevel * 0.22)})` }}
              >
                <MunimMark size={44} />
              </span>
            </div>
            <p className="mt-4 max-w-sm text-center text-sm font-medium text-[#E3EFE6]">
              Ask naturally in Hindi or English — or tap <strong>Camera</strong> below to show me a supplier bill.
            </p>
          </div>
        )}

        {/* Live Captions Strip */}
        {(latestOwner || latestMunim) && (
          <div className="mt-4 w-full max-w-lg space-y-1.5 rounded-2xl border border-white/10 bg-black/25 px-4 py-3 text-xs backdrop-blur-md">
            {latestOwner && (
              <div className="line-clamp-2 text-[#C9A55C]">
                <span className="font-semibold">You:</span> {latestOwner.text}
              </div>
            )}
            {latestMunim && (
              <div className="line-clamp-3 text-[#F5EFE6]">
                <span className="font-semibold text-[#6EE7B7]">Munim:</span> {latestMunim.text}
              </div>
            )}
          </div>
        )}

        {/* Inline Code-Verified Approve/Reject Drawer inside Live Call */}
        {liveVerifiedInvoice && (
          <div className="mt-3 w-full max-w-lg rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4 text-[#161B17] shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                {liveVerifiedInvoice.verdict.tier === 'LOW' ? (
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#15803D]" />
                ) : (
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#B3261E]" />
                )}
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#5D574C]">
                    {liveVerifiedInvoice.verdict.tier} RISK · SCORE {liveVerifiedInvoice.verdict.score}/100
                  </div>
                  <div className="text-sm font-bold text-[#161B17]">
                    {liveVerifiedInvoice.supplierName} · #{liveVerifiedInvoice.invoiceNumberRaw}
                  </div>
                  <div className="mt-0.5 text-xs text-[#3D4840]">
                    {liveVerifiedInvoice.explanation.hi}
                  </div>
                </div>
              </div>
              <div className="shrink-0 text-right tabular-nums text-sm font-bold text-[#14532D]">
                {liveVerifiedInvoice.grandTotalFormatted}
              </div>
            </div>

            {liveVerifiedInvoice.status === 'PENDING_APPROVAL' ? (
              <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onDismissVerifiedCard}
                  className="rounded-xl px-3 py-1.5 text-xs font-medium text-[#5D574C] hover:bg-[#EAE1D0]"
                >
                  Dismiss
                </button>
                <button
                  type="button"
                  disabled={deciding}
                  onClick={async () => {
                    setDeciding(true);
                    try {
                      await onDecision(liveVerifiedInvoice.id, 'REJECTED');
                    } finally {
                      setDeciding(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#B3261E] px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject
                </button>
                <button
                  type="button"
                  disabled={deciding}
                  onClick={async () => {
                    setDeciding(true);
                    try {
                      await onDecision(liveVerifiedInvoice.id, 'APPROVED');
                    } finally {
                      setDeciding(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#14532D] px-3.5 py-1.5 text-xs font-semibold text-[#F5EFE6] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve
                </button>
              </div>
            ) : (
              <div className="mt-2 flex items-center justify-between text-xs font-semibold text-[#15803D]">
                <span>Decision saved: {liveVerifiedInvoice.status}</span>
                <button type="button" onClick={onDismissVerifiedCard} className="underline">
                  Hide
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Gemini Live Bottom 4-Button Control Dock */}
      <div className="relative z-10 flex flex-col items-center pb-7 pt-2">
        <div className="munim-dot-wave is-live pointer-events-none absolute inset-x-0 bottom-0 h-24 opacity-40" />
        <div className="relative flex items-center gap-3 rounded-full border border-white/15 bg-[#0A2014]/85 px-4 py-2.5 shadow-2xl backdrop-blur-md">
          <button
            type="button"
            onClick={() => void handleCameraToggle()}
            aria-label={videoMode === 'camera' ? 'Turn camera off' : 'Turn camera on'}
            title={videoMode === 'camera' ? 'Camera Off' : 'Live Camera'}
            className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
              videoMode === 'camera'
                ? 'bg-[#F5EFE6] text-[#0F3321]'
                : 'bg-white/10 text-[#F5EFE6] hover:bg-white/20'
            }`}
          >
            {videoMode === 'camera' ? <CameraOff className="h-5 w-5" /> : <Camera className="h-5 w-5" />}
          </button>

          {canShareScreen && (
            <button
              type="button"
              onClick={() => void handleScreenToggle()}
              aria-label={videoMode === 'screen' ? 'Stop screen share' : 'Share screen'}
              title={videoMode === 'screen' ? 'Stop sharing screen' : 'Share screen'}
              className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
                videoMode === 'screen'
                  ? 'bg-[#F5EFE6] text-[#0F3321]'
                  : 'bg-white/10 text-[#F5EFE6] hover:bg-white/20'
              }`}
            >
              <MonitorUp className="h-5 w-5" />
            </button>
          )}

          <button
            type="button"
            onClick={handleMuteToggle}
            aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
            title={muted ? 'Unmute' : 'Mute'}
            className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
              muted
                ? 'bg-[#FDE68A] text-[#161B17]'
                : 'bg-white/10 text-[#F5EFE6] hover:bg-white/20'
            }`}
          >
            {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={() => void onEndCall()}
            aria-label="End live voice call"
            title="End call & save transcript to chat"
            className="flex h-12 w-14 items-center justify-center rounded-full bg-[#B3261E] text-white shadow-lg transition-colors hover:bg-[#961F18]"
          >
            <PhoneOff className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
