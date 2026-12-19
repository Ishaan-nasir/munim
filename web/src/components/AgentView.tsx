/**
 * Feature: Voice-First Advisor View w/ Frosted Glass, Bento Home & Water-Droplet Morph (`components/AgentView.tsx`)
 * Use Cases:
 * - Always renders the FULL scrollable chat/voice transcript (zero `inputMode === 'voice'` truncation bug!).
 * - Zero green left-edge borders — clean Liquid Frosted Glass message bubbles in both Light & Dark mode.
 * - New-chat canvas modeled on Reference Image 2: asymmetric 3-tile quick-action bento + Recent Chats pills.
 * - Liquid SVG water-droplet morph: typing text glides the Mic droplet into the Voice orb while rotating
 *   it into the Send button; deleting text separates the droplet back smoothly.
 */
import {
  ArrowRight,
  AudioLines,
  Camera,
  ChevronDown,
  FileSearch,
  FolderOpen,
  Menu,
  MessageSquareText,
  Mic,
  Plus,
  ReceiptIndianRupee,
  Search,
  Send,
  Settings,
  SquarePen,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  AdvisorCitation,
  ChatSummaryItem,
  InvoiceRecord,
  PaymentReminderDraft,
  SampleBill,
  StoredChatMessage,
  WorkspaceAlertItem,
} from '../lib/api';
import { LiveVoiceStatus } from '../lib/live-voice';
import type { MunimTheme } from '../lib/theme';
import { AcousticDotWave } from './AcousticDotWave';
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
  onOpenFolderScan?: () => void;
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
  userName?: string;
  recentChats?: ChatSummaryItem[];
  onSelectChat?: (chatId: string) => void;
  theme?: MunimTheme;
}

