/**
 * Feature: Munim Authenticated Voice-First Co-Pilot Workspace (`web/src/App.tsx`)
 * Use Cases:
 * - Requires signed HttpOnly session auth (`AuthScreen` with email/password, Create Business,
 *   or 1-tap Demo Business sign-in) so workspace tenancy & approvals record real actors.
 * - Opens onto Voice & Chat Advisor (`AgentView`), paired with Claude-style sidebar (`Advisor`,
 *   `Review Queue`, `Dashboard`, `Bills`, `Receivables`, `GST & Reports`, `Business Memory`,
 *   `History`, and bottom `Settings` profile trigger) + mobile 5-tab bottom navigation + Back stack.
 */
import {
  FileCheck2,
  LayoutDashboard,
  Menu,
  MessageSquareText,
  ReceiptIndianRupee,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AgentView, VOICE_OPTIONS } from './components/AgentView';
import { AppSidebar, type NavSection } from './components/AppSidebar';
import { AuthScreen } from './components/AuthScreen';
import { CompanyBrainVendorsView } from './components/CompanyBrainVendorsView';
import { DashboardInsightsView } from './components/DashboardInsightsView';
import { DocumentsReviewView } from './components/DocumentsReviewView';
import { FolderGapFillerModal } from './components/FolderGapFillerModal';
import { GeminiLiveOverlay } from './components/GeminiLiveOverlay';
import { GstReportsView } from './components/GstReportsView';
import { HistoryView } from './components/HistoryView';
import { MunimMark } from './components/MunimMark';
import { OnboardingWizard } from './components/OnboardingWizard';
import { ReceivablesView } from './components/ReceivablesView';
import { ReviewQueueView } from './components/ReviewQueueView';
import { GlobalSearchModal } from './components/SearchNotificationsBar';
import { SettingsView } from './components/SettingsView';
import {
  analyzeBill,
  askAdvisorStream,
  type AuthMeResponse,
  type BatchScanResponse,
  type BusinessProfile,
  type ChatSummaryItem,
  type ClarifyingQuestion,
  type ComplianceRulePack,
  dismissBankAlert,
  fetchActivityHistory,
  fetchAdvisorSummary,
  fetchAuthMe,
  fetchChatById,
  fetchChats,
  fetchGmailStatus,
  fetchHealth,
  fetchInvoices,
  fetchNotifications,
  fetchReviewQueue,
  fetchSamples,
  fetchSettingsProfile,
  type GmailStatusResponse,
  type HealthResponse,
  type HistoryTimelineEntry,
  importRegisterCsv,
  type InvoiceRecord,
  logoutSession,
  type PaymentReminderDraft,
  type PublicUser,
  type ReviewQueueItem,
  type ReviewQueueResponse,
  type SampleBill,
  saveVoiceTranscript,
  seedDemoBaseline,
  type StoredChatMessage,
  submitDecision,
  syncGmailInbox,
  toggleStarChat,
  type WorkspaceAlertItem,
  type WorkspaceMember,
  type WorkspaceSummary,
} from './lib/api';
import type { ThoughtStep } from './components/micro/ThoughtLine';
import { type LiveVideoMode, type LiveVoiceStatus, MunimVoiceController } from './lib/live-voice';
import { applyTheme, getInitialTheme, type MunimTheme } from './lib/theme';

