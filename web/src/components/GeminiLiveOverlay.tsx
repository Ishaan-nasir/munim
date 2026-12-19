/**
 * Feature: Theme-Aware Atmospheric Voice, Camera & Screenshare Overlay (`components/GeminiLiveOverlay.tsx`)
 * Use Cases:
 * - Rises smoothly upward from the bottom (`.munim-sheet-rise`) when starting Live Voice.
 * - Light Mode uses softer muted twilight sage-slate (`#27372F -> #1F2D25 -> #34463A`) so Voice Mode
 *   feels distinct without an abrupt pitch-black jump; Dark Mode uses deep obsidian-emerald
 *   (`#060907 -> #0B120E -> #18231C`) matching the Image-3 atmospheric sonic reference.
 * - Displays editorial mixed `Manrope` + italic `Fraunces` live captions, concentric audio-reactive
 *   pulsating sonic orb, live Camera / Screen Share viewfinder, and inline Bill Shield Approve/Reject card.
 */
import {
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronLeft,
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
import type { InvoiceRecord, PaymentReminderDraft, StoredChatMessage } from '../lib/api';
import type { LiveVideoMode, LiveVoiceStatus } from '../lib/live-voice';
import type { MunimTheme } from '../lib/theme';
import { ReminderApprovalCard } from './ReminderApprovalCard';

interface GeminiLiveOverlayProps {
  theme?: MunimTheme;
  voiceLabel: string;
  voiceStatus: LiveVoiceStatus;
  voiceDetail?: string;
  audioLevel: number;
  videoMode: LiveVideoMode;
  videoStream: MediaStream | null;
  liveVerifiedInvoice: InvoiceRecord | null;
  liveReminderDraft?: PaymentReminderDraft | null;
  onWorkspaceRefresh?: () => void;
  recentMessages: StoredChatMessage[];
  onStartCamera: () => Promise<void>;
  onFlipCamera: () => Promise<void>;
  onStartScreenShare: () => Promise<void>;
  onStopVideo: () => void;
  onToggleMute: (muted: boolean) => void;
  onCheckFrameNow: () => Promise<void>;
  onDecision: (invoiceId: string, decision: 'APPROVED' | 'REJECTED') => Promise<void>;
  onDismissVerifiedCard: () => void;
  onInterrupt?: () => void;
  onEndCall: () => Promise<void>;
}

function splitEditorialCaption(text: string): { head: string; tail: string } {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 4) return { head: text.trim(), tail: '' };
  const cut = Math.max(2, Math.floor(words.length * 0.58));
  return {
    head: words.slice(0, cut).join(' '),
    tail: words.slice(cut).join(' '),
  };
}