export function AgentView({
  messages,
  loading,
  voiceStatus,
  audioLevel,
  voiceId,
  onChangeVoiceId,
  samples,
  analyzing,
  onAskText,
  onToggleLiveVoice,
  onStopVoice: _onStopVoice,
  onUploadFiles,
  onOpenFolderScan,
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
  userName,
  recentChats = [],
  onSelectChat,
  theme = 'light',
}: AgentViewProps) {
  const [draftInput, setDraftInput] = useState('');
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const isVoiceLive =
    voiceStatus === 'connecting' || voiceStatus === 'listening' || voiceStatus === 'speaking';
  const hasDraft = draftInput.trim().length > 0;
  const firstName = (userName || 'Ishaan').split(' ')[0];

  const currentVoice =
    VOICE_OPTIONS.find((v) => v.id === voiceId) ?? VOICE_OPTIONS[0];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading, liveReminderDraft]);

  const handleSubmit = async () => {
    const q = draftInput.trim();
    if (!q || loading) return;
    setDraftInput('');
    await onAskText(q);
  };

  const handleCitationClick = (c: AdvisorCitation) => {
    if (c.branch === 'payables' && c.invoiceId) {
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
    <div className="relative flex h-full flex-col overflow-hidden bg-[#F6F5F1]">
      {/* Hidden SVG Liquid Goo Filter for the Mic -> Voice -> Send Water-Droplet Morph */}
      <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
        <defs>
          <filter id="munim-droplet-goo">
            <feGaussianBlur in="SourceGraphic" stdDeviation="4.2" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -8"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>

      {/* Top Header (kept crisp with all existing utility actions intact) */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenSidebarMobile}
            aria-label="Open menu"
            className="munim-glass munim-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#161B17] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          {/* Voice Persona Selector */}
          <div className="relative min-w-0">
            <button
              type="button"
              onClick={() => setVoiceMenuOpen((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium text-[#161B17] hover:bg-[#EAE1D0]/70"
            >
              <span className="font-display font-bold text-[#0F3321]">Munim</span>
              <span className="text-[#6B6559]">{currentVoice.shortLabel}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#6B6559]" />
            </button>

            {voiceMenuOpen && (
              <div className="munim-glass absolute left-0 top-11 z-40 w-56 rounded-2xl p-1.5">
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
                        ? 'bg-[#E2EFE6] font-semibold text-[#14532D]'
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
            className="munim-glass munim-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#161B17]"
          >
            <Search className="h-4 w-4" />
          </button>
          <NotificationsBellPopover alerts={alerts} onSelectAlert={onSelectAlert} />
          <button
            type="button"
            onClick={() => onOpenSection('settings')}
            title="Business profile & settings"
            aria-label="Settings"
            className="munim-glass munim-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#161B17]"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onNewChat}
            title="New conversation"
            aria-label="New conversation"
            className="munim-glass munim-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#0F3321]"
          >
            <SquarePen className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Scrollable Stage — ALWAYS renders full transcript when messages exist */}
      <div className="munim-scroll relative z-10 flex-1 overflow-y-auto px-4 pb-48 sm:px-8 lg:pb-44">
        <div className="mx-auto flex min-h-full max-w-2xl flex-col">
          {!hasMessages ? (
            /* New-Chat Asymmetric Bento Home (modeled on Reference Image 2 in Munim palette) */
            <div className="munim-rise my-auto flex flex-col justify-center py-4">
              <div className="mb-5">
                <div className="mb-2.5 flex items-center gap-2">
                  <MunimMark size={26} />
                  <span className="text-xs font-medium text-[#6B6559]">
                    Hello {firstName}
                  </span>
                </div>
                <h1 className="font-display text-[28px] leading-[1.12] font-bold tracking-tight text-[#111714] sm:text-[34px]">
                  How can I help your
                  <br />
                  business today?
                </h1>
              </div>

              {/* Asymmetric 3-Tile Bento Grid (Image 2 geometry) */}
              <div className="grid grid-cols-2 gap-3">
                {/* Tall Left Hero Tile: Check a Bill */}
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="munim-press row-span-2 flex min-h-[176px] flex-col justify-between rounded-[26px] border border-[#0F3321]/[0.06] bg-[#D7F57A] p-4.5 text-left shadow-[0_12px_28px_rgba(128,180,35,0.16)] transition-transform hover:brightness-[0.98]"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/75 text-[#0F3321]">
                    <Camera className="h-5 w-5" strokeWidth={2} />
                  </span>
                  <div>
                    <p className="font-display text-[19px] leading-tight font-bold text-[#0F3321]">
                      Check a
                      <br />
                      Supplier Bill
                    </p>
                    <p className="mt-1 text-[11px] font-medium text-[#1D4A2A]">
                      Camera, PDF or kacha parchi
                    </p>
                  </div>
                </button>

                {/* Top-Right Tile: Who Owes Me? */}
                <button
                  type="button"
                  onClick={() =>
                    void onAskText(
                      "Who hasn't paid their bills yet? Draft a reminder for Sharma Hardware.",
                    )
                  }
                  className="munim-press flex min-h-[82px] flex-col justify-between rounded-[24px] border border-[#0F3321]/[0.08] bg-[#E4F0E9] p-3.5 text-left backdrop-blur-md"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/70 text-[#0F3321]">
                    <ReceiptIndianRupee className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <span className="font-display text-[13px] font-bold text-[#0F3321]">
                    Who Owes Me?
                  </span>
                </button>

                {/* Bottom-Right Tile: Scan Folder / GST */}
                <button
                  type="button"
                  onClick={() =>
                    onOpenFolderScan
                      ? onOpenFolderScan()
                      : void onAskText('Is my Nov/Dec GST filed and how much ITC is at risk?')
                  }
                  className="munim-press flex min-h-[82px] flex-col justify-between rounded-[24px] border border-[#B45309]/[0.1] bg-[#F3E7CE] p-3.5 text-left backdrop-blur-md"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/70 text-[#8A5B12]">
                    <FolderOpen className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <span className="font-display text-[13px] font-bold text-[#4C3209]">
                    Scan Folder
                  </span>
                </button>
              </div>

              {/* Recent Chats Frosted Pills (Image 2 bottom stack) */}
              {recentChats.length > 0 && onSelectChat && (
                <div className="mt-6">
                  <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B6559]">
                    Recent Chats
                  </p>
                  <div className="space-y-2">
                    {recentChats.slice(0, 3).map((chat) => (
                      <button
                        key={chat.id}
                        type="button"
                        onClick={() => onSelectChat(chat.id)}
                        className="munim-glass munim-press flex w-full items-center gap-3 rounded-full px-3.5 py-2.5 text-left text-[12px] font-medium text-[#161B17]"
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#E6F2EA] text-[#0F3321]">
                          <MessageSquareText className="h-3.5 w-3.5" />
                        </span>
                        <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Full Scrollable Frosted Glass Transcript (zero green left-border tints!) */
            <div className="space-y-3.5 pt-2">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`munim-fade-up flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <div className="max-w-[84%] rounded-[22px] rounded-br-md border border-[#111714]/[0.06] bg-[#EAE6DC]/85 px-4 py-2.5 text-[14px] leading-relaxed text-[#111714] backdrop-blur-md">
                      {msg.text}
                    </div>
                  ) : (
                    <div className="munim-glass max-w-[94%] space-y-3 rounded-[24px] p-4 sm:max-w-[90%]">
                      <div>
                        {msg.toolUsed && (
                          <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[#6B6559]">
                            <span>Verified from ledger</span>
                            <span className="font-code-id text-[10px] opacity-80">
                              {msg.toolUsed}
                            </span>
                          </div>
                        )}
                        <p className="text-[14px] leading-relaxed text-[#111714]">{msg.text}</p>
                      </div>

                      {msg.figures && msg.figures.length > 0 && (
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {msg.figures.map((fig) => (
                            <div
                              key={fig.label}
                              className="rounded-2xl border border-[#111714]/[0.05] bg-[#F7F6F2] px-3 py-2"
                            >
                              <div className="truncate text-[10px] font-medium text-[#6B6559]">
                                {fig.label}
                              </div>
                              <div className="font-num mt-0.5 truncate text-[13px] font-bold text-[#0F3321]">
                                {fig.value}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {msg.reminderDraft && (
                        <ReminderApprovalCard
                          initialDraft={msg.reminderDraft}
                          onLogged={onWorkspaceRefresh}
                        />
                      )}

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
                              className="munim-press inline-flex items-center gap-1 rounded-full border border-[#111714]/[0.08] bg-[#F2F1EC] px-2.5 py-1 text-[11px] font-medium text-[#252B26]"
                            >
                              <FileSearch className="h-3 w-3 text-[#14532D]" />
                              <span className="max-w-[180px] truncate">{cit.treePath}</span>
                              <span className="font-num font-semibold text-[#0F3321]">
                                {cit.grandTotalFormatted}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {msg.askNext && msg.askNext.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 border-t border-[#111714]/[0.06] pt-2.5">
                          {msg.askNext.map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => void onAskText(q)}
                              className="munim-press inline-flex items-center gap-1 rounded-full border border-[#111714]/[0.08] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-[#0F3321]"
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

              {liveReminderDraft && (
                <ReminderApprovalCard
                  initialDraft={liveReminderDraft}
                  onLogged={onWorkspaceRefresh}
                />
              )}

              {lastAnalyzedInvoice && (
                <div className="munim-glass flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-[#161B17]">
                      Latest analyzed: {lastAnalyzedInvoice.supplierName} (#
                      {lastAnalyzedInvoice.invoiceNumberRaw})
                    </span>
                    <span
                      className={`font-num ml-2 font-semibold ${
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
                    className="munim-press shrink-0 rounded-full bg-[#0F3321] px-3 py-1 font-semibold text-white"
                  >
                    Inspect
                  </button>
                </div>
              )}

              {(loading || analyzing) && (
                <div className="munim-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-[#0F3321]">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[#15803D]" />
                  {analyzing ? 'Scanning bill & running BigInt checks…' : 'Checking your ledger…'}
                </div>
              )}

              <div ref={endRef} />
            </div>
          )}
        </div>
      </div>

      {/* Bottom 3D Perspective Acoustic Dot-Wave Canvas + Frosted Input Capsule */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
        <AcousticDotWave
          active={isVoiceLive || loading}
          audioLevel={audioLevel}
          theme={theme}
          className="h-48 sm:h-56"
        />

        <div className="pointer-events-auto absolute inset-x-0 bottom-[74px] mx-auto max-w-2xl px-4 sm:px-6 lg:bottom-5">
          <div className="munim-glass relative flex items-center gap-1.5 rounded-[32px] px-2 py-2">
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
              className="munim-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#313832] hover:bg-[#EAE1D0]"
            >
              <Plus className="h-5 w-5" />
            </button>

            {attachMenuOpen && (
              <div className="munim-glass absolute bottom-16 left-0 z-40 w-64 rounded-2xl p-2 shadow-xl">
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
                  <FileSearch className="h-4 w-4 text-[#14532D]" />
                  Upload PDF / WhatsApp batch
                </button>
                {onOpenFolderScan && (
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      onOpenFolderScan();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#161B17] hover:bg-[#EFE9DC]"
                  >
                    <FolderOpen className="h-4 w-4 text-[#14532D]" />
                    Scan Folder (Gap-Filler)
                  </button>
                )}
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
              placeholder="Ask Munim in Hindi or English…"
              className="min-w-0 flex-1 bg-transparent px-1.5 text-[14px] text-[#111714] placeholder:text-[#756F63] focus:outline-none"
            />

            {/* Water-Droplet Liquid Morph Control Cluster (Mic -> fuses into Voice -> rotates to Send) */}
            <div className="relative flex h-10 w-[84px] shrink-0 items-center justify-end">
              {/* Layer 1: Gooey merged droplet shapes ONLY (keeps icons razor-sharp) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-end"
                style={{ filter: 'url(#munim-droplet-goo)' }}
              >
                <span
                  className="munim-droplet-move absolute right-[44px] h-9 w-9 rounded-full"
                  style={{
                    backgroundColor: theme === 'dark' ? '#1f4d34' : '#d6e3da',
                    transform: hasDraft
                      ? 'translate3d(44px, 0, 0) scale(0.58)'
                      : 'translate3d(0, 0, 0) scale(1)',
                  }}
                />
                <span
                  className="munim-droplet-move h-10 w-10 rounded-full bg-[#0F3321]"
                  style={{
                    transform: hasDraft ? 'scale(1.06)' : 'scale(1)',
                  }}
                />
              </div>

              {/* Layer 2: Unfiltered crisp clickable icons */}
              <button
                type="button"
                tabIndex={hasDraft ? -1 : 0}
                aria-hidden={hasDraft}
                onClick={() => void onToggleLiveVoice()}
                aria-label="Start microphone"
                className="munim-droplet-move absolute right-[44px] z-10 flex h-9 w-9 items-center justify-center rounded-full text-[#0F3321]"
                style={{
                  transform: hasDraft
                    ? 'translate3d(38px, 0, 0) scale(0.45)'
                    : 'translate3d(0, 0, 0) scale(1)',
                  opacity: hasDraft ? 0 : 1,
                  pointerEvents: hasDraft ? 'none' : 'auto',
                }}
              >
                <Mic className="h-[18px] w-[18px]" strokeWidth={2} />
              </button>

              <button
                type="button"
                disabled={loading && hasDraft}
                onClick={() => (hasDraft ? void handleSubmit() : void onToggleLiveVoice())}
                aria-label={hasDraft ? 'Send message' : 'Start live voice conversation'}
                className="munim-press relative z-20 flex h-10 w-10 items-center justify-center rounded-full text-[#F5EFE6] disabled:opacity-50"
              >
                <span
                  className="munim-droplet-icon absolute flex items-center justify-center"
                  style={{
                    opacity: hasDraft ? 0 : 1,
                    transform: hasDraft
                      ? 'rotate(90deg) scale(0.35)'
                      : 'rotate(0deg) scale(1)',
                  }}
                >
                  <AudioLines className="h-[19px] w-[19px]" strokeWidth={2} />
                </span>
                <span
                  className="munim-droplet-icon absolute flex items-center justify-center"
                  style={{
                    opacity: hasDraft ? 1 : 0,
                    transform: hasDraft
                      ? 'rotate(0deg) scale(1)'
                      : 'rotate(-90deg) scale(0.35)',
                  }}
                >
                  <Send className="h-[17px] w-[17px]" strokeWidth={2.2} />
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
