/**
 * Feature: Voice-First Advisor View w/ Verbatim ReactBits (ThoughtLine+LatticeLoader,
 *          VoicePill, WebGL2 Antigravity, FuseButton) & Docked Action/Question Cards
 * (`components/AgentView.tsx`)
 */
import {
  ArrowRight,
  AudioLines,
  BookmarkCheck,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileSearch,
  FileSpreadsheet,
  FolderOpen,
  Mail,
  Menu,
  Pencil,
  Plus,
  ReceiptIndianRupee,
  Send,
  ShieldAlert,
  SquarePen,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  AdvisorCitation,
  ClarifyingQuestion,
  InvoiceRecord,
  PaymentReminderDraft,
  SampleBill,
  StoredChatMessage,
  WorkspaceAlertItem,
} from '../lib/api';
import { LiveVoiceStatus } from '../lib/live-voice';
import type { MunimTheme } from '../lib/theme';
import { AntigravityField } from './micro/AntigravityField';
import { ThoughtLine, type ThoughtStep } from './micro/ThoughtLine';
import { VoicePill } from './micro/VoicePill';
import { MunimMark } from './MunimMark';
import { ReminderApprovalCard } from './ReminderApprovalCard';
import { NotificationsBellPopover } from './SearchNotificationsBar';

export const VOICE_OPTIONS = [
  { id: 'en-in-advisor-3', shortLabel: 'Kabir', label: 'Kabir · Everyday CFO' },
  { id: 'en-in-advisor-12', shortLabel: 'Raghu', label: 'Raghu · Senior Munim-ji' },
  { id: 'hi-in-advisor-12', shortLabel: 'Meera', label: 'Meera · Delhi Hindi' },
  { id: 'en-in-advisor-5', shortLabel: 'Dev', label: 'Dev · Calm Counsel' },
] as const;

const HOME_SUGGESTIONS = [
  {
    label: "Who hasn't paid their bills yet?",
    prompt: "Who hasn't paid their bills yet? Draft a reminder for the most overdue party.",
    icon: ReceiptIndianRupee,
  },
  {
    label: 'Is my Nov/Dec GST filed?',
    prompt: 'Is my Nov/Dec GST filed and how much ITC is at risk?',
    icon: FileSpreadsheet,
  },
  {
    label: 'Show high-risk bills to hold',
    prompt: 'Show high-risk supplier bills I should hold before paying.',
    icon: ShieldAlert,
  },
];

interface AgentViewProps {
  messages: StoredChatMessage[];
  loading: boolean;
  thoughtSteps?: ThoughtStep[];
  thoughtRunning?: boolean;
  thoughtDurationMs?: number;
  clarifyingQuestion?: ClarifyingQuestion | null;
  clarifyingQuestions?: ClarifyingQuestion[];
  onDismissClarifying?: () => void;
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
  alerts: WorkspaceAlertItem[];
  onSelectAlert: (alert: WorkspaceAlertItem) => void;
  lastAnalyzedInvoice?: InvoiceRecord | null;
  liveReminderDraft?: PaymentReminderDraft | null;
  dockedEmailDraft?: PaymentReminderDraft | null;
  onOpenEmailDraft?: (draft: PaymentReminderDraft) => void;
  onDismissEmailDraft?: () => void;
  savedRuleNotice?: string | null;
  onWorkspaceRefresh: () => void;
  userName?: string;
  theme?: MunimTheme;
}

function renderFormattedText(raw: string, isDark = false) {
  const tokens = raw.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, idx) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong
          key={idx}
          className={`font-semibold ${isDark ? 'text-white' : 'text-[#111714]'}`}
        >
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={idx}
          className={`font-code-id rounded-md px-1.5 py-0.5 text-[12.5px] font-medium ${
            isDark
              ? 'border border-[#6EE7B7]/25 bg-[#0D1E16] text-[#6EE7B7]'
              : 'bg-[#111714]/[0.06] text-[#0F3321]'
          }`}
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{tok}</span>;
  });
}