export function GeminiLiveOverlay({
  theme = 'light',
  voiceLabel,
  voiceStatus,
  voiceDetail,
  audioLevel,
  videoMode,
  videoStream,
  liveVerifiedInvoice,
  liveReminderDraft,
  onWorkspaceRefresh,
  recentMessages,
  onStartCamera,
  onFlipCamera,
  onStartScreenShare,
  onStopVideo,
  onToggleMute,
  onCheckFrameNow,
  onDecision,
  onDismissVerifiedCard,
  onInterrupt,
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

  const stagePhrase =
    latestMunim?.text ||
    latestOwner?.text ||
    voiceDetail ||
    (voiceStatus === 'connecting'
      ? 'Connecting to your live Munim advisor'
      : 'Ask me about any bill, GST return, or overdue due');
  const captionParts = splitEditorialCaption(stagePhrase);
  const isDark = theme === 'dark';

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
      setVideoErr(err instanceof Error ? err.message : 'Screen share cancelled or unavailable.');
    }
  };

  const handleMuteToggle = () => {
    const next = !muted;
    setMuted(next);
    onToggleMute(next);
  };

  const handleCheckNow = async () => {
    setCheckingFrame(true);
    setVideoErr(null);
    try {
      await onCheckFrameNow();
    } catch (err) {
      setVideoErr(err instanceof Error ? err.message : 'Could not analyze frame.');
    } finally {
      setCheckingFrame(false);
    }
  };

  const handleDecide = async (decision: 'APPROVED' | 'REJECTED') => {
    if (!liveVerifiedInvoice || deciding) return;
    setDeciding(true);
    try {
      await onDecision(liveVerifiedInvoice.id, decision);
    } finally {
      setDeciding(false);
    }
  };

  const coreScale = 1 + Math.min(0.28, audioLevel * 0.45);
  const statusLabel =
    voiceStatus === 'speaking'
      ? 'Speaking · Speak or tap to interrupt'
      : voiceStatus === 'connecting'
        ? 'Connecting'
        : muted
          ? 'Muted'
          : 'Listening';

  return (
    <div
      className="munim-sheet-rise fixed inset-0 z-[90] flex flex-col overflow-hidden text-[#F5F7F5]"
      style={{
        backgroundColor: isDark ? '#060907' : '#1B2921',
        backgroundImage: isDark
          ? 'radial-gradient(circle at 50% 80%, #16261D 0%, #0A120D 42%, #060907 78%)'
          : 'radial-gradient(circle at 50% 80%, #344D3E 0%, #24362C 45%, #1B2921 82%)',
      }}
    >
      {/* Minimal Top Bar */}
      <div className="relative z-10 flex shrink-0 items-center justify-between px-4 pt-5 pb-3 sm:px-6">
        <button
          type="button"
          onClick={() => void onEndCall()}
          aria-label="Close voice mode"
          className="munim-press flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white backdrop-blur-xl hover:bg-white/20"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <div className="text-center">
          <div className="flex items-center justify-center gap-1.5 text-[15px] text-white">
            <span className="font-display font-semibold">{voiceLabel}</span>
            <span className="font-greeting italic text-white/75">Live</span>
          </div>
          <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-[#C8F05E]/90">
            {statusLabel}
          </p>
        </div>

        <button
          type="button"
          onClick={() => (videoMode === 'camera' ? void onFlipCamera() : void handleCameraToggle())}
          aria-label="Toggle or flip camera"
          className="munim-press flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white backdrop-blur-xl hover:bg-white/20"
        >
          {videoMode === 'camera' ? (
            <RefreshCw className="h-4.5 w-4.5" />
          ) : (
            <Camera className="h-4.5 w-4.5" />
          )}
        </button>
      </div>

      {/* Main Live Stage: Editorial Mixed Typography OR Camera/Screen Viewfinder */}
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center px-6 py-4">
        {videoErr && (
          <div className="mb-3 rounded-full border border-[#F87171]/40 bg-[#B3261E]/30 px-4 py-1.5 text-xs text-[#FEE2E2] backdrop-blur-md">
            {videoErr}
          </div>
        )}

        {videoMode !== 'none' && videoStream ? (
          <div className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-white/20 bg-black/40 shadow-2xl">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="aspect-[3/4] max-h-[44dvh] w-full object-cover sm:aspect-video"
            />
            <div className="pointer-events-none absolute inset-4 rounded-2xl border border-dashed border-[#C8F05E]/45" />
            <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-2 px-3">
              <button
                type="button"
                disabled={checkingFrame}
                onClick={() => void handleCheckNow()}
                className="munim-press inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#0F3321] shadow-lg disabled:opacity-60"
              >
                <ScanSearch className="h-4 w-4" />
                <span>{checkingFrame ? 'Running BigInt checks…' : 'Check this bill'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="munim-scroll mx-auto max-h-[34dvh] w-full max-w-lg overflow-y-auto px-2 text-center">
            {latestOwner && latestMunim && (
              <p className="mb-3 truncate text-xs font-medium text-white/60">
                “{latestOwner.text.slice(0, 72)}”
              </p>
            )}
            <h2
              className={`tracking-tight text-white ${
                stagePhrase.length > 95
                  ? 'text-[19px] leading-[1.35] sm:text-[24px]'
                  : 'text-[24px] leading-[1.28] sm:text-[32px]'
              }`}
            >
              <span className="font-display font-semibold">{captionParts.head}</span>
              {captionParts.tail && (
                <>
                  {' '}
                  <span className="font-greeting font-normal italic text-white/75">
                    {captionParts.tail}
                  </span>
                </>
              )}
            </h2>
          </div>
        )}

        {/* Inline Code-Verified Approve/Reject Card */}
        {liveVerifiedInvoice && (
          <div className="mt-5 w-full max-w-lg rounded-[26px] border border-white/20 bg-[#121B16]/85 p-4 text-white shadow-2xl backdrop-blur-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                {liveVerifiedInvoice.verdict.tier === 'LOW' ? (
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#4ADE80]" />
                ) : (
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#F87171]" />
                )}
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-white/60">
                    {liveVerifiedInvoice.verdict.tier} RISK · {liveVerifiedInvoice.verdict.score}/100
                  </div>
                  <div className="font-display text-sm font-bold text-white">
                    {liveVerifiedInvoice.supplierName} · #{liveVerifiedInvoice.invoiceNumberRaw}
                  </div>
                  <div className="font-num mt-0.5 text-xs text-white/75">
                    {liveVerifiedInvoice.grandTotalFormatted}
                    {liveVerifiedInvoice.explanation?.en
                      ? ` — ${liveVerifiedInvoice.explanation.en}`
                      : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissVerifiedCard}
                className="text-xs text-white/55 hover:text-white"
              >
                Dismiss
              </button>
            </div>
            {liveVerifiedInvoice.status === 'PENDING_APPROVAL' ? (
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={deciding}
                  onClick={() => void handleDecide('REJECTED')}
                  className="munim-press flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#B91C1C] py-2 text-xs font-semibold text-white"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject
                </button>
                <button
                  type="button"
                  disabled={deciding}
                  onClick={() => void handleDecide('APPROVED')}
                  className="munim-press flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#C8F05E] py-2 text-xs font-bold text-[#0F3321]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve
                </button>
              </div>
            ) : (
              <div className="mt-2.5 text-xs font-semibold text-[#C8F05E]">
                Decision recorded: {liveVerifiedInvoice.status}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Eclipse Glowing Voice Sphere + Compact Action Fuse */}
      <div
        className="relative z-10 flex shrink-0 flex-col items-center gap-3 px-4 pb-7 pt-1 sm:gap-4 sm:pb-8"
        style={{ paddingBottom: 'max(1.75rem, env(safe-area-inset-bottom))' }}
      >
        {/* Eclipse Obsidian Core + Orbiting Luminous Emerald-Sage Crescent Rim (tap to interrupt while speaking) */}
        <button
          type="button"
          onClick={() => {
            if (voiceStatus === 'speaking') onInterrupt?.();
          }}
          aria-label={voiceStatus === 'speaking' ? 'Tap to interrupt Munim' : 'Munim live voice orb'}
          className={`relative flex h-32 w-32 items-center justify-center rounded-full focus:outline-none sm:h-40 sm:w-40 ${
            voiceStatus === 'speaking' ? 'cursor-pointer active:scale-95 transition-transform' : 'cursor-default'
          }`}
        >
          {/* Outer atmospheric halo */}
          <span
            aria-hidden="true"
            className="absolute h-28 w-28 rounded-full blur-2xl transition-transform duration-150 sm:h-36 sm:w-36"
            style={{
              transform: `scale(${coreScale * 1.08})`,
              background: isDark
                ? 'radial-gradient(circle, rgba(110,231,183,0.34) 0%, rgba(214,185,123,0.12) 48%, rgba(0,0,0,0) 72%)'
                : 'radial-gradient(circle, rgba(167,243,208,0.48) 0%, rgba(110,231,183,0.2) 50%, rgba(0,0,0,0) 74%)',
            }}
          />

          {/* Orbiting luminous eclipse crescent rim (scaled via wrapper so orbit keyframes never collide) */}
          <span
            aria-hidden="true"
            className="absolute flex h-[96px] w-[96px] items-center justify-center transition-transform duration-150 sm:h-[116px] sm:w-[116px]"
            style={{ transform: `scale(${coreScale})` }}
          >
            <span
              className="munim-eclipse-orbit h-full w-full rounded-full"
              style={{
                background: isDark
                  ? 'conic-gradient(from 15deg, rgba(242,244,243,0.92) 0deg, rgba(110,231,183,0.75) 75deg, rgba(52,211,153,0.16) 165deg, rgba(110,231,183,0.08) 250deg, rgba(214,185,123,0.55) 315deg, rgba(242,244,243,0.92) 360deg)'
                  : 'conic-gradient(from 15deg, rgba(255,255,255,0.95) 0deg, rgba(167,243,208,0.85) 85deg, rgba(52,211,153,0.22) 180deg, rgba(214,185,123,0.42) 305deg, rgba(255,255,255,0.95) 360deg)',
                boxShadow: isDark
                  ? '0 0 38px rgba(110,231,183,0.28)'
                  : '0 0 34px rgba(167,243,208,0.42)',
              }}
            />
          </span>

          {/* Dark obsidian inner sphere eclipse shadow */}
          <span
            aria-hidden="true"
            className="relative h-[88px] w-[88px] rounded-full transition-transform duration-150 sm:h-[106px] sm:w-[106px]"
            style={{
              transform: `scale(${coreScale * 0.99})`,
              background: isDark
                ? 'radial-gradient(circle at 52% 62%, #050706 46%, #0B1410 74%, #1A3A2B 100%)'
                : 'radial-gradient(circle at 52% 62%, #18231E 44%, #24362D 76%, #45725A 100%)',
              boxShadow: 'inset 0 6px 18px rgba(255,255,255,0.14)',
            }}
          />
        </button>

        {/* Compact Reminder Preview + 5s FuseButton beneath orb when drafted during Live Voice */}
        {liveReminderDraft && (
          <ReminderApprovalCard
            compact
            initialDraft={liveReminderDraft}
            onLogged={onWorkspaceRefresh}
          />
        )}

        {/* Clean Frosted Action Bar */}
        <div className="flex items-center justify-center gap-3 rounded-full border border-white/15 bg-white/[0.08] px-3 py-2 backdrop-blur-2xl">
          <button
            type="button"
            onClick={() => void handleCameraToggle()}
            title="Toggle camera"
            aria-label={videoMode === 'camera' ? 'Stop camera' : 'Start camera'}
            className={`munim-press flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
              videoMode === 'camera'
                ? 'bg-[#C8F05E] text-[#0F3321]'
                : 'bg-white/12 text-white hover:bg-white/22'
            }`}
          >
            {videoMode === 'camera' ? <CameraOff className="h-5 w-5" /> : <Camera className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={() => void handleScreenToggle()}
            title="Share screen"
            aria-label={videoMode === 'screen' ? 'Stop screen share' : 'Share screen'}
            className={`munim-press flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
              videoMode === 'screen'
                ? 'bg-[#C8F05E] text-[#0F3321]'
                : 'bg-white/12 text-white hover:bg-white/22'
            }`}
          >
            <MonitorUp className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={handleMuteToggle}
            title={muted ? 'Unmute' : 'Mute'}
            aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
            className={`munim-press flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
              muted
                ? 'bg-[#F59E0B] text-[#111714]'
                : 'bg-white/12 text-white hover:bg-white/22'
            }`}
          >
            {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={() => void onEndCall()}
            title="End call & view full transcript"
            aria-label="End live voice call"
            className="munim-press flex h-11 w-11 items-center justify-center rounded-full bg-[#DC2626] text-white hover:bg-[#B91C1C]"
          >
            <PhoneOff className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
