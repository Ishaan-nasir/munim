/**
 * Feature: Ultra-Clean Voice-First Agent View (`components/AgentView.tsx`)
 * Use Cases:
 * - Default opening screen on both Mobile and Desktop, modeled on crisp zero-clutter chat + voice
 *   screens with a sweeping arched Forest Green pulsating dotted halftone wave at the bottom.
 * - Supports live bidirectional `gemini-4-live` Hinglish/English voice (Indian advisor switcher),
 *   grounded `FROM YOUR DOCUMENTS` + `COMPUTED BY CODE` cards, clickable Vectorless Tree `Sources`,
 *   `Ask next` follow-ups, inline 1-tap `ReminderApprovalCard`, and `+` camera/PDF/batch attach.
 */
import {
  ArrowRight,
  AudioLines,
  ChevronDown,
  FileSearch,
  FileSpreadsheet,
  Menu,
  Mic,
  MicOff,
  Plus,
  ReceiptIndianRupee,
  Search,
  Send,
  Settings,
  ShieldAlert,
  SquarePen,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  AdvisorCitation,
  InvoiceRecord,
  PaymentReminderDraft,
  SampleBill,
  StoredChatMessage,
  WorkspaceAlertItem,
} from '../lib/api';
import { LiveVoiceStatus } from '../lib/live-voice';
import { MunimMark } from './MunimMark';
import { ReminderApprovalCard } from './ReminderApprovalCard';
import { NotificationsBellPopover } from './SearchNotificationsBar';

export const VOICE_OPTIONS = [
  { id: 'en-in-advisor-3', shortLabel: 'Kabir', label: 'Kabir · Everyday CFO' },
  { id: 'en-in-advisor-12', shortLabel: 'Raghu', label: 'Raghu · Senior Munim-ji' },
  { id: 'hi-in-advisor-12', shortLabel: 'Meera', label: 'Meera · Delhi Hindi' },
  { id: 'en-in-advisor-5', shortLabel: 'Dev', label: 'Dev · Calm Counsel' },
] as const;

interface AgentViewProps {
  messages: StoredChatMessage[];
  loading: boolean;
  voiceStatus: LiveVoiceStatus;
  voiceDetail?: string;
  audioLevel: number;
  voiceId: string;
  onChangeVoiceId: (voiceId: string) => void;
  samples: SampleBill[];
  analyzing: boolean;
  onAskText: (question: string) => Promise<void>;
  onToggleLiveVoice: () => Promise<void>;
  onStopVoice: () => Promise<void>;
  onUploadFiles: (files: FileList) => Promise<void>;
  onRunSample: (sampleId: string) => Promise<void>;
  onNewChat: () => void;
  onOpenSidebarMobile: () => void;
  onOpenInvoice: (invoiceId: string) => void;
  onOpenSection: (
    section: 'dashboard' | 'documents' | 'receivables' | 'gst' | 'brain' | 'settings',
  ) => void;
  onOpenSearch: () => void;
  alerts: WorkspaceAlertItem[];
  onSelectAlert: (alert: WorkspaceAlertItem) => void;
  lastAnalyzedInvoice?: InvoiceRecord | null;
  liveReminderDraft?: PaymentReminderDraft | null;
  onWorkspaceRefresh: () => void;
}

const STARTER_PROMPTS = [
  {
    icon: FileSpreadsheet,
    label: 'Is my Nov GST filed & how much ITC is at risk?',
    query: 'Is my Nov/Dec GST filed and how much ITC is at risk?',
  },
  {
    icon: ReceiptIndianRupee,
    label: "Who hasn't paid? Draft a reminder for Sharma Hardware",
    query: "Who hasn't paid their bills yet? Draft a payment reminder for Sharma Hardware",
  },
  {
    icon: ShieldAlert,
    label: 'Check the 60s GSTIN + duplicate trap bill for fraud',
    query: 'What are my pending supplier bills and which ones have HIGH risk fraud flags?',
  },
];