export function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [rules, setRules] = useState<ComplianceRulePack[]>([]);

  const [activeSection, setActiveSection] = useState<NavSection>('agent');
  const [theme, setTheme] = useState<MunimTheme>(() => getInitialTheme());
  const [slideDir, setSlideDir] = useState<'left' | 'right' | 'none'>('none');

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };
  const [, setNavStack] = useState<NavSection[]>([]);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [folderModalOpen, setFolderModalOpen] = useState(false);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [gmailStatus, setGmailStatus] = useState<GmailStatusResponse | null>(null);
  const [syncingInbox, setSyncingInbox] = useState(false);
  const [samples, setSamples] = useState<SampleBill[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [activeInvoice, setActiveInvoice] = useState<InvoiceRecord | null>(null);
  const [summary, setSummary] = useState<WorkspaceSummary | null>(null);
  const [reviewQueue, setReviewQueue] = useState<ReviewQueueResponse | null>(null);
  const [historyEntries, setHistoryEntries] = useState<HistoryTimelineEntry[]>([]);
  const [alerts, setAlerts] = useState<WorkspaceAlertItem[]>([]);

  const [chats, setChats] = useState<ChatSummaryItem[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<StoredChatMessage[]>([]);
  const [askingAgent, setAskingAgent] = useState(false);
  const [thoughtSteps, setThoughtSteps] = useState<ThoughtStep[]>([]);
  const [thoughtRunning, setThoughtRunning] = useState(false);
  const [thoughtDurationMs, setThoughtDurationMs] = useState<number | undefined>(undefined);
  const [clarifyingQuestions, setClarifyingQuestions] = useState<ClarifyingQuestion[]>([]);
  const [dockedEmailDraft, setDockedEmailDraft] = useState<PaymentReminderDraft | null>(null);
  const [savedRuleNotice, setSavedRuleNotice] = useState<string | null>(null);

  // Global Cmd+K / Ctrl+K shortcut to open Universal Search sheet
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const [voiceId, setVoiceId] = useState('en-in-advisor-3');
  const [voiceStatus, setVoiceStatus] = useState<LiveVoiceStatus>('idle');
  const [voiceDetail, setVoiceDetail] = useState<string | undefined>(undefined);
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveVideoMode, setLiveVideoMode] = useState<LiveVideoMode>('none');
  const [liveVideoStream, setLiveVideoStream] = useState<MediaStream | null>(null);
  const [liveVerifiedInvoice, setLiveVerifiedInvoice] = useState<InvoiceRecord | null>(null);
  const [liveReminderDraft, setLiveReminderDraft] = useState<PaymentReminderDraft | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [submittingDecision, setSubmittingDecision] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [lastAnalyzedInvoice, setLastAnalyzedInvoice] = useState<InvoiceRecord | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);

  const voiceCtrlRef = useRef<MunimVoiceController | null>(null);
  const activeChatIdRef = useRef<string | null>(null);

  const refreshWorkspace = useCallback(async () => {
    try {
      const [h, s, invs, sum, ch, rq, hist, notif, settings, gm] = await Promise.all([
        fetchHealth(),
        fetchSamples(),
        fetchInvoices(30),
        fetchAdvisorSummary(),
        fetchChats(),
        fetchReviewQueue(),
        fetchActivityHistory(),
        fetchNotifications(),
        fetchSettingsProfile(),
        fetchGmailStatus().catch(() => null),
      ]);
      setHealth(h);
      if (gm) setGmailStatus(gm);
      setSamples(s.samples);
      setInvoices(invs.items);
      setSummary(sum);
      setChats(ch.items);
      setReviewQueue(rq);
      setHistoryEntries(hist.items);
      setAlerts(notif.items);
      setProfile(settings.profile);
      setMembers(settings.members);
      setRules(settings.rules);
      setErrorToast(null);
      setActiveInvoice((prev) => {
        if (prev) {
          const found = invs.items.find((i) => i.id === prev.id);
          if (found) return found;
        }
        return invs.items[0] ?? null;
      });
    } catch (err) {
      setErrorToast(
        err instanceof Error
          ? err.message
          : 'You appear to be offline or Munim cannot connect right now.',
      );
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetchAuthMe()
      .then((me) => {
        if (!active) return;
        if (me.authenticated && me.user) {
          setCurrentUser(me.user);
          if (me.profile) {
            setProfile(me.profile);
            setVoiceId(me.profile.defaultVoiceId || 'en-in-advisor-3');
          }
          if (me.members) setMembers(me.members);
          void refreshWorkspace();
        }
      })
      .catch(() => {
        // Stay on AuthScreen if session check fails
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, [refreshWorkspace]);

  const handleAuthenticated = (auth: AuthMeResponse) => {
    if (!auth.authenticated || !auth.user) return;
    setCurrentUser(auth.user);
    if (auth.profile) {
      setProfile(auth.profile);
      setVoiceId(auth.profile.defaultVoiceId || 'en-in-advisor-3');
    }
    if (auth.members) setMembers(auth.members);
    setActiveSection('agent');
    setNavStack([]);
    setChatMessages([]);
    setActiveChatId(null);
    activeChatIdRef.current = null;
    void refreshWorkspace();
  };

  const handleLogout = async () => {
    await voiceCtrlRef.current?.stop();
    await logoutSession();
    setCurrentUser(null);
    setProfile(null);
    setMembers([]);
    setInvoices([]);
    setSummary(null);
    setChats([]);
    setChatMessages([]);
    setActiveChatId(null);
    activeChatIdRef.current = null;
    setNavStack([]);
  };

  // Initialize persistent Gemini 4 Live Voice Controller once
  useEffect(() => {
    const ctrl = new MunimVoiceController({
      onStatus: (status, detail) => {
        setVoiceStatus(status);
        setVoiceDetail(detail);
      },
      onEntry: (entry) => {
        if (entry.role === 'tool') return;
        const mapped: StoredChatMessage = {
          id: entry.id,
          role: entry.role === 'owner' ? 'user' : 'assistant',
          text: entry.text,
          ts: entry.ts,
          toolUsed: entry.toolUsed,
          citations: entry.citations,
          figures: entry.figures,
          askNext: entry.askNext,
          reminderDraft: entry.reminderDraft,
        };
        setChatMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === mapped.id);
          if (idx >= 0) {
            return prev.map((m) => (m.id === mapped.id ? mapped : m));
          }
          return [...prev, mapped];
        });
      },
      onLevel: (lvl) => setAudioLevel(lvl),
      onReminderDraft: (draft) => setLiveReminderDraft(draft),
      onVideoState: (mode, stream) => {
        setLiveVideoMode(mode);
        setLiveVideoStream(stream);
      },
      onLiveInvoiceVerified: (inv) => {
        setLiveVerifiedInvoice(inv);
        setActiveInvoice(inv);
      },
      onWorkspaceChanged: () => {
        void refreshWorkspace();
      },
      onSessionEnd: (turns) => {
        const spokenTurns = turns
          .filter((t) => t.role === 'owner' || t.role === 'munim')
          .map((t) => ({
            role: (t.role === 'owner' ? 'user' : 'assistant') as 'user' | 'assistant',
            text: t.text.trim(),
            ts: t.ts,
            ...(t.toolUsed ? { toolUsed: t.toolUsed } : {}),
            ...(t.citations?.length ? { citations: t.citations } : {}),
            ...(t.figures?.length ? { figures: t.figures } : {}),
            ...(t.askNext?.length ? { askNext: t.askNext } : {}),
            ...(t.reminderDraft ? { reminderDraft: t.reminderDraft } : {}),
          }))
          .filter((t) => t.text.length > 0);
        if (spokenTurns.length === 0) return;

        void (async () => {
          try {
            const saved = await saveVoiceTranscript({
              ...(activeChatIdRef.current ? { chatId: activeChatIdRef.current } : {}),
              messages: spokenTurns,
            });
            activeChatIdRef.current = saved.chat.id;
            setActiveChatId(saved.chat.id);
            setChatMessages(saved.chat.messages);
            if (saved.chat.messages.some((m) => Boolean(m.reminderDraft))) {
              setLiveReminderDraft(null);
            }
            const nextChats = await fetchChats();
            setChats(nextChats.items);
          } catch {
            // Keep visible in-memory messages if persistence transiently fails
          }
        })();
      },
    });
    voiceCtrlRef.current = ctrl;
    return () => {
      void ctrl.stop();
    };
  }, [refreshWorkspace]);

  useEffect(() => {
    voiceCtrlRef.current?.setActiveInvoice(activeInvoice?.id ?? null);
  }, [activeInvoice]);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
    voiceCtrlRef.current?.setActiveChatId(activeChatId);
  }, [activeChatId]);

  useEffect(() => {
    voiceCtrlRef.current?.setVoiceId(voiceId);
  }, [voiceId]);

  const SECTION_ORDER: NavSection[] = [
    'agent',
    'dashboard',
    'documents',
    'receivables',
    'queue',
    'gst',
    'brain',
    'history',
    'settings',
  ];

  const transitionToSection = (next: NavSection) => {
    if (next === activeSection) return;
    const prevIdx = SECTION_ORDER.indexOf(activeSection);
    const nextIdx = SECTION_ORDER.indexOf(next);
    setSlideDir(nextIdx >= prevIdx ? 'right' : 'left');
    setActiveSection(next);
  };

  const navigateTopLevel = (sec: NavSection) => {
    setNavStack([]);
    transitionToSection(sec);
    setMobileDrawerOpen(false);
  };

  const navigateWithBack = (sec: NavSection) => {
    if (sec !== activeSection) {
      setNavStack((prev) => [...prev.slice(-4), activeSection]);
    }
    transitionToSection(sec);
    setMobileDrawerOpen(false);
  };

  const handleAskText = async (question: string) => {
    setErrorToast(null);
    setLiveReminderDraft(null);
    setClarifyingQuestions([]);
    setSavedRuleNotice(null);
    const optimisticMsg: StoredChatMessage = {
      id: `opt_${Date.now()}`,
      role: 'user',
      text: question,
      ts: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, optimisticMsg]);
    setAskingAgent(true);
    setThoughtSteps([{ label: 'Opening workspace ledger context', detail: 'Loading Firestore branches' }]);
    setThoughtRunning(true);
    const startedAt = Date.now();

    try {
      const ans = await askAdvisorStream(question, {
        ...(activeInvoice ? { activeInvoiceId: activeInvoice.id } : {}),
        ...(activeChatId ? { chatId: activeChatId } : {}),
        onStep: (step) => {
          setThoughtSteps((prev) => {
            if (prev.some((s) => s.label === step.label && s.detail === step.detail)) return prev;
            return [...prev, step];
          });
        },
      });
      setThoughtDurationMs(Date.now() - startedAt);
      setThoughtRunning(false);
      if (ans.chatId) {
        activeChatIdRef.current = ans.chatId;
        setActiveChatId(ans.chatId);
      }
      if (ans.clarifyingQuestions?.length) {
        setClarifyingQuestions(ans.clarifyingQuestions);
        setDockedEmailDraft(null);
      } else if (ans.clarifyingQuestion) {
        setClarifyingQuestions([ans.clarifyingQuestion]);
        setDockedEmailDraft(null);
      }
      if (ans.reminderDraft) {
        setDockedEmailDraft(ans.reminderDraft);
      }
      if (ans.savedBrainFact) {
        setSavedRuleNotice(ans.savedBrainFact.text);
        window.setTimeout(() => setSavedRuleNotice(null), 6000);
      }
      const aiMsg: StoredChatMessage = {
        id: `ans_${Date.now()}`,
        role: 'assistant',
        text: ans.answer,
        ts: new Date().toISOString(),
        toolUsed: ans.toolUsed,
        modelUsed: ans.modelUsed,
        source: ans.source,
        citations: ans.citations,
        figures: ans.figures,
        askNext: ans.askNext,
        ...(ans.reminderDraft ? { reminderDraft: ans.reminderDraft } : {}),
      };
      setChatMessages((prev) => [...prev, aiMsg]);

      const [nextChats, nextSum] = await Promise.all([fetchChats(), fetchAdvisorSummary()]);
      setChats(nextChats.items);
      setSummary(nextSum);
    } catch (err) {
      setThoughtRunning(false);
      setErrorToast(err instanceof Error ? err.message : 'Advisor request failed.');
    } finally {
      setAskingAgent(false);
    }
  };

  const handleToggleLiveVoice = async () => {
    const ctrl = voiceCtrlRef.current;
    if (!ctrl) return;
    setErrorToast(null);
    await ctrl.startLive();
  };

  const handleStopVoice = async () => {
    await voiceCtrlRef.current?.stop();
  };

  const handleUploadFiles = async (files: FileList) => {
    setErrorToast(null);
    setAnalyzing(true);
    const list = Array.from(files);
    let latest: InvoiceRecord | null = null;
    try {
      for (let i = 0; i < list.length; i += 1) {
        setBatchProgress(list.length > 1 ? `Analyzing ${i + 1}/${list.length}` : 'Analyzing…');
        const res = await analyzeBill({ file: list[i] });
        latest = res.invoice;
      }
      if (latest) {
        setActiveInvoice(latest);
        setLastAnalyzedInvoice(latest);
      }
      await refreshWorkspace();
    } catch (err) {
      setErrorToast(err instanceof Error ? err.message : 'Upload analysis failed.');
    } finally {
      setAnalyzing(false);
      setBatchProgress(null);
    }
  };

  const handleImportCsv = async (file: File) => {
    setErrorToast(null);
    setStatusToast(null);
    try {
      const res = await importRegisterCsv({ file, kind: 'auto' });
      await refreshWorkspace();
      setStatusToast(
        `Imported ${res.importedCount} ${res.kind.replace('_', ' ')} rows${res.flaggedCount > 0 ? ` (${res.flaggedCount} flagged)` : ''}.`,
      );
      window.setTimeout(() => setStatusToast(null), 5000);
    } catch (err) {
      setErrorToast(err instanceof Error ? err.message : 'CSV import failed.');
    }
  };

  const handleRunSample = async (sampleId: string) => {
    setErrorToast(null);
    setAnalyzing(true);
    setBatchProgress('Scanning sample…');
    try {
      const res = await analyzeBill({ sampleId, forceReanalyze: true });
      setActiveInvoice(res.invoice);
      setLastAnalyzedInvoice(res.invoice);
      await refreshWorkspace();
    } catch (err) {
      setErrorToast(err instanceof Error ? err.message : 'Sample analysis failed.');
    } finally {
      setAnalyzing(false);
      setBatchProgress(null);
    }
  };

  const handleRunBatchSamples = async () => {
    const batchIds = [
      '01-demo-trap-bad-gstin-duplicate',
      '02-clean-intrastate-gst',
      '04-trap-arithmetic-inflated',
    ];
    setErrorToast(null);
    setAnalyzing(true);
    try {
      let latest: InvoiceRecord | null = null;
      for (let i = 0; i < batchIds.length; i += 1) {
        setBatchProgress(`Batch ${i + 1}/3`);
        const res = await analyzeBill({ sampleId: batchIds[i], forceReanalyze: true });
        latest = res.invoice;
      }
      if (latest) {
        setActiveInvoice(latest);
        setLastAnalyzedInvoice(latest);
      }
      await refreshWorkspace();
    } catch (err) {
      setErrorToast(err instanceof Error ? err.message : 'Batch analysis failed.');
    } finally {
      setAnalyzing(false);
      setBatchProgress(null);
    }
  };

  const handleDecision = async (
    decision: 'APPROVED' | 'REJECTED',
    note?: string,
    overrideReason?: string,
  ) => {
    if (!activeInvoice) return;
    setErrorToast(null);
    setSubmittingDecision(true);
    try {
      const res = await submitDecision(activeInvoice.id, decision, note, overrideReason);
      setActiveInvoice(res.invoice);
      await refreshWorkspace();
    } catch (err) {
      setErrorToast(err instanceof Error ? err.message : 'Could not save decision.');
    } finally {
      setSubmittingDecision(false);
    }
  };

  const handleSelectChat = async (chatId: string) => {
    setMobileDrawerOpen(false);
    setNavStack([]);
    setActiveSection('agent');
    setLiveReminderDraft(null);
    setThoughtSteps([]);
    setThoughtRunning(false);
    setClarifyingQuestions([]);
    setDockedEmailDraft(null);
    setSavedRuleNotice(null);
    try {
      const res = await fetchChatById(chatId);
      activeChatIdRef.current = res.chat.id;
      setActiveChatId(res.chat.id);
      setChatMessages(res.chat.messages);
    } catch (err) {
      setErrorToast(err instanceof Error ? err.message : 'Could not load chat.');
    }
  };

  const handleNewChat = () => {
    setMobileDrawerOpen(false);
    setNavStack([]);
    setActiveSection('agent');
    activeChatIdRef.current = null;
    setActiveChatId(null);
    setChatMessages([]);
    setLiveReminderDraft(null);
    setLastAnalyzedInvoice(null);
    setThoughtSteps([]);
    setThoughtRunning(false);
    setThoughtDurationMs(undefined);
    setClarifyingQuestions([]);
    setDockedEmailDraft(null);
    setSavedRuleNotice(null);
  };

  const handleToggleStar = async (chatId: string) => {
    try {
      await toggleStarChat(chatId);
      const next = await fetchChats();
      setChats(next.items);
    } catch {
      // Ignore transient star error
    }
  };

  const handleResetDemo = async () => {
    setResetting(true);
    setErrorToast(null);
    try {
      await seedDemoBaseline(true);
      setLastAnalyzedInvoice(null);
      setLiveReminderDraft(null);
      activeChatIdRef.current = null;
      setActiveChatId(null);
      setChatMessages([]);
      await refreshWorkspace();
    } catch (err) {
      setErrorToast(err instanceof Error ? err.message : 'Could not reset demo workspace.');
    } finally {
      setResetting(false);
    }
  };

  const handleOpenInvoice = (invoiceId: string) => {
    const found = invoices.find((i) => i.id === invoiceId);
    if (found) setActiveInvoice(found);
    navigateWithBack('documents');
  };

  const handleAskFromAnyView = (question: string) => {
    navigateTopLevel('agent');
    void handleAskText(question);
  };

  const handleSyncInbox = async () => {
    if (syncingInbox) return;
    setSyncingInbox(true);
    setErrorToast(null);
    try {
      const res = await syncGmailInbox('auto');
      setStatusToast(
        `Inbox synced: ${res.summary.bankAlertsParsed} bank alerts matched, ${res.summary.attachmentsImported} supplier bills imported.`,
      );
      window.setTimeout(() => setStatusToast(null), 5000);
      await refreshWorkspace();
    } catch (err) {
      setErrorToast(err instanceof Error ? err.message : 'Inbox sync failed.');
    } finally {
      setSyncingInbox(false);
    }
  };

  const handleOpenQueueItem = (item: ReviewQueueItem) => {
    if (item.kind === 'bill') {
      handleOpenInvoice(item.targetId);
    } else if (item.kind === 'bank_alert') {
      navigateWithBack('receivables');
    } else if (item.kind === 'receivable') {
      navigateWithBack('receivables');
    } else {
      navigateWithBack('gst');
    }
  };

  const handleSelectAlert = (al: WorkspaceAlertItem) => {
    if (al.targetSection === 'documents' && al.targetId) {
      handleOpenInvoice(al.targetId);
    } else {
      navigateWithBack(al.targetSection);
    }
  };

  if (authChecking) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center bg-[#F5EFE6] text-[#14532D]">
        <MunimMark size={48} />
        <p className="mt-3 text-sm font-medium text-[#5D574C]">Opening your Munim workspace…</p>
      </div>
    );
  }

  if (!currentUser) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  if (profile && profile.onboardingCompleted === false) {
    return (
      <OnboardingWizard
        profile={profile}
        userName={currentUser.name}
        onCompleted={(nextProfile, nextSummary) => {
          setProfile(nextProfile);
          setSummary(nextSummary);
          void refreshWorkspace();
        }}
      />
    );
  }

  return (
    <div className="relative flex h-[100dvh] w-screen overflow-hidden bg-[#F1ECE2] text-[#161B17]">
      {/* Desktop Permanent Left Sidebar */}
      <div className="hidden h-full w-[264px] shrink-0 border-r border-[#E2D9C7] lg:block">
        <AppSidebar
          activeSection={activeSection}
          onSelectSection={navigateTopLevel}
          chats={chats}
          activeChatId={activeChatId}
          onSelectChat={(id) => void handleSelectChat(id)}
          onNewChat={handleNewChat}
          onToggleStar={(id) => void handleToggleStar(id)}
          onOpenSearch={() => setSearchOpen(true)}
          profile={profile}
          userName={currentUser.name}
          health={health}
          reviewQueueCount={reviewQueue?.totalCount ?? 0}
          pendingCount={summary?.pendingCount ?? 0}
          overdueCount={summary?.receivablesSummary.overdueCount ?? 0}
          theme={theme}
          onToggleTheme={handleToggleTheme}
        />
      </div>

      {/* Mobile Claude-Style Slide-Out Sidebar Layer */}
      <div
        className={`fixed inset-y-0 left-0 z-30 w-[276px] transition-opacity duration-200 lg:hidden ${
          mobileDrawerOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <AppSidebar
          activeSection={activeSection}
          onSelectSection={navigateTopLevel}
          chats={chats}
          activeChatId={activeChatId}
          onSelectChat={(id) => void handleSelectChat(id)}
          onNewChat={handleNewChat}
          onToggleStar={(id) => void handleToggleStar(id)}
          onOpenSearch={() => {
            setMobileDrawerOpen(false);
            setSearchOpen(true);
          }}
          profile={profile}
          userName={currentUser.name}
          health={health}
          reviewQueueCount={reviewQueue?.totalCount ?? 0}
          pendingCount={summary?.pendingCount ?? 0}
          overdueCount={summary?.receivablesSummary.overdueCount ?? 0}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onCloseMobile={() => setMobileDrawerOpen(false)}
        />
      </div>

      {/* Main Workspace Stage */}
      <main
        className={`relative z-40 flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-[#F6F5F1] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          mobileDrawerOpen
            ? 'translate-x-[272px] scale-[0.94] rounded-[28px] border border-[#DFD5C2] shadow-2xl lg:translate-x-0 lg:scale-100 lg:rounded-none lg:border-0 lg:shadow-none'
            : ''
        }`}
      >
        {mobileDrawerOpen && (
          <button
            type="button"
            aria-label="Dismiss navigation drawer"
            onClick={() => setMobileDrawerOpen(false)}
            className="absolute inset-0 z-50 bg-transparent lg:hidden"
          />
        )}

        {/* Friendly Offline / Connection Recovery Banner */}
        {errorToast && (
          <div className="z-50 flex items-center justify-between gap-3 border-b border-[#F5C6C3] bg-[#FEF2F2] px-4 py-2 text-xs font-medium text-[#C2352B]">
            <span>{errorToast}</span>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void refreshWorkspace()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#C2352B] px-2.5 py-1 text-[11px] font-semibold text-white"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
              <button type="button" onClick={() => setErrorToast(null)} className="underline">
                Dismiss
              </button>
            </div>
          </div>
        )}

        {statusToast && (
          <div className="z-50 flex items-center justify-between gap-3 border-b border-[#BBF7D0] bg-[#ECFDF5] px-4 py-2 text-xs font-medium text-[#15803D]">
            <span>{statusToast}</span>
            <button type="button" onClick={() => setStatusToast(null)} className="underline">
              Dismiss
            </button>
          </div>
        )}

        <div
          key={activeSection}
          className={`min-h-0 flex-1 overflow-hidden ${
            slideDir === 'right'
              ? 'munim-slide-right'
              : slideDir === 'left'
                ? 'munim-slide-left'
                : ''
          }`}
        >
          {activeSection === 'agent' && (
            <AgentView
              messages={chatMessages}
              loading={askingAgent}
              thoughtSteps={thoughtSteps}
              thoughtRunning={thoughtRunning}
              thoughtDurationMs={thoughtDurationMs}
              clarifyingQuestions={clarifyingQuestions}
              onDismissClarifying={() => setClarifyingQuestions([])}
              dockedEmailDraft={dockedEmailDraft}
              onOpenEmailDraft={(draft) => setDockedEmailDraft(draft)}
              onDismissEmailDraft={() => {
                setDockedEmailDraft(null);
                setLiveReminderDraft(null);
              }}
              savedRuleNotice={savedRuleNotice}
              voiceStatus={voiceStatus}
              voiceDetail={voiceDetail}
              audioLevel={audioLevel}
              voiceId={voiceId}
              onChangeVoiceId={setVoiceId}
              samples={samples}
              analyzing={analyzing}
              onAskText={handleAskText}
              onToggleLiveVoice={handleToggleLiveVoice}
              onStopVoice={handleStopVoice}
              onUploadFiles={handleUploadFiles}
              onOpenFolderScan={() => setFolderModalOpen(true)}
              onRunSample={handleRunSample}
              onNewChat={handleNewChat}
              onOpenSidebarMobile={() => setMobileDrawerOpen(true)}
              onOpenInvoice={handleOpenInvoice}
              onOpenSection={(sec) => navigateWithBack(sec)}
              alerts={alerts}
              onSelectAlert={handleSelectAlert}
              lastAnalyzedInvoice={lastAnalyzedInvoice}
              liveReminderDraft={liveReminderDraft}
              onWorkspaceRefresh={() => void refreshWorkspace()}
              userName={currentUser.name}
              theme={theme}
            />
          )}

          {activeSection === 'queue' && (
            <ReviewQueueView
              queue={reviewQueue}
              onOpenItem={handleOpenQueueItem}
              onDismissItem={async (item) => {
                if (item.kind === 'bank_alert') {
                  await dismissBankAlert(item.targetId);
                  await refreshWorkspace();
                } else if (item.kind === 'bill') {
                  await submitDecision(item.targetId, 'REJECTED', 'Cleared from Review Queue');
                  await refreshWorkspace();
                }
              }}
              onOpenSidebarMobile={() => setMobileDrawerOpen(true)}
              alerts={alerts}
              onSelectAlert={handleSelectAlert}
            />
          )}

          {activeSection === 'dashboard' && (
            <DashboardInsightsView
              summary={summary}
              gmailStatus={gmailStatus}
              onSyncInbox={handleSyncInbox}
              syncingInbox={syncingInbox}
              onOpenSidebarMobile={() => setMobileDrawerOpen(true)}
              alerts={alerts}
              onSelectAlert={handleSelectAlert}
              onOpenQueue={() => navigateWithBack('queue')}
              reviewQueueCount={reviewQueue?.totalCount ?? 0}
              onOpenFolderScan={() => setFolderModalOpen(true)}
              onStartLiveVoice={() => void handleToggleLiveVoice()}
              onAskMunim={handleAskFromAnyView}
              onOpenInvoice={handleOpenInvoice}
              onOpenSection={(sec) => navigateWithBack(sec)}
            />
          )}

          {activeSection === 'documents' && (
            <DocumentsReviewView
              invoices={invoices}
              activeInvoice={activeInvoice}
              onSelectInvoice={(inv) => setActiveInvoice(inv)}
              samples={samples}
              analyzing={analyzing}
              batchProgress={batchProgress}
              submittingDecision={submittingDecision}
              onUploadFiles={handleUploadFiles}
              onImportCsv={handleImportCsv}
              onOpenFolderScan={() => setFolderModalOpen(true)}
              onRunSample={handleRunSample}
              onRunBatchSamples={handleRunBatchSamples}
              onDecision={handleDecision}
              onAskAboutInvoice={(inv) =>
                handleAskFromAnyView(
                  `Verify ${inv.supplierName} bill #${inv.invoiceNumberRaw} (${inv.grandTotalFormatted}) and explain if I should pay or hold.`,
                )
              }
              onOpenSidebarMobile={() => setMobileDrawerOpen(true)}
            />
          )}

          {activeSection === 'receivables' && (
            <ReceivablesView
              summary={summary}
              bankAlerts={gmailStatus?.alerts ?? []}
              onOpenSidebarMobile={() => setMobileDrawerOpen(true)}
              alerts={alerts}
              onSelectAlert={handleSelectAlert}
              onOpenQueue={() => navigateWithBack('queue')}
              reviewQueueCount={reviewQueue?.totalCount ?? 0}
              onAskMunim={handleAskFromAnyView}
              onSummaryUpdated={(s) => setSummary(s)}
              onWorkspaceRefresh={() => void refreshWorkspace()}
            />
          )}

          {activeSection === 'gst' && (
            <GstReportsView
              summary={summary}
              onOpenSidebarMobile={() => setMobileDrawerOpen(true)}
              alerts={alerts}
              onSelectAlert={handleSelectAlert}
              onOpenQueue={() => navigateWithBack('queue')}
              reviewQueueCount={reviewQueue?.totalCount ?? 0}
              onAskMunim={handleAskFromAnyView}
              onSummaryUpdated={(s) => setSummary(s)}
            />
          )}

          {activeSection === 'brain' && (
            <CompanyBrainVendorsView
              summary={summary}
              onOpenSidebarMobile={() => setMobileDrawerOpen(true)}
              alerts={alerts}
              onSelectAlert={handleSelectAlert}
              onOpenQueue={() => navigateWithBack('queue')}
              reviewQueueCount={reviewQueue?.totalCount ?? 0}
              onSummaryUpdated={(s) => setSummary(s)}
              onAskMunim={handleAskFromAnyView}
            />
          )}

          {activeSection === 'history' && (
            <HistoryView
              entries={historyEntries}
              onOpenSidebarMobile={() => setMobileDrawerOpen(true)}
              alerts={alerts}
              onSelectAlert={handleSelectAlert}
              onOpenQueue={() => navigateWithBack('queue')}
              reviewQueueCount={reviewQueue?.totalCount ?? 0}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              user={currentUser}
              profile={profile}
              members={members}
              rules={rules}
              gmailStatus={gmailStatus}
              onGmailStatusChanged={(next) => setGmailStatus(next)}
              onProfileSaved={(nextProfile, nextSummary) => {
                setProfile(nextProfile);
                setVoiceId(nextProfile.defaultVoiceId || 'en-in-advisor-3');
                setSummary(nextSummary);
                void refreshWorkspace();
              }}
              onMembersChanged={(nextMembers) => setMembers(nextMembers)}
              onWorkspaceRefresh={() => void refreshWorkspace()}
              onResetDemo={handleResetDemo}
              resetting={resetting}
              onLogout={handleLogout}
              onOpenSidebarMobile={() => setMobileDrawerOpen(true)}
              theme={theme}
              onToggleTheme={handleToggleTheme}
            />
          )}
        </div>

        {/* Mobile Flush Claude-Style Bottom Icon Bar w/ Sideways Sliding Active Pill (<1024px) */}
        {(() => {
          const dockTabs = [
            { id: 'agent' as const, label: 'Advisor', icon: MessageSquareText, badge: 0 },
            { id: 'dashboard' as const, label: 'Overview', icon: LayoutDashboard, badge: 0 },
            {
              id: 'documents' as const,
              label: 'Bills',
              icon: FileCheck2,
              badge: summary?.pendingCount ?? 0,
            },
            {
              id: 'receivables' as const,
              label: 'Dues',
              icon: ReceiptIndianRupee,
              badge: summary?.receivablesSummary.overdueCount ?? 0,
            },
          ];
          const activeDockIdx = dockTabs.findIndex((t) => t.id === activeSection);
          const indicatorIdx = activeDockIdx >= 0 ? activeDockIdx : 4;
          return (
            <nav
              aria-label="Mobile navigation"
              className="fixed inset-x-0 bottom-0 z-30 border-t border-[#111714]/[0.07] bg-[#F6F5F1]/94 backdrop-blur-xl lg:hidden"
              style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
            >
              <div className="relative mx-auto grid h-[60px] max-w-lg grid-cols-5 items-center px-2">
                {/* Single smoothly gliding horizontal active pill */}
                <div
                  aria-hidden="true"
                  className="munim-nav-pill pointer-events-none absolute inset-y-0 left-2 right-2 flex items-center"
                >
                  <div
                    className="munim-nav-pill flex w-1/5 items-center justify-center"
                    style={{
                      transform: `translateX(${indicatorIdx * 100}%)`,
                      opacity: 1,
                    }}
                  >
                    <div className="h-10 w-[56px] rounded-full bg-[#E6E3DB] shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]" />
                  </div>
                </div>

                {dockTabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeSection === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => navigateTopLevel(tab.id)}
                      aria-label={tab.label}
                      className="munim-press relative z-10 flex h-full items-center justify-center"
                    >
                      <Icon
                        className={`h-[21px] w-[21px] transition-colors duration-200 ${
                          active ? 'text-[#0F3321]' : 'text-[#6F7570]'
                        }`}
                        strokeWidth={active ? 2.25 : 1.75}
                      />
                      {tab.badge > 0 && !active && (
                        <span className="font-num absolute right-[24%] top-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#0F3321] px-1 text-[9px] font-bold text-[#F5EFE6] ring-2 ring-[#F6F5F1]">
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  aria-label="Open full navigation menu"
                  className="munim-press relative z-10 flex h-full items-center justify-center"
                >
                  <Menu
                    className={`h-[21px] w-[21px] transition-colors duration-200 ${
                      activeDockIdx < 0 ? 'text-[#0F3321]' : 'text-[#6F7570]'
                    }`}
                    strokeWidth={activeDockIdx < 0 ? 2.25 : 1.75}
                  />
                  {(reviewQueue?.totalCount ?? 0) > 0 && activeDockIdx >= 0 && (
                    <span className="absolute right-[28%] top-3 h-2 w-2 rounded-full bg-[#C2352B] ring-2 ring-[#F6F5F1]" />
                  )}
                </button>
              </div>
            </nav>
          );
        })()}

        <GlobalSearchModal
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          onSelectBill={handleOpenInvoice}
          onSelectChat={(id) => void handleSelectChat(id)}
          onOpenSection={(sec) => navigateWithBack(sec)}
          onQuickAsk={handleAskFromAnyView}
        />

        <FolderGapFillerModal
          open={folderModalOpen}
          onClose={() => setFolderModalOpen(false)}
          onCompleted={(res: BatchScanResponse) => {
            setSummary(res.summary);
            setStatusToast(
              `Folder scanned: ${res.importedCount} financial imported, ${res.ignoredNonFinancialCount} non-financial skipped (0 tokens).`,
            );
            window.setTimeout(() => setStatusToast(null), 5000);
            void refreshWorkspace();
          }}
        />

        {(voiceStatus === 'connecting' || voiceStatus === 'listening' || voiceStatus === 'speaking') && (
          <GeminiLiveOverlay
            theme={theme}
            voiceLabel={VOICE_OPTIONS.find((v) => v.id === voiceId)?.shortLabel ?? 'Kabir'}
            voiceStatus={voiceStatus}
            voiceDetail={voiceDetail}
            audioLevel={audioLevel}
            videoMode={liveVideoMode}
            videoStream={liveVideoStream}
            liveVerifiedInvoice={liveVerifiedInvoice}
            liveReminderDraft={liveReminderDraft}
            onWorkspaceRefresh={() => void refreshWorkspace()}
            recentMessages={chatMessages}
            onStartCamera={async () => {
              await voiceCtrlRef.current?.startCamera();
            }}
            onFlipCamera={async () => {
              await voiceCtrlRef.current?.flipCamera();
            }}
            onStartScreenShare={async () => {
              await voiceCtrlRef.current?.startScreenShare();
            }}
            onStopVideo={() => {
              voiceCtrlRef.current?.stopVideo();
            }}
            onToggleMute={(m) => {
              voiceCtrlRef.current?.setMuted(m);
            }}
            onCheckFrameNow={async () => {
              await voiceCtrlRef.current?.triggerManualFrameVerify();
            }}
            onDecision={async (invId, decision) => {
              const res = await submitDecision(invId, decision);
              setLiveVerifiedInvoice(res.invoice);
              setActiveInvoice(res.invoice);
              await refreshWorkspace();
            }}
            onDismissVerifiedCard={() => setLiveVerifiedInvoice(null)}
            onInterrupt={() => voiceCtrlRef.current?.interrupt()}
            onEndCall={async () => {
              setLiveVerifiedInvoice(null);
              await handleStopVoice();
            }}
          />
        )}
      </main>
    </div>
  );
}