export function AgentView({
  messages,
  loading,
  thoughtSteps = [],
  thoughtRunning = false,
  thoughtDurationMs,
  clarifyingQuestion,
  clarifyingQuestions = [],
  onDismissClarifying,
  voiceStatus,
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
  alerts,
  onSelectAlert,
  lastAnalyzedInvoice,
  liveReminderDraft,
  dockedEmailDraft,
  onOpenEmailDraft,
  onDismissEmailDraft,
  savedRuleNotice,
  onWorkspaceRefresh,
  userName,
  theme = 'light',
}: AgentViewProps) {
  const [draftInput, setDraftInput] = useState('');
  const [customAnswer, setCustomAnswer] = useState('');
  const [qIndex, setQIndex] = useState(0);
  const [qDir, setQDir] = useState<'next' | 'prev'>('next');
  const [collectedAnswers, setCollectedAnswers] = useState<Record<number, string>>({});
  const [dictating, setDictating] = useState(false);
  const [dictationErr, setDictationErr] = useState<string | null>(null);
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [pulseKey, setPulseKey] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const [barWidth, setBarWidth] = useState(342);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const update = () => {
      const inner = Math.max(240, el.clientWidth - 20);
      setBarWidth(inner);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const voiceReach = Math.max(116, Math.min(480, Math.round(barWidth - 152)));

  const isDark = theme === 'dark';
  const isVoiceLive =
    voiceStatus === 'connecting' || voiceStatus === 'listening' || voiceStatus === 'speaking';
  const hasDraft = draftInput.trim().length > 0;
  const firstName = (userName || 'Ishaan').split(' ')[0];

  const questionList =
    clarifyingQuestions.length > 0
      ? clarifyingQuestions
      : clarifyingQuestion
        ? [clarifyingQuestion]
        : [];
  const activeQuestion = questionList[Math.min(qIndex, Math.max(0, questionList.length - 1))] ?? null;
  const effectiveDockedDraft = dockedEmailDraft ?? liveReminderDraft ?? null;

  useEffect(() => {
    setQIndex(0);
    setQDir('next');
    setCustomAnswer('');
    setCollectedAnswers({});
  }, [questionList.length, questionList[0]?.question]);

  const handleQuestionAnswer = (answerLabel: string, answerPrompt: string) => {
    const nextMap = { ...collectedAnswers, [qIndex]: answerPrompt || answerLabel };
    setCollectedAnswers(nextMap);
    setCustomAnswer('');
    if (questionList.length > 1 && qIndex < questionList.length - 1) {
      setQDir('next');
      setQIndex((i) => i + 1);
      return;
    }
    const combinedRaw =
      questionList.length > 1
        ? questionList
            .map((_, idx) => (nextMap[idx] ? `${idx + 1}. ${nextMap[idx]}` : null))
            .filter(Boolean)
            .join('\n')
        : answerPrompt || answerLabel;
    const combined = combinedRaw.slice(0, 1900);
    setCollectedAnswers({});
    onDismissClarifying?.();
    if (combined.trim()) void handleSubmit(combined);
  };

  const handleQuestionSkip = () => {
    setCustomAnswer('');
    if (questionList.length > 1 && qIndex < questionList.length - 1) {
      setQDir('next');
      setQIndex((i) => i + 1);
      return;
    }
    const priorEntries = questionList
      .map((_, idx) => (collectedAnswers[idx] ? `${idx + 1}. ${collectedAnswers[idx]}` : null))
      .filter(Boolean);
    setCollectedAnswers({});
    onDismissClarifying?.();
    if (priorEntries.length > 0) {
      void handleSubmit(priorEntries.join('\n').slice(0, 1900));
    }
  };

  const currentVoice =
    VOICE_OPTIONS.find((v) => v.id === voiceId) ?? VOICE_OPTIONS[0];

  const hasMessages = messages.length > 0 || Boolean(effectiveDockedDraft) || loading || analyzing;

  const triggerPulse = () => setPulseKey((k) => k + 1);

  useEffect(() => {
    if (!hasMessages) {
      scrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [hasMessages, messages.length, loading, effectiveDockedDraft, thoughtSteps.length]);

  const handleSubmit = async (overrideText?: string) => {
    const q = (overrideText ?? draftInput).trim();
    if (!q || loading) return;
    if (!overrideText) setDraftInput('');
    triggerPulse();
    onDismissClarifying?.();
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

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-[#F6F5F1]">
      {/* Hidden SVG Liquid Goo Filter for the detached Mic -> Voice -> Send Water-Droplet Morph */}
      <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
        <defs>
          <filter id="munim-droplet-goo">
            <feGaussianBlur in="SourceGraphic" stdDeviation="4.0" result="blur" />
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

      {/* Clean Top Header — ONLY Menu (mobile), Voice Persona, Alerts Popover & New Chat */}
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

          <div className="relative min-w-0">
            <button
              type="button"
              onClick={() => setVoiceMenuOpen((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium text-[#161B17] hover:bg-[#EAE1D0]/60"
            >
              <span className="font-display font-bold text-[#0F3321]">Munim</span>
              <span className="text-[#6B6559]">{currentVoice.shortLabel}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#6B6559]" />
            </button>

            {voiceMenuOpen && (
              <div className="munim-glass-heavy munim-modal-pop absolute left-0 top-11 z-40 w-56 rounded-2xl p-1.5 shadow-xl">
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
          <NotificationsBellPopover alerts={alerts} onSelectAlert={onSelectAlert} />
          <button
            type="button"
            onClick={() => {
              triggerPulse();
              onNewChat();
            }}
            title="New conversation"
            aria-label="New conversation"
            className="munim-glass munim-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#0F3321]"
          >
            <SquarePen className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Scrollable Stage */}
      <div
        ref={scrollRef}
        className={`munim-scroll relative z-10 flex-1 overflow-y-auto px-4 sm:px-8 ${
          effectiveDockedDraft || activeQuestion ? 'pb-[360px]' : 'pb-56 lg:pb-48'
        }`}
      >
        <div className="mx-auto flex min-h-full max-w-2xl flex-col">
          {!hasMessages ? (
            <div className="munim-rise my-auto flex flex-col justify-center py-3">
              <div className="mb-5">
                <div className="mb-2 flex items-center gap-2">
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

              {/* Asymmetric 3-Tile Bento Grid (Calm Luxury Light & Dark tuned) */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    triggerPulse();
                    cameraInputRef.current?.click();
                  }}
                  className={`munim-press row-span-2 flex min-h-[172px] flex-col justify-between rounded-[26px] border p-4.5 text-left transition-transform ${
                    isDark
                      ? 'border-[#6EE7B7]/25 bg-gradient-to-br from-[#132A1E] to-[#0D1E15] text-[#F2F4F3] shadow-[0_12px_28px_rgba(0,0,0,0.45)]'
                      : 'border-[#0F3321]/[0.06] bg-[#D7F57A] text-[#0F3321] shadow-[0_12px_28px_rgba(128,180,35,0.16)]'
                  }`}
                >
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-full ${
                      isDark ? 'bg-[#6EE7B7]/15 text-[#6EE7B7]' : 'bg-white/75 text-[#0F3321]'
                    }`}
                  >
                    <Camera className="h-5 w-5" strokeWidth={2} />
                  </span>
                  <div>
                    <p
                      className={`font-display text-[19px] leading-tight font-bold ${
                        isDark ? 'text-[#F2F4F3]' : 'text-[#0F3321]'
                      }`}
                    >
                      Check a
                      <br />
                      Supplier Bill
                    </p>
                    <p
                      className={`mt-1 text-[11px] font-medium ${
                        isDark ? 'text-[#9DB0A5]' : 'text-[#1D4A2A]'
                      }`}
                    >
                      Camera, PDF or kacha parchi
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    void handleSubmit(
                      "Who hasn't paid their bills yet? Draft a reminder for the most overdue party.",
                    )
                  }
                  className={`munim-press flex min-h-[80px] flex-col justify-between rounded-[24px] border p-3.5 text-left backdrop-blur-md ${
                    isDark
                      ? 'border-white/10 bg-[#141D18] text-[#F2F4F3]'
                      : 'border-[#0F3321]/[0.08] bg-[#E4F0E9] text-[#0F3321]'
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full ${
                      isDark ? 'bg-[#6EE7B7]/15 text-[#6EE7B7]' : 'bg-white/75 text-[#0F3321]'
                    }`}
                  >
                    <ReceiptIndianRupee className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <span
                    className={`font-display text-[13px] font-bold ${
                      isDark ? 'text-[#F2F4F3]' : 'text-[#0F3321]'
                    }`}
                  >
                    Who Owes Me?
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerPulse();
                    if (onOpenFolderScan) onOpenFolderScan();
                    else void handleSubmit('Is my Nov/Dec GST filed and how much ITC is at risk?');
                  }}
                  className={`munim-press flex min-h-[80px] flex-col justify-between rounded-[24px] border p-3.5 text-left backdrop-blur-md ${
                    isDark
                      ? 'border-[#D6B97B]/25 bg-[#1B1812] text-[#F2F4F3]'
                      : 'border-[#B45309]/[0.1] bg-[#F3E7CE] text-[#4C3209]'
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full ${
                      isDark ? 'bg-[#D6B97B]/18 text-[#D6B97B]' : 'bg-white/75 text-[#8A5B12]'
                    }`}
                  >
                    <FolderOpen className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <span
                    className={`font-display text-[13px] font-bold ${
                      isDark ? 'text-[#F5E6C4]' : 'text-[#4C3209]'
                    }`}
                  >
                    Scan Folder
                  </span>
                </button>
              </div>

              {/* 3 Frosted Suggestion Prompt Pills */}
              <div className="mt-6">
                <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B6559]">
                  Suggestions
                </p>
                <div className="space-y-2">
                  {HOME_SUGGESTIONS.map((s) => {
                    const Icon = s.icon;
                    return (
                      <button
                        key={s.label}
                        type="button"
                        onClick={() => void handleSubmit(s.prompt)}
                        className="munim-glass-heavy munim-press flex w-full items-center justify-between gap-3 rounded-full px-3.5 py-2.5 text-left text-[12.5px] font-medium text-[#161B17]"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#15803D]/12 text-[#15803D]">
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <span className="truncate">{s.label}</span>
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#6B6559]" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* Full Scrollable Frosted Glass Transcript */
            <div className="space-y-3.5 pt-2">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`munim-fade-up flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <div
                      className={`max-w-[84%] rounded-[22px] rounded-br-md border px-4 py-2.5 text-[14px] leading-relaxed backdrop-blur-md ${
                        isDark
                          ? 'border-[#6EE7B7]/20 bg-[#172820] text-[#F2F4F3] shadow-[0_6px_18px_rgba(0,0,0,0.35)]'
                          : 'border-[#111714]/[0.06] bg-[#EAE6DC]/90 text-[#111714]'
                      }`}
                    >
                      {msg.text}
                    </div>
                  ) : (
                    <div className="munim-glass-heavy max-w-[94%] space-y-3 rounded-[24px] p-4 sm:max-w-[90%]">
                      <div>
                        {msg.toolUsed && (
                          <div
                            className={`mb-1.5 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider ${
                              isDark ? 'text-[#9BA59F]' : 'text-[#6B6559]'
                            }`}
                          >
                            <span>Verified from ledger</span>
                            <span className="font-code-id text-[10px] opacity-80">
                              {msg.toolUsed}
                            </span>
                          </div>
                        )}
                        <p
                          className={`whitespace-pre-line text-[14px] leading-relaxed ${
                            isDark ? 'text-[#EFF3F1]' : 'text-[#111714]'
                          }`}
                        >
                          {renderFormattedText(msg.text, isDark)}
                        </p>
                      </div>

                      {msg.toolUsed === 'save_business_memory_rule' && (
                        <button
                          type="button"
                          onClick={() => onOpenSection('brain')}
                          className="munim-press inline-flex items-center gap-1.5 rounded-full border border-[#15803D]/25 bg-[#E6F2EA] px-3 py-1 text-[11px] font-semibold text-[#14532D]"
                        >
                          <BookmarkCheck className="h-3.5 w-3.5" />
                          <span>Saved to Business Memory · applies to fresh chats</span>
                        </button>
                      )}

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

                      {/* Compact 1-line reopen chip — actual draft card docks cleanly above typing bar! */}
                      {msg.reminderDraft && onOpenEmailDraft && (
                        <button
                          type="button"
                          onClick={() => onOpenEmailDraft(msg.reminderDraft!)}
                          className="munim-press inline-flex items-center gap-2 rounded-full border border-[#14532D]/25 bg-[#E6F2EA] px-3.5 py-1.5 text-xs font-semibold text-[#14532D] hover:bg-[#D5EAD9]"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          <span>
                            Email draft ready for {msg.reminderDraft.partyName} · Open preview
                          </span>
                        </button>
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
                              onClick={() => void handleSubmit(q)}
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

              {/* Verbatim ReactBits ThoughtLine + LatticeLoader */}
              {(thoughtRunning || thoughtSteps.length > 0) && (
                <div className="pt-1">
                  <ThoughtLine
                    steps={thoughtSteps}
                    running={thoughtRunning}
                    durationMs={thoughtDurationMs}
                  />
                </div>
              )}

              {savedRuleNotice && (
                <div className="inline-flex items-center gap-2 rounded-full border border-[#15803D]/30 bg-[#E6F2EA] px-3.5 py-1.5 text-xs font-semibold text-[#14532D]">
                  <BookmarkCheck className="h-3.5 w-3.5" />
                  <span>Remembered: {savedRuleNotice}</span>
                </div>
              )}

              {lastAnalyzedInvoice && (
                <div className="munim-glass-heavy flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-xs">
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

              {analyzing && (
                <ThoughtLine
                  running
                  steps={[
                    { label: 'Scanning document with Gemini Vision', detail: 'Extracting GSTIN & line items' },
                    { label: 'Running exact BigInt math checks', detail: 'Duplicate & mod-36 validation' },
                  ]}
                />
              )}

              <div ref={endRef} />
            </div>
          )}
        </div>
      </div>

      {/* Floating Action Stack w/ Image-5 Concentric Oval Antigravity Ring Hugging the Typing Bar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
        {/* Soft bottom fade scrim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-28"
          style={{
            background: isDark
              ? 'linear-gradient(to top, rgba(9,12,10,0.92) 48%, rgba(9,12,10,0) 100%)'
              : 'linear-gradient(to top, rgba(246,245,241,0.92) 48%, rgba(246,245,241,0) 100%)',
          }}
        />

        <div className="pointer-events-auto absolute inset-x-0 bottom-[88px] z-10 mx-auto max-w-2xl space-y-2.5 px-4 sm:px-6 lg:bottom-9">
          {/* Docked Email / Action Preview Card (ABOVE typing bar!) */}
          {effectiveDockedDraft && (
            <ReminderApprovalCard
              docked
              initialDraft={effectiveDockedDraft}
              onLogged={onWorkspaceRefresh}
              onClose={onDismissEmailDraft}
            />
          )}

          {/* Image-2 Docked Numbered Interactive Question Card w/ Smooth Slide Pagination */}
          {!effectiveDockedDraft && activeQuestion && (
            <div className="munim-glass-heavy munim-modal-pop overflow-hidden rounded-[26px] border border-[#111714]/12 p-4 shadow-2xl">
              <div className="flex items-start justify-between gap-2 pb-2.5">
                <div
                  key={`qh_${qIndex}_${activeQuestion.question.slice(0, 20)}`}
                  className={`min-w-0 flex-1 ${qDir === 'next' ? 'munim-slide-right' : 'munim-slide-left'}`}
                >
                  <p
                    className={`text-[13.5px] font-semibold leading-snug ${
                      isDark ? 'text-[#F2F4F3]' : 'text-[#111714]'
                    }`}
                  >
                    {activeQuestion.question}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-[#6B6559]">
                  {questionList.length > 1 && (
                    <>
                      <button
                        type="button"
                        disabled={qIndex === 0}
                        onClick={() => {
                          setQDir('prev');
                          setQIndex((i) => Math.max(0, i - 1));
                        }}
                        aria-label="Previous question"
                        className="rounded p-0.5 hover:bg-[#111714]/8 disabled:opacity-35"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <span className="font-mono-tabular">
                        {qIndex + 1} of {questionList.length}
                      </span>
                      <button
                        type="button"
                        disabled={qIndex >= questionList.length - 1}
                        onClick={() => {
                          setQDir('next');
                          setQIndex((i) => Math.min(questionList.length - 1, i + 1));
                        }}
                        aria-label="Next question"
                        className="rounded p-0.5 hover:bg-[#111714]/8 disabled:opacity-35"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  {onDismissClarifying && (
                    <button
                      type="button"
                      onClick={onDismissClarifying}
                      aria-label="Close question card"
                      className="rounded-full p-1 text-[#756F63] hover:text-[#111714]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div
                key={`qo_${qIndex}_${activeQuestion.question.slice(0, 20)}`}
                className={`divide-y divide-[#111714]/[0.06] border-t border-[#111714]/[0.06] ${
                  qDir === 'next' ? 'munim-slide-right' : 'munim-slide-left'
                }`}
              >
                {activeQuestion.options.slice(0, 4).map((opt, idx) => {
                  const chosen = collectedAnswers[qIndex] === opt.prompt;
                  return (
                    <button
                      key={`${opt.label}_${idx}`}
                      type="button"
                      onClick={() => handleQuestionAnswer(opt.label, opt.prompt)}
                      className={`flex w-full items-center gap-3 rounded-xl px-1 py-2.5 text-left text-[12.5px] font-medium transition-colors hover:text-[#15803D] ${
                        chosen
                          ? isDark
                            ? 'bg-[#173023] text-[#6EE7B7]'
                            : 'bg-[#E6F2EA] text-[#14532D]'
                          : isDark
                            ? 'text-[#F2F4F3]'
                            : 'text-[#111714]'
                      }`}
                    >
                      <span
                        className={`font-num flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${
                          chosen
                            ? 'bg-[#14532D] text-white'
                            : isDark
                              ? 'bg-white/10 text-[#9BA59F]'
                              : 'bg-[#111714]/[0.06] text-[#5D574C]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="min-w-0 flex-1">{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Pencil "Something else" custom input row + Skip button */}
              <div className="flex items-center gap-2.5 border-t border-[#111714]/[0.06] pt-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#111714]/[0.05] text-[#6B6559]">
                  <Pencil className="h-3 w-3" />
                </span>
                <input
                  type="text"
                  value={customAnswer}
                  onChange={(e) => setCustomAnswer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && customAnswer.trim()) {
                      e.preventDefault();
                      const val = customAnswer.trim();
                      handleQuestionAnswer(val, val);
                    }
                  }}
                  placeholder="Something else"
                  className={`min-w-0 flex-1 bg-transparent text-[12.5px] placeholder:text-[#756F63] focus:outline-none ${
                    isDark ? 'text-[#F2F4F3]' : 'text-[#111714]'
                  }`}
                />
                {onDismissClarifying && (
                  <button
                    type="button"
                    onClick={handleQuestionSkip}
                    className={`rounded-xl border px-3 py-1 text-[11px] font-semibold ${
                      isDark
                        ? 'border-white/15 bg-white/10 text-[#F2F4F3] hover:bg-white/15'
                        : 'border-[#111714]/12 bg-[#FAF9F6]/80 text-[#111714] hover:bg-[#EAE1D0]'
                    }`}
                  >
                    {qIndex < questionList.length - 1 ? 'Skip' : 'Skip & send'}
                  </button>
                )}
              </div>
            </div>
          )}

          {dictationErr && (
            <div className="rounded-full bg-[#B3261E]/90 px-3 py-1 text-center text-[11px] font-medium text-white">
              {dictationErr}
            </div>
          )}

          {/* Typing Bar Wrapper w/ Image-5 Concentric Oval Dot Halo wrapping ALL 4 sides */}
          <div className="relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-x-4 -top-[66px] -bottom-[36px] z-0"
            >
              <AntigravityField
                active={isVoiceLive || loading || thoughtRunning || dictating}
                pulseKey={pulseKey}
                theme={theme}
              />
            </div>

            {/* Heavier Frosted Typing Bar w/ Verbatim ReactBits VoicePill + Detached Droplet Morph */}
            <div
              ref={barRef}
              className="munim-glass-heavy relative z-10 flex min-h-[56px] items-center gap-1.5 rounded-[32px] px-2 py-2 shadow-[0_14px_38px_rgba(15,51,33,0.12)]"
            >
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

            {!dictating && (
              <button
                type="button"
                onClick={() => setAttachMenuOpen((v) => !v)}
                aria-label="Attach bill or run sample"
                className="munim-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#313832] hover:bg-[#EAE1D0]/70"
              >
                <Plus className="h-5 w-5" />
              </button>
            )}

            {attachMenuOpen && (
              <div className="munim-glass-heavy munim-modal-pop absolute bottom-16 left-0 z-40 w-64 rounded-2xl p-2 shadow-xl">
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

            {!dictating && (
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
                placeholder="Ask Munim in Hindi or English"
                className={`min-w-0 flex-1 bg-transparent px-1.5 text-[13.5px] placeholder:text-[#756F63] focus:outline-none ${
                  isDark ? 'text-[#F2F4F3]' : 'text-[#111714]'
                }`}
              />
            )}

            {/* Detached-at-Rest Cluster: Verbatim ReactBits VoicePill owns full bar width when active */}
            <div
              className={`relative flex h-10 shrink-0 items-center justify-end transition-all duration-200 ${
                dictating ? 'w-full' : 'w-[96px]'
              }`}
            >
              {!dictating && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-end"
                  style={{ filter: hasDraft ? 'url(#munim-droplet-goo)' : 'none' }}
                >
                  <span
                    className="munim-droplet-move absolute right-[52px] h-9 w-9 rounded-full"
                    style={{
                      backgroundColor: isDark ? '#1e3c2d' : '#dde8e0',
                      transform: hasDraft
                        ? 'translate3d(52px, 0, 0) scale(0.55)'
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
              )}

              {/* Verbatim ReactBits VoicePill — cleanly occupies bar when active (zero overlapping text!) */}
              <div
                className={`munim-droplet-move z-20 flex items-center justify-end ${
                  dictating ? 'relative w-full pr-0.5' : 'absolute right-[52px]'
                }`}
                style={{
                  transform: hasDraft
                    ? 'translate3d(44px, 0, 0) scale(0.45)'
                    : 'translate3d(0, 0, 0) scale(1)',
                  opacity: hasDraft ? 0 : 1,
                  pointerEvents: hasDraft ? 'none' : 'auto',
                }}
              >
                <VoicePill
                  isDark={isDark}
                  size={dictating ? 38 : 36}
                  reach={voiceReach}
                  onActiveChange={(active) => {
                    setDictating(active);
                    if (active) triggerPulse();
                  }}
                  onTranscribed={(text) => {
                    setDictationErr(null);
                    setDraftInput((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
                  }}
                  onError={(msg) => {
                    setDictationErr(msg);
                    window.setTimeout(() => setDictationErr(null), 3500);
                  }}
                />
              </div>

              {/* Live Voice Orb OR Send Button (hidden while dictating so VoicePill owns the entire bar) */}
              {!dictating && (
                <button
                  type="button"
                  disabled={loading && hasDraft}
                  onClick={() => {
                    triggerPulse();
                    if (hasDraft) void handleSubmit();
                    else void onToggleLiveVoice();
                  }}
                  aria-label={hasDraft ? 'Send message' : 'Start live voice conversation'}
                  title={hasDraft ? 'Send message' : 'Open Live Voice Mode'}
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
              )}
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}