export function AgentView({
  messages,
  loading,
  voiceStatus,
  voiceDetail,
  audioLevel,
  voiceId,
  onChangeVoiceId,
  samples,
  analyzing,
  onAskText,
  onToggleLiveVoice,
  onStopVoice,
  onUploadFiles,
  onRunSample,
  onNewChat,
  onOpenSidebarMobile,
  onOpenInvoice,
  onOpenSection,
  onOpenSearch,
  alerts,
  onSelectAlert,
  lastAnalyzedInvoice,
  liveReminderDraft,
  onWorkspaceRefresh,
}: AgentViewProps) {
  const [inputMode, setInputMode] = useState<'chat' | 'voice'>('chat');
  const [draftInput, setDraftInput] = useState('');
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading, liveReminderDraft]);

  const isVoiceLive =
    voiceStatus === 'listening' || voiceStatus === 'speaking' || voiceStatus === 'connecting';

  const currentVoice =
    VOICE_OPTIONS.find((v) => v.id === voiceId) ?? VOICE_OPTIONS[0];

  const handleSubmit = async () => {
    const trimmed = draftInput.trim();
    if (!trimmed || loading) return;
    setDraftInput('');
    await onAskText(trimmed);
  };

  const handleCitationClick = (c: AdvisorCitation) => {
    if (c.branch === 'payables') {
      onOpenInvoice(c.invoiceId);
    } else if (c.branch === 'receivables') {
      onOpenSection('receivables');
    } else if (c.branch === 'gst_filings') {
      onOpenSection('gst');
    } else if (c.branch === 'company_brain') {
      onOpenSection('brain');
    }
  };

  const hasMessages = messages.length > 0 || Boolean(liveReminderDraft);

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-[#F5EFE6]">
      {/* Minimal Claude/Gemini Top Header */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-4 py-3.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenSidebarMobile}
            aria-label="Open menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E4DBCA] bg-[#FBF8F3] text-[#161B17] hover:bg-[#ECE3D3] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          {/* Voice Persona Selector (Gemini Neon style header dropdown) */}
          <div className="relative min-w-0">
            <button
              type="button"
              onClick={() => setVoiceMenuOpen((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium text-[#161B17] hover:bg-[#EAE1D0]/70"
            >
              <span className="font-semibold text-[#14532D]">Munim</span>
              <span className="text-[#6B6559]">{currentVoice.shortLabel}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#6B6559]" />
            </button>

            {voiceMenuOpen && (
              <div className="absolute left-0 top-11 z-40 w-56 rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-1.5 shadow-lg">
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#756F63]">
                  Gemini 4 Live Voice
                </div>
                {VOICE_OPTIONS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      onChangeVoiceId(v.id);
                      setVoiceMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-medium ${
                      voiceId === v.id
                        ? 'bg-[#E2EFE6] text-[#14532D] font-semibold'
                        : 'text-[#252B26] hover:bg-[#EFE9DC]'
                    }`}
                  >
                    <span>{v.label}</span>
                    {voiceId === v.id && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#15803D]" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenSearch}
            title="Search workspace"
            aria-label="Search workspace"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E4DBCA] bg-[#FBF8F3] text-[#161B17] hover:bg-[#ECE3D3]"
          >
            <Search className="h-4 w-4" />
          </button>
          <NotificationsBellPopover alerts={alerts} onSelectAlert={onSelectAlert} />
          <button
            type="button"
            onClick={() => onOpenSection('settings')}
            title="Business profile & settings"
            aria-label="Settings"
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E4DBCA] bg-[#FBF8F3] text-[#161B17] hover:bg-[#ECE3D3] sm:flex"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onNewChat}
            title="New conversation"
            aria-label="New conversation"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E4DBCA] bg-[#FBF8F3] text-[#14532D] hover:bg-[#ECE3D3]"
          >
            <SquarePen className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Scrollable Stage */}
      <div className="munim-scroll relative z-10 flex-1 overflow-y-auto px-4 pb-56 sm:px-8 lg:pb-44">
        <div className="mx-auto flex min-h-full max-w-2xl flex-col">
          {inputMode === 'voice' || isVoiceLive ? (
            /* Uncluttered Live Voice Focus State */
            <div className="my-auto flex flex-col items-center py-8 text-center">
              <div className="relative flex h-28 w-28 items-center justify-center">
                {isVoiceLive && (
                  <>
                    <span className="munim-orb-ring absolute inset-0 rounded-full bg-[#15803D]/25" />
                    <span
                      className="munim-orb-ring absolute -inset-3 rounded-full bg-[#15803D]/15"
                      style={{ animationDelay: '0.8s' }}
                    />
                  </>
                )}
                <button
                  type="button"
                  onClick={() => (isVoiceLive ? void onStopVoice() : void onToggleLiveVoice())}
                  className={`relative flex h-20 w-20 items-center justify-center rounded-full shadow-md transition-transform hover:scale-105 ${
                    isVoiceLive
                      ? 'bg-[#14532D] text-[#F5EFE6]'
                      : 'bg-[#1B5E3A] text-[#F5EFE6]'
                  }`}
                >
                  {isVoiceLive ? (
                    <div className="flex h-8 items-center gap-1">
                      {[0, 0.15, 0.3, 0.1, 0.25].map((delay, idx) => (
                        <span
                          key={idx}
                          className="munim-wave-bar w-1 rounded-full bg-[#F5EFE6]"
                          style={{
                            height: `${Math.max(12, Math.round(14 + audioLevel * 18))}px`,
                            animationDelay: `${delay}s`,
                          }}
                        />
                      ))}
                    </div>
                  ) : (
                    <Mic className="h-8 w-8" />
                  )}
                </button>
              </div>

              <h2 className="mt-6 text-2xl font-semibold tracking-tight text-[#14532D]">
                {voiceStatus === 'listening'
                  ? 'Boliye, main sun raha hoon…'
                  : voiceStatus === 'speaking'
                    ? 'Munim bol raha hai…'
                    : voiceStatus === 'connecting'
                      ? 'Connecting Gemini 4 Live…'
                      : 'Tap mic & speak in Hindi or English'}
              </h2>
              <p className="mt-2 max-w-md text-xs leading-relaxed text-[#5D574C]">
                {voiceDetail ||
                  'Ask about any uploaded bill, GST filing status, overdue customers, MSME interest, or say "Sharma Hardware ko reminder bhejo".'}
              </p>

              {/* Show latest voice transcript turns cleanly if present */}
              {messages.slice(-2).length > 0 && (
                <div className="mt-6 w-full space-y-2.5 text-left">
                  {messages.slice(-2).map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-2xl px-4 py-3 text-sm ${
                        m.role === 'user'
                          ? 'ml-auto max-w-[85%] bg-[#E9E0CE] text-[#161B17]'
                          : 'border-l-2 border-[#14532D] bg-[#FBF8F3] text-[#161B17]'
                      }`}
                    >
                      {m.text}
                      {m.reminderDraft && (
                        <ReminderApprovalCard
                          initialDraft={m.reminderDraft}
                          onLogged={onWorkspaceRefresh}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : !hasMessages ? (
            /* Zero-Clutter Welcome Hero (exact Reference Screenshot 1 & 2 composition) */
            <div className="my-auto flex flex-col justify-between py-6">
              <div className="mx-auto mt-4 flex flex-col items-center text-center">
                <MunimMark size={52} />
                <h1 className="mt-4 text-[26px] font-semibold tracking-tight text-[#161B17] sm:text-3xl">
                  Where should we start?
                </h1>
                <p className="mt-1.5 text-xs text-[#6B6559]">
                  Ask by voice or text across your bills, GST filings & receivables
                </p>
              </div>

              <div className="mx-auto mt-10 w-full max-w-md space-y-1.5">
                {STARTER_PROMPTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => void onAskText(item.query)}
                      className="flex w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left text-[14px] font-medium text-[#252B26] transition-colors hover:bg-[#EAE1D0]/75"
                    >
                      <Icon className="h-4 w-4 shrink-0 text-[#14532D]" />
                      <span className="leading-snug">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Grounded Metior-Style Conversation Thread */
            <div className="space-y-5 py-2">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`munim-fade-up ${
                    msg.role === 'user' ? 'flex justify-end' : 'space-y-2.5'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-[#14532D] px-4 py-2.5 text-[14px] leading-relaxed text-[#F5EFE6]">
                      {msg.text}
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-2xl border border-[#E4DBCA] bg-[#FBF8F3] p-4 shadow-xs">
                      {/* Green Left-Accented Narrative ("FROM YOUR DOCUMENTS") */}
                      <div className="border-l-[3px] border-[#1B5E3A] pl-3">
                        <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#1B5E3A]">
                          <span>From your documents &amp; engine</span>
                          {msg.toolUsed && (
                            <span className="font-mono-tabular text-[#6B6559]">
                              {msg.toolUsed}
                            </span>
                          )}
                        </div>
                        <p className="text-[14px] leading-relaxed text-[#161B17]">{msg.text}</p>
                      </div>

                      {/* Computed Figures Strip ("COMPUTED BY CODE") */}
                      {msg.figures && msg.figures.length > 0 && (
                        <div>
                          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#6B6559]">
                            Computed by code (BigInt paise)
                          </div>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {msg.figures.map((fig) => (
                              <div
                                key={fig.label}
                                className="rounded-xl border border-[#EAE1D0] bg-[#F5EFE6] px-2.5 py-2"
                              >
                                <div className="truncate text-[10px] font-medium text-[#6B6559]">
                                  {fig.label}
                                </div>
                                <div className="font-mono-tabular mt-0.5 truncate text-xs font-bold text-[#14532D]">
                                  {fig.value}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Inline Editable 1-Tap Reminder Card */}
                      {msg.reminderDraft && (
                        <ReminderApprovalCard
                          initialDraft={msg.reminderDraft}
                          onLogged={onWorkspaceRefresh}
                        />
                      )}

                      {/* Clickable Vectorless Tree Citations */}
                      {msg.citations && msg.citations.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6B6559]">
                            Sources:
                          </span>
                          {msg.citations.slice(0, 3).map((cit) => (
                            <button
                              key={`${cit.invoiceId}_${cit.treePath}`}
                              type="button"
                              onClick={() => handleCitationClick(cit)}
                              className="inline-flex items-center gap-1 rounded-full border border-[#D8CEBB] bg-[#F4EEE2] px-2.5 py-1 text-[11px] font-medium text-[#252B26] hover:border-[#14532D] hover:text-[#14532D]"
                            >
                              <FileSearch className="h-3 w-3 text-[#14532D]" />
                              <span className="max-w-[200px] truncate">{cit.treePath}</span>
                              <span className="font-mono-tabular text-[#14532D]">
                                {cit.grandTotalFormatted}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Contextual Follow-Up Chips ("Ask next") */}
                      {msg.askNext && msg.askNext.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 border-t border-[#EEE6D7] pt-2.5">
                          {msg.askNext.map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => void onAskText(q)}
                              className="inline-flex items-center gap-1 rounded-full border border-[#DFD5C2] bg-[#FAF6EE] px-2.5 py-1 text-[11px] font-medium text-[#14532D] hover:bg-[#E7EFE9]"
                            >
                              <span>{q}</span>
                              <ArrowRight className="h-2.5 w-2.5" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {/* Live Reminder Card surfaced from WebSocket Voice */}
              {liveReminderDraft && (
                <ReminderApprovalCard
                  initialDraft={liveReminderDraft}
                  onLogged={onWorkspaceRefresh}
                />
              )}

              {/* Quick Bill Scan Mini-Banner when a new bill was just analyzed from + */}
              {lastAnalyzedInvoice && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#D8CEBB] bg-[#FBF8F3] px-4 py-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-[#161B17]">
                      Latest analyzed: {lastAnalyzedInvoice.supplierName} (#
                      {lastAnalyzedInvoice.invoiceNumberRaw})
                    </span>
                    <span
                      className={`ml-2 font-mono-tabular font-semibold ${
                        lastAnalyzedInvoice.verdict.tier === 'HIGH'
                          ? 'text-[#C2352B]'
                          : 'text-[#15803D]'
                      }`}
                    >
                      {lastAnalyzedInvoice.verdict.tier} ·{' '}
                      {lastAnalyzedInvoice.exposure?.totalAtRiskFormatted !== '₹0' &&
                      lastAnalyzedInvoice.exposure?.totalAtRiskFormatted
                        ? `${lastAnalyzedInvoice.exposure.totalAtRiskFormatted} at risk`
                        : lastAnalyzedInvoice.grandTotalFormatted}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenInvoice(lastAnalyzedInvoice.id)}
                    className="shrink-0 rounded-xl bg-[#14532D] px-3 py-1 font-semibold text-[#F5EFE6]"
                  >
                    Inspect
                  </button>
                </div>
              )}

              {(loading || analyzing) && (
                <div className="inline-flex items-center gap-2 rounded-full border border-[#DFD5C2] bg-[#FBF8F3] px-3.5 py-1.5 text-xs font-medium text-[#14532D]">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[#15803D]" />
                  {analyzing ? 'Scanning bill & running 6 BigInt checks…' : 'Walking Vectorless Tree…'}
                </div>
              )}

              <div ref={endRef} />
            </div>
          )}
        </div>
      </div>

      {/* Bottom Sweeping Pulsating Dotted Halftone Floor + Floating Control Capsule */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
        {/* Arched Dotted Matrix Backdrop matching Reference Screenshot #3 in Forest Green */}
        <div className="munim-dot-wave-wrap h-40 w-full">
          <div
            className={`munim-dot-wave h-full w-full ${isVoiceLive || loading ? 'is-live' : ''}`}
          />
        </div>

        {/* Interactive Controls Floating Above the Dotted Wave */}
        <div className="pointer-events-auto absolute inset-x-0 bottom-[74px] mx-auto max-w-2xl px-4 sm:px-6 lg:bottom-4">
          {/* Chat | Voice Mode Pill (exact Reference Screenshots 1 & 2) */}
          <div className="mb-2.5 flex justify-center">
            <div className="inline-flex rounded-full border border-[#DDD3C0] bg-[#FBF8F3]/95 p-0.5 text-xs shadow-xs backdrop-blur-sm">
              <button
                type="button"
                onClick={() => {
                  setInputMode('chat');
                  if (isVoiceLive) void onStopVoice();
                }}
                className={`rounded-full px-4 py-1 font-medium transition-colors ${
                  inputMode === 'chat' && !isVoiceLive
                    ? 'bg-[#14532D] text-[#F5EFE6]'
                    : 'text-[#5D574C] hover:text-[#161B17]'
                }`}
              >
                Chat
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputMode('voice');
                  if (!isVoiceLive) void onToggleLiveVoice();
                }}
                className={`rounded-full px-4 py-1 font-medium transition-colors ${
                  inputMode === 'voice' || isVoiceLive
                    ? 'bg-[#14532D] text-[#F5EFE6]'
                    : 'text-[#5D574C] hover:text-[#161B17]'
                }`}
              >
                Voice
              </button>
            </div>
          </div>

          {/* Floating Input Capsule (+ · Ask Munim... · Mic · Pulsing Voice Orb Button) */}
          <div className="relative flex items-center gap-2 rounded-[28px] border border-[#D8CEBB] bg-[#FBF8F3]/95 px-2.5 py-2 shadow-md backdrop-blur-md">
            {/* Hidden Camera & File Inputs */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) void onUploadFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,image/jpeg,image/png,image/webp"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) void onUploadFiles(e.target.files);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => setAttachMenuOpen((v) => !v)}
              aria-label="Attach bill or run sample"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#313832] hover:bg-[#EAE1D0]"
            >
              <Plus className="h-5 w-5" />
            </button>

            {/* + Quick Attach Popover */}
            {attachMenuOpen && (
              <div className="absolute bottom-16 left-0 z-40 w-64 rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-2 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    cameraInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#161B17] hover:bg-[#EFE9DC]"
                >
                  <Upload className="h-4 w-4 text-[#14532D]" />
                  Snap bill photo (Camera)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#161B17] hover:bg-[#EFE9DC]"
                >
                  <FileCheck2Icon />
                  Upload PDF / WhatsApp batch
                </button>
                <div className="my-1 border-t border-[#EAE1D0]" />
                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#756F63]">
                  Quick demo samples
                </div>
                {samples.slice(0, 3).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      void onRunSample(s.id);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-left text-xs text-[#252B26] hover:bg-[#EFE9DC]"
                  >
                    <span className="truncate">{s.label || s.title || s.id}</span>
                    <span
                      className={`ml-2 shrink-0 text-[10px] font-bold ${
                        s.expectedVerdict === 'HIGH' ? 'text-[#C2352B]' : 'text-[#15803D]'
                      }`}
                    >
                      {s.expectedVerdict}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <input
              type="text"
              value={draftInput}
              onChange={(e) => setDraftInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              placeholder="Ask Munim (Hindi or English)..."
              className="min-w-0 flex-1 bg-transparent px-1 text-[14px] text-[#161B17] placeholder:text-[#756F63] focus:outline-none"
            />

            {draftInput.trim() ? (
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleSubmit()}
                aria-label="Send message"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#14532D] text-[#F5EFE6] hover:bg-[#1B5E3A] disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setInputMode('voice');
                    void onToggleLiveVoice();
                  }}
                  aria-label={isVoiceLive ? 'Mute voice' : 'Start microphone'}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#313832] hover:bg-[#EAE1D0]"
                >
                  {isVoiceLive ? (
                    <MicOff className="h-4.5 w-4.5 text-[#C2352B]" />
                  ) : (
                    <Mic className="h-4.5 w-4.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setInputMode('voice');
                    void onToggleLiveVoice();
                  }}
                  aria-label="Start live voice conversation"
                  className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#14532D] text-[#F5EFE6] shadow-xs transition-transform hover:scale-105 ${
                    isVoiceLive ? 'ring-4 ring-[#15803D]/30' : ''
                  }`}
                >
                  <AudioLines className="h-4.5 w-4.5" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function FileCheck2Icon() {
  return <FileSearch className="h-4 w-4 text-[#14532D]" />;
}
