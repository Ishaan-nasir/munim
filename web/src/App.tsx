/**
 * Feature: Munim Unified Voice-First Co-Pilot Workspace (`web/src/App.tsx`)
 * Use Cases:
 * - Opens directly on the ultra-clean Munim Voice & Chat Agent UI (`AgentView`) with sweeping
 *   pulsating Forest Green dotted halftone floor.
 * - Provides a Claude-inspired Warm Beige push-over mobile drawer (<1024px) & docked Metior-grade
 *   desktop sidebar (>=1024px) housing persistent Starred/Recent chats + all 6 views:
 *   Chats, Dashboard & Insights, Documents & Review, Receivables, GST & Reports, Company Brain.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AgentView } from './components/AgentView';
import { AppSidebar, type NavSection } from './components/AppSidebar';
import { CompanyBrainVendorsView } from './components/CompanyBrainVendorsView';
import { DashboardInsightsView } from './components/DashboardInsightsView';
import { DocumentsReviewView } from './components/DocumentsReviewView';
import { GstReportsView } from './components/GstReportsView';
import { ReceivablesView } from './components/ReceivablesView';
import {
  analyzeBill,
  askAdvisor,
  fetchAdvisorSummary,
  fetchChatById,
  fetchChats,
  fetchHealth,
  fetchInvoices,
  fetchSamples,
  type ChatSummaryItem,
  type HealthResponse,
  type InvoiceRecord,
  type PaymentReminderDraft,
  type SampleBill,
  saveVoiceTranscript,
  seedDemoBaseline,
  type StoredChatMessage,
  submitDecision,
  toggleStarChat,
  type WorkspaceSummary,
} from './lib/api';
import { type LiveVoiceStatus, MunimVoiceController } from './lib/live-voice';

export function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('agent');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [samples, setSamples] = useState<SampleBill[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [activeInvoice, setActiveInvoice] = useState<InvoiceRecord | null>(null);
  const [summary, setSummary] = useState<WorkspaceSummary | null>(null);

  const [chats, setChats] = useState<ChatSummaryItem[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<StoredChatMessage[]>([]);
  const [askingAgent, setAskingAgent] = useState(false);

  const [voiceId, setVoiceId] = useState('en-in-advisor-3');
  const [voiceStatus, setVoiceStatus] = useState<LiveVoiceStatus>('idle');
  const [voiceDetail, setVoiceDetail] = useState<string | undefined>(undefined);
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveReminderDraft, setLiveReminderDraft] = useState<PaymentReminderDraft | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [submittingDecision, setSubmittingDecision] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [lastAnalyzedInvoice, setLastAnalyzedInvoice] = useState<InvoiceRecord | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);

  const voiceCtrlRef = useRef<MunimVoiceController | null>(null);
  const activeChatIdRef = useRef<string | null>(null);

  const refreshWorkspace = useCallback(async () => {
    try {
      const [h, s, invs, sum, ch] = await Promise.all([
        fetchHealth(),
        fetchSamples(),
        fetchInvoices(30),
        fetchAdvisorSummary(),
        fetchChats(),
      ]);
      setHealth(h);
      setSamples(s.samples);
      setInvoices(invs.items);
      setSummary(sum);
      setChats(ch.items);
      setActiveInvoice((prev) => {
        if (prev) {
          const found = invs.items.find((i) => i.id === prev.id);
          if (found) return found;
        }
        return invs.items[0] ?? null;
      });
    } catch (err) {
      setErrorToast(err instanceof Error ? err.message : 'Failed to connect to Munim API.');
    }
  }, []);

  useEffect(() => {
    void refreshWorkspace();
  }, [refreshWorkspace]);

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

  const handleAskText = async (question: string) => {
    setErrorToast(null);
    setLiveReminderDraft(null);
    const optimisticMsg: StoredChatMessage = {
      id: `opt_${Date.now()}`,
      role: 'user',
      text: question,
      ts: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, optimisticMsg]);
    setAskingAgent(true);

    try {
      const ans = await askAdvisor(question, {
        ...(activeInvoice ? { activeInvoiceId: activeInvoice.id } : {}),
        ...(activeChatId ? { chatId: activeChatId } : {}),
      });
      if (ans.chatId) {
        activeChatIdRef.current = ans.chatId;
        setActiveChatId(ans.chatId);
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
    setActiveSection('agent');
    setLiveReminderDraft(null);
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
    setActiveSection('agent');
    activeChatIdRef.current = null;
    setActiveChatId(null);
    setChatMessages([]);
    setLiveReminderDraft(null);
    setLastAnalyzedInvoice(null);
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
    setActiveSection('documents');
    setMobileDrawerOpen(false);
  };

  const handleAskFromAnyView = (question: string) => {
    setActiveSection('agent');
    setMobileDrawerOpen(false);
    void handleAskText(question);
  };

  return (
    <div className="relative flex h-[100dvh] w-screen overflow-hidden bg-[#F1ECE2] text-[#161B17]">
      {/* Desktop Permanent Left Sidebar (Metior / Claude Ergonomics) */}
      <div className="hidden h-full w-[264px] shrink-0 border-r border-[#E2D9C7] lg:block">
        <AppSidebar
          activeSection={activeSection}
          onSelectSection={(sec) => setActiveSection(sec)}
          chats={chats}
          activeChatId={activeChatId}
          onSelectChat={(id) => void handleSelectChat(id)}
          onNewChat={handleNewChat}
          onToggleStar={(id) => void handleToggleStar(id)}
          onResetDemo={() => void handleResetDemo()}
          resetting={resetting}
          health={health}
          pendingCount={summary?.pendingCount ?? 0}
          overdueCount={summary?.receivablesSummary.overdueCount ?? 0}
        />
      </div>

      {/* Mobile Claude-Style Slide-Out Sidebar Layer Underlay */}
      <div
        className={`fixed inset-y-0 left-0 z-30 w-[276px] transition-opacity duration-200 lg:hidden ${
          mobileDrawerOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <AppSidebar
          activeSection={activeSection}
          onSelectSection={(sec) => {
            setActiveSection(sec);
            setMobileDrawerOpen(false);
          }}
          chats={chats}
          activeChatId={activeChatId}
          onSelectChat={(id) => void handleSelectChat(id)}
          onNewChat={handleNewChat}
          onToggleStar={(id) => void handleToggleStar(id)}
          onResetDemo={() => void handleResetDemo()}
          resetting={resetting}
          health={health}
          pendingCount={summary?.pendingCount ?? 0}
          overdueCount={summary?.receivablesSummary.overdueCount ?? 0}
          onCloseMobile={() => setMobileDrawerOpen(false)}
        />
      </div>

      {/* Main Workspace Stage (smoothly pushes right & rounds on mobile drawer open, like Claude app) */}
      <main
        className={`relative z-40 flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-[#F5EFE6] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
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

        {errorToast && (
          <div className="z-50 flex items-center justify-between border-b border-[#F5C6C3] bg-[#FEF2F2] px-4 py-2 text-xs font-medium text-[#C2352B]">
            <span>{errorToast}</span>
            <button type="button" onClick={() => setErrorToast(null)} className="underline">
              Dismiss
            </button>
          </div>
        )}

        {activeSection === 'agent' && (
          <AgentView
            messages={chatMessages}
            loading={askingAgent}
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
            onRunSample={handleRunSample}
            onNewChat={handleNewChat}
            onOpenSidebarMobile={() => setMobileDrawerOpen(true)}
            onOpenInvoice={handleOpenInvoice}
            onOpenSection={(sec) => setActiveSection(sec)}
            lastAnalyzedInvoice={lastAnalyzedInvoice}
            liveReminderDraft={liveReminderDraft}
            onWorkspaceRefresh={() => void refreshWorkspace()}
          />
        )}

        {activeSection === 'dashboard' && (
          <DashboardInsightsView
            summary={summary}
            onOpenSidebarMobile={() => setMobileDrawerOpen(true)}
            onAskMunim={handleAskFromAnyView}
            onOpenInvoice={handleOpenInvoice}
            onOpenSection={(sec) => setActiveSection(sec)}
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
            onOpenSidebarMobile={() => setMobileDrawerOpen(true)}
            onAskMunim={handleAskFromAnyView}
            onSummaryUpdated={(s) => setSummary(s)}
            onWorkspaceRefresh={() => void refreshWorkspace()}
          />
        )}

        {activeSection === 'gst' && (
          <GstReportsView
            summary={summary}
            onOpenSidebarMobile={() => setMobileDrawerOpen(true)}
            onAskMunim={handleAskFromAnyView}
            onSummaryUpdated={(s) => setSummary(s)}
          />
        )}

        {activeSection === 'brain' && (
          <CompanyBrainVendorsView
            summary={summary}
            onOpenSidebarMobile={() => setMobileDrawerOpen(true)}
            onSummaryUpdated={(s) => setSummary(s)}
            onAskMunim={handleAskFromAnyView}
          />
        )}
      </main>
    </div>
  );
}
