/**
 * Feature: Typed Frontend REST API Client (`web/src/lib/api.ts`)
 * Use Cases:
 * - Connects Munim's Agent, Dashboard, Documents, Receivables, GST, and Brain views to the
 *   Express backend with `X-Munim-Client: web-v1` anti-CSRF headers and per-tab demo workspace.
 */

export interface CheckResult {
  check: string;
  pass: boolean;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  detail: string;
  skipped?: boolean;
  meta?: Record<string, string | number | boolean>;
}

export interface RiskVerdict {
  tier: 'LOW' | 'MEDIUM' | 'HIGH';
  score: number;
  failedHighCount: number;
  failedMediumCount: number;
  summary: string;
}

export interface TriageResult {
  mode: 'decisions_api' | 'fallback_skipped';
  docType: string;
  docTypeConfidence: number;
  legibilityScore: number;
  isHandwritten: boolean;
  injectionOrTamperProb: number;
}

export interface ExtractedLineItem {
  description: string;
  hsnSac?: string;
  qty?: string;
  rate?: string;
  taxRatePct?: string;
  taxableValue?: string;
}

export interface FinancialExposure {
  duplicateExposurePaise: number;
  duplicateExposureFormatted: string;
  blockedItcPaise: number;
  blockedItcFormatted: string;
  overchargePaise: number;
  overchargeFormatted: string;
  totalAtRiskPaise: number;
  totalAtRiskFormatted: string;
  eligibleItcPaise: number;
  eligibleItcFormatted: string;
}

export interface InvoiceRecord {
  id: string;
  workspaceId: string;
  sourceLabel: string;
  contentSha256: string;
  duplicateKey: string;
  docFamily: 'gst_tax_invoice' | 'kacha_bill' | 'credit_note' | 'debit_note' | 'purchase_order';
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'VOIDED';
  supplierName: string;
  supplierGstin: string;
  buyerGstin: string;
  invoiceNumberRaw: string;
  invoiceNumberNorm: string;
  invoiceDate: string;
  grandTotalPaise: number;
  grandTotalFormatted: string;
  extracted: {
    documentTitle?: string;
    supplierName: string;
    supplierGstin?: string;
    buyerName?: string;
    buyerGstin?: string;
    invoiceNumber: string;
    invoiceDate?: string;
    placeOfSupply?: string;
    lineItems: ExtractedLineItem[];
    subtotalTaxableValue: string;
    gstRatePct?: string;
    cgstAmount?: string;
    sgstAmount?: string;
    igstAmount?: string;
    taxTotal?: string;
    roundOff?: string;
    grandTotal: string;
    amountInWords?: string;
  };
  triage: TriageResult;
  extractionMeta: {
    modelUsed: string;
    escalated: boolean;
    durationMs: number;
  };
  checks: CheckResult[];
  verdict: RiskVerdict;
  exposure?: FinancialExposure;
  explanation: {
    hi: string;
    en: string;
    source: 'llm_verified' | 'deterministic_fallback';
    numeralGuardOk?: boolean;
    modelUsed?: string;
  };
  decisionNote?: string;
  decidedAt?: string;
  createdAt: string;
}

export interface SampleBill {
  id: string;
  title: string;
  label?: string;
  tag: string;
  filename: string;
  expectedVerdict: 'LOW' | 'MEDIUM' | 'HIGH';
  expectedFailures: string[];
  previewUrl: string;
}

export interface HealthResponse {
  ok: boolean;
  service: string;
  storeMode: 'firestore' | 'memory-file';
  storeDetail: string;
  geminiConfigured: boolean;
  models: {
    decision: string;
    fast: string;
    reasoning: string;
    fallback: string;
    live: string;
    transcribe: string;
    tts: string;
  };
}

export interface SupplierLedgerSummary {
  name: string;
  gstins: string[];
  hasGstinConflict: boolean;
  billCount: number;
  approvedCount: number;
  flaggedCount: number;
  totalApprovedPaise: number;
  totalApprovedFormatted: string;
  averageApprovedPaise: number;
  averageApprovedFormatted: string;
  lastInvoiceDate: string;
  lastVerdictTier: 'LOW' | 'MEDIUM' | 'HIGH';
  watchlist: boolean;
}

export interface ReceivableRecord {
  id: string;
  workspaceId: string;
  partyName: string;
  partyGstin: string;
  contactName: string;
  email: string;
  phone: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  amountPaise: number;
  amountFormatted: string;
  status: 'OVERDUE' | 'UNPAID' | 'PAID';
  daysOverdue: number;
  paidAt?: string;
  lastRemindedAt?: string;
  statutory: {
    principalFormatted: string;
    daysOverdue: number;
    statutoryInterestPaise: number;
    statutoryInterestFormatted: string;
    trappedGstPaise: number;
    trappedGstFormatted: string;
  };
}

export interface GstFilingRecord {
  id: string;
  returnType: 'GSTR-1' | 'GSTR-3B';
  periodLabel: string;
  periodCode: string;
  dueDate: string;
  status: 'FILED' | 'DUE_SOON' | 'OVERDUE' | 'UPCOMING';
  outputTaxPaise: number;
  outputTaxFormatted: string;
  arn?: string;
  filedAt?: string;
}

export interface GstItcCandidateRow {
  invoiceId: string;
  supplierName: string;
  invoiceNumber: string;
  grandTotalFormatted: string;
  taxAmountFormatted: string;
  verdictTier: 'LOW' | 'MEDIUM' | 'HIGH';
  defaultEligible: boolean;
  effectiveDecision: 'KEEP' | 'REVERSE';
  reason: string;
}

export interface BrainFact {
  id: string;
  workspaceId: string;
  text: string;
  category: 'rule' | 'udyam' | 'ca' | 'vendor' | 'general';
  createdAt: string;
}

export interface WorkspaceSummary {
  totalBills: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  highRiskPendingCount: number;
  savedByMunimFormatted: string;
  pendingPayablesFormatted: string;
  pendingSafeFormatted: string;
  pendingHoldFormatted: string;
  approvedPaidFormatted: string;
  eligibleItcFormatted: string;
  blockedItcFormatted: string;
  totalAtRiskFormatted: string;
  suppliers: SupplierLedgerSummary[];
  receivablesSummary: {
    totalCount: number;
    overdueCount: number;
    unpaidCount: number;
    paidCount: number;
    overdueTotalFormatted: string;
    unpaidTotalFormatted: string;
    collectedTotalFormatted: string;
    totalMsmeInterestFormatted: string;
    totalTrappedGstFormatted: string;
    items: ReceivableRecord[];
  };
  gstFilingsSummary: {
    outputGstFormatted: string;
    eligibleItcFormatted: string;
    blockedItcFormatted: string;
    netGstPayableFormatted: string;
    nextDueLabel: string;
    gstr1Status: string;
    gstr3bStatus: string;
    itcCandidates: GstItcCandidateRow[];
    filings: GstFilingRecord[];
  };
  insights: {
    openingCashFormatted: string;
    monthlyBurnFormatted: string;
    runwayWeeks: number;
    lowestForecastWeek: { week: number; label: string; balanceFormatted: string };
    totalMsmeInterestFormatted: string;
    totalTrappedGstFormatted: string;
    forecast13Weeks: Array<{
      week: number;
      label: string;
      likelyPaise: number;
      cautiousPaise: number;
      onTimePaise: number;
      likelyFormatted: string;
    }>;
    spendByCategory: Array<{
      category: string;
      amountPaise: number;
      amountFormatted: string;
      sharePct: number;
    }>;
    recurringPayees: Array<{
      id: string;
      name: string;
      category: string;
      amountFormatted: string;
      cadence: string;
    }>;
    payFirstQueue: Array<{
      invoiceId: string;
      supplierName: string;
      invoiceNumber: string;
      amountFormatted: string;
      verdictTier: 'LOW' | 'MEDIUM' | 'HIGH';
      action: 'PAY_FIRST' | 'REVIEW_CEILING' | 'HOLD_RISK';
      reason: string;
    }>;
  };
  brainFacts: BrainFact[];
  itcDecisions: Record<string, 'KEEP' | 'REVERSE'>;
  treeStats: {
    mode: string;
    totalNodes: number;
    payablesNodes: number;
    receivablesNodes: number;
    gstFilingNodes: number;
    companyBrainNodes: number;
    pastChatNodes: number;
    partiesIndexed: number;
    samplePaths: string[];
  };
}

export interface AdvisorCitation {
  invoiceId: string;
  branch: 'payables' | 'receivables' | 'gst_filings' | 'company_brain' | 'past_chats';
  treePath: string;
  invoiceNumber: string;
  supplierName: string;
  invoiceDate: string;
  status: string;
  verdictTier: 'LOW' | 'MEDIUM' | 'HIGH';
  grandTotalFormatted: string;
  reason: string;
}

export interface PaymentReminderDraft {
  receivableId: string;
  partyName: string;
  contactName: string;
  toEmail: string;
  phone: string;
  invoiceNumber: string;
  dueDate: string;
  daysOverdue: number;
  amountFormatted: string;
  msmeInterestFormatted: string;
  tone: 'friendly' | 'firm' | 'final';
  subject: string;
  emailBody: string;
  whatsappText: string;
  mailtoUrl: string;
  whatsappUrl: string;
  lastRemindedAt?: string;
}

export interface ClarifyingQuestion {
  question: string;
  stepLabel?: string;
  options: Array<{ label: string; prompt: string }>;
}

export interface AdvisorStepEvent {
  label: string;
  detail?: string;
}

export interface AdvisorAnswer {
  question: string;
  answer: string;
  citations: AdvisorCitation[];
  figures: Array<{ label: string; value: string }>;
  askNext: string[];
  searchedBillCount: number;
  totalWorkspaceBills: number;
  treeNodesWalked: number;
  reminderDraft?: PaymentReminderDraft;
  savedBrainFact?: BrainFact;
  clarifyingQuestion?: ClarifyingQuestion;
  clarifyingQuestions?: ClarifyingQuestion[];
  modelUsed: string;
  source: 'gemini_grounded' | 'deterministic_fallback';
  toolUsed: string;
  chatId?: string;
  chatTitle?: string;
  chatStarred?: boolean;
}

export interface ChatSummaryItem {
  id: string;
  title: string;
  starred: boolean;
  summaryNote: string;
  messageCount: number;
  updatedAt: string;
}

export interface StoredChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  ts: string;
  toolUsed?: string;
  modelUsed?: string;
  source?: string;
  citations?: AdvisorCitation[];
  figures?: Array<{ label: string; value: string }>;
  askNext?: string[];
  reminderDraft?: PaymentReminderDraft;
  invoiceId?: string;
}

export interface ChatSessionDetail {
  id: string;
  title: string;
  starred: boolean;
  summaryNote: string;
  messages: StoredChatMessage[];
  updatedAt: string;
}

const WORKSPACE_STORAGE_KEY = 'munim_demo_workspace_id';

export function getWorkspaceId(): string {
  try {
    const url = new URL(window.location.href);
    const qp = url.searchParams.get('ws');
    if (qp && /^[a-zA-Z0-9_-]{3,48}$/.test(qp)) {
      localStorage.setItem(WORKSPACE_STORAGE_KEY, qp);
      return qp;
    }
    const saved = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (saved && /^[a-zA-Z0-9_-]{3,48}$/.test(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage access failures in strict embeds
  }
  return 'demo-smb-01';
}

function baseHeaders(isJson = false): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Munim-Client': 'web-v1',
    'X-Demo-Workspace': getWorkspaceId(),
  };
  if (isJson) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

export class NetworkOfflineError extends Error {
  constructor(message = 'Unable to reach Munim right now. Check your connection and try again.') {
    super(message);
    this.name = 'NetworkOfflineError';
  }
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: 'owner' | 'accountant' | 'ca' | 'staff';
  workspaceId: string;
}

export interface BusinessProfile {
  workspaceId: string;
  businessName: string;
  legalName: string;
  gstin: string;
  pan: string;
  homeStateCode: string;
  financialYear: string;
  filingFrequency: 'MONTHLY' | 'QRMP';
  msmeUdyamNumber: string;
  openingCashPaise: number;
  defaultLanguage: 'hinglish' | 'en' | 'hi';
  defaultVoiceId: string;
  caEmail: string;
  alertPreferences: {
    highRiskBills: boolean;
    gstDueReminders: boolean;
    overdueReceivables: boolean;
  };
  onboardingCompleted?: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface WorkspaceMember {
  id: string;
  workspaceId: string;
  name: string;
  email: string;
  role: 'owner' | 'accountant' | 'ca' | 'staff';
  status: 'active' | 'invited';
  invitedBy: string;
  createdAt: string;
}

export interface ComplianceRulePack {
  ruleKey: string;
  title: string;
  effectiveFrom: string;
  effectiveTo?: string;
  status: string;
  value: string;
}

export interface AuthMeResponse {
  authenticated: boolean;
  user?: PublicUser;
  workspaceId?: string;
  profile?: BusinessProfile;
  members?: WorkspaceMember[];
}

export interface ReviewQueueItem {
  id: string;
  kind: 'bill' | 'receivable' | 'gst' | 'bank_alert';
  title: string;
  subtitle: string;
  amountFormatted: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  targetId: string;
  actionLabel: string;
}

export interface ReviewQueueResponse {
  totalCount: number;
  pendingBillsCount: number;
  overdueReceivablesCount: number;
  urgentFilingsCount: number;
  bankAlertsCount?: number;
  items: ReviewQueueItem[];
}

export interface BankAccountDigitConfig {
  id: string;
  workspaceId: string;
  bankName: string;
  accountKind: 'bank' | 'card';
  last4: string;
  label: string;
  createdAt: string;
}

export interface BankAlertRecord {
  id: string;
  workspaceId: string;
  sourceMessageId: string;
  bankName: string;
  last4: string;
  accountKind: 'bank' | 'card';
  side: 'DEBIT' | 'CREDIT';
  amountPaise: number;
  amountFormatted: string;
  counterparty: string;
  referenceUtr: string;
  txnDate: string;
  spfDkimVerified: boolean;
  matchedInvoiceId?: string;
  matchedInvoiceNumber?: string;
  matchedReceivableId?: string;
  matchedReceivableNumber?: string;
  status: 'UNMATCHED' | 'MATCHED_PENDING_CONFIRM' | 'CONFIRMED' | 'DISMISSED';
  rawSubject: string;
  createdAt: string;
}

export interface GmailSyncSummary {
  mode: 'oauth_gmail' | 'business_inbox_sync';
  messagesScanned: number;
  attachmentsImported: number;
  bankAlertsParsed: number;
  debitConflictsFound: number;
  creditMatchesFound: number;
  rejectedSecurityCount: number;
  syncedAt: string;
}

export interface GmailStatusResponse {
  oauthConfigured: boolean;
  connection: {
    status: 'disconnected' | 'pending' | 'connected' | 'reauth_required';
    connectedEmail: string | null;
    lastSyncAt: string | null;
    lastSyncSummary: GmailSyncSummary | null;
  };
  bankAccounts: BankAccountDigitConfig[];
  alerts: BankAlertRecord[];
  pendingCreditMatchesCount: number;
  bankPaidConflictsCount: number;
}

export interface BatchScanItemResult {
  filename: string;
  category: string;
  status: 'IMPORTED' | 'FLAGGED' | 'IGNORED' | 'SKIPPED' | 'ERROR';
  modelUsed: string;
  summary: string;
}

export interface BatchScanResponse {
  ok: boolean;
  totalScanned: number;
  ignoredNonFinancialCount: number;
  importedCount: number;
  flaggedCount: number;
  gapsFilled: string[];
  items: BatchScanItemResult[];
  summary: WorkspaceSummary;
}

export interface HistoryTimelineEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  actorLabel: string;
  createdAt: string;
}

export interface WorkspaceAlertItem {
  id: string;
  category: 'bill' | 'gst' | 'receivable';
  severity: 'HIGH' | 'MEDIUM';
  title: string;
  detail: string;
  targetSection: 'documents' | 'gst' | 'receivables';
  targetId?: string;
}

export interface WorkspaceSearchResponse {
  bills: Array<{
    id: string;
    supplierName: string;
    invoiceNumber: string;
    amountFormatted: string;
    status: string;
    tier: string;
  }>;
  bankAlerts?: Array<{
    id: string;
    bankName: string;
    last4: string;
    side: 'DEBIT' | 'CREDIT';
    counterparty: string;
    amountFormatted: string;
    referenceUtr: string;
    status: string;
  }>;
  reviewQueue?: Array<{
    id: string;
    kind: 'bill' | 'bank_alert';
    title: string;
    subtitle: string;
    amountFormatted: string;
    targetId: string;
  }>;
  receivables: ReceivableRecord[];
  filings: GstFilingRecord[];
  brain: BrainFact[];
  chats: Array<{ id: string; title: string; summaryNote: string; updatedAt: string }>;
}

async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, { credentials: 'same-origin', ...init });
  } catch {
    throw new NetworkOfflineError();
  }
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const payload = (await res.json().catch(() => ({}))) as {
    error?: { code?: string; message?: string };
  };
  if (!res.ok) {
    if (res.status >= 502 && !payload.error?.message) {
      throw new NetworkOfflineError('Server temporarily unreachable. Please retry in a moment.');
    }
    throw new Error(payload.error?.message || `Request failed (${res.status})`);
  }
  return payload as T;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await apiFetch('/api/health', { headers: baseHeaders() });
  return parseJsonOrThrow<HealthResponse>(res);
}

export async function fetchSamples(): Promise<{ samples: SampleBill[] }> {
  const res = await apiFetch('/api/samples', { headers: baseHeaders() });
  return parseJsonOrThrow<{ samples: SampleBill[] }>(res);
}

export async function fetchInvoices(limit = 25): Promise<{ items: InvoiceRecord[]; mode: string }> {
  const res = await apiFetch(`/api/invoices?limit=${limit}`, { headers: baseHeaders() });
  return parseJsonOrThrow<{ items: InvoiceRecord[]; mode: string }>(res);
}

export async function fetchAdvisorSummary(): Promise<WorkspaceSummary> {
  const res = await apiFetch('/api/advisor/summary', { headers: baseHeaders() });
  return parseJsonOrThrow<WorkspaceSummary>(res);
}

export async function askAdvisor(
  question: string,
  options?: { activeInvoiceId?: string; chatId?: string },
): Promise<AdvisorAnswer> {
  const res = await apiFetch('/api/advisor/ask', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify({
      question,
      ...(options?.activeInvoiceId ? { activeInvoiceId: options.activeInvoiceId } : {}),
      ...(options?.chatId ? { chatId: options.chatId } : {}),
    }),
  });
  return parseJsonOrThrow<AdvisorAnswer>(res);
}

export async function askAdvisorStream(
  question: string,
  options?: {
    activeInvoiceId?: string;
    chatId?: string;
    onStep?: (step: AdvisorStepEvent) => void;
  },
): Promise<AdvisorAnswer> {
  const res = await apiFetch('/api/advisor/ask-stream', {
    method: 'POST',
    headers: { ...baseHeaders(true), Accept: 'text/event-stream' },
    body: JSON.stringify({
      question,
      ...(options?.activeInvoiceId ? { activeInvoiceId: options.activeInvoiceId } : {}),
      ...(options?.chatId ? { chatId: options.chatId } : {}),
    }),
  });

  if (!res.ok || !res.body) {
    return askAdvisor(question, {
      activeInvoiceId: options?.activeInvoiceId,
      chatId: options?.chatId,
    });
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalAnswer: AdvisorAnswer | null = null;
  let streamError: string | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sep = buffer.indexOf('\n\n');
    while (sep !== -1) {
      const chunk = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      let eventName = 'message';
      let dataRaw = '';
      for (const line of chunk.split('\n')) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataRaw += line.slice(5).trim();
      }
      if (dataRaw) {
        try {
          const parsed = JSON.parse(dataRaw) as unknown;
          if (eventName === 'step') {
            options?.onStep?.(parsed as AdvisorStepEvent);
          } else if (eventName === 'done') {
            finalAnswer = parsed as AdvisorAnswer;
          } else if (eventName === 'error') {
            streamError = (parsed as { message?: string }).message || 'Advisor query failed.';
          }
        } catch {
          // Ignore malformed SSE frame
        }
      }
      sep = buffer.indexOf('\n\n');
    }
  }

  if (finalAnswer) return finalAnswer;
  if (streamError) throw new Error(streamError);
  throw new Error('Advisor stream ended unexpectedly.');
}

export async function transcribeDictationAudio(audioBlob: Blob): Promise<{
  ok: boolean;
  transcript: string;
}> {
  const form = new FormData();
  form.append('audio', audioBlob, 'dictation.webm');
  const res = await apiFetch('/api/voice/transcribe', {
    method: 'POST',
    headers: baseHeaders(false),
    body: form,
  });
  return parseJsonOrThrow(res);
}

export async function queueDelayedAction(input: {
  kind: 'send_reminder' | 'confirm_bank_alert' | 'mark_receivable_paid' | 'approve_bill';
  targetId: string;
  delayMs?: number;
  payload?: {
    channel?: 'email' | 'whatsapp' | 'copy';
    subject?: string;
    toEmail?: string;
    body?: string;
    label?: string;
  };
}): Promise<{
  ok: boolean;
  actionId: string;
  status: 'QUEUED' | 'DISPATCHED' | 'CANCELLED' | 'FAILED';
  executeAtIso: string;
  delayMs: number;
}> {
  const res = await apiFetch('/api/advisor/actions/queue', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow(res);
}

export async function undoDelayedAction(actionId: string): Promise<{
  ok: boolean;
  actionId: string;
  status: 'CANCELLED';
}> {
  const res = await apiFetch(`/api/advisor/actions/${encodeURIComponent(actionId)}/undo`, {
    method: 'POST',
    headers: baseHeaders(true),
    body: '{}',
  });
  return parseJsonOrThrow(res);
}

export async function getDelayedActionStatus(actionId: string): Promise<{
  actionId: string;
  kind: string;
  status: 'QUEUED' | 'DISPATCHED' | 'CANCELLED' | 'FAILED';
  executeAtIso: string;
  dispatchedAtIso?: string;
  error?: string;
}> {
  const res = await apiFetch(`/api/advisor/actions/${encodeURIComponent(actionId)}`, {
    headers: baseHeaders(),
  });
  return parseJsonOrThrow(res);
}

export async function fetchChats(): Promise<{ items: ChatSummaryItem[] }> {
  const res = await apiFetch('/api/advisor/chats', { headers: baseHeaders() });
  return parseJsonOrThrow<{ items: ChatSummaryItem[] }>(res);
}

export async function createNewChat(title?: string): Promise<{ chat: ChatSessionDetail }> {
  const res = await apiFetch('/api/advisor/chats', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify(title ? { title } : {}),
  });
  return parseJsonOrThrow<{ chat: ChatSessionDetail }>(res);
}

export async function fetchChatById(chatId: string): Promise<{ chat: ChatSessionDetail }> {
  const res = await apiFetch(`/api/advisor/chats/${encodeURIComponent(chatId)}`, {
    headers: baseHeaders(),
  });
  return parseJsonOrThrow<{ chat: ChatSessionDetail }>(res);
}

export async function toggleStarChat(chatId: string): Promise<{ chat: ChatSessionDetail }> {
  const res = await apiFetch(`/api/advisor/chats/${encodeURIComponent(chatId)}/star`, {
    method: 'POST',
    headers: baseHeaders(true),
    body: '{}',
  });
  return parseJsonOrThrow<{ chat: ChatSessionDetail }>(res);
}

export async function saveVoiceTranscript(input: {
  chatId?: string;
  messages: Array<{
    role: 'user' | 'assistant';
    text: string;
    ts?: string;
    toolUsed?: string;
    citations?: AdvisorCitation[];
    figures?: Array<{ label: string; value: string }>;
    askNext?: string[];
    reminderDraft?: PaymentReminderDraft;
  }>;
}): Promise<{ chat: ChatSessionDetail }> {
  const res = await apiFetch('/api/advisor/chats/voice-transcript', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow<{ chat: ChatSessionDetail }>(res);
}

export async function ingestDocument(input: {
  file: File;
  hint?: 'auto' | 'supplier_bill' | 'sales_invoice' | 'gst_return' | 'business_document';
}): Promise<{
  routedTo: 'payables' | 'receivables' | 'gst_filings' | 'company_brain';
  modelUsed: string;
  invoice?: InvoiceRecord;
  receivable?: ReceivableRecord;
  filing?: GstFilingRecord;
  fact?: BrainFact;
  summary?: WorkspaceSummary;
}> {
  const form = new FormData();
  form.append('file', input.file);
  if (input.hint) form.append('hint', input.hint);
  const res = await apiFetch('/api/ingest/document', {
    method: 'POST',
    headers: baseHeaders(false),
    body: form,
  });
  return parseJsonOrThrow(res);
}

export async function importRegisterCsv(input: {
  csvText?: string;
  file?: File;
  kind?: 'auto' | 'payables' | 'receivables' | 'gst_filings';
}): Promise<{
  ok: boolean;
  kind: 'payables' | 'receivables' | 'gst_filings';
  importedCount: number;
  flaggedCount: number;
  skippedCount: number;
  errors: string[];
  summary: WorkspaceSummary;
}> {
  if (input.file) {
    const form = new FormData();
    form.append('file', input.file);
    if (input.kind) form.append('kind', input.kind);
    const res = await apiFetch('/api/ingest/csv', {
      method: 'POST',
      headers: baseHeaders(false),
      body: form,
    });
    return parseJsonOrThrow(res);
  }
  const res = await apiFetch('/api/ingest/csv', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify({
      csvText: input.csvText ?? '',
      kind: input.kind ?? 'auto',
    }),
  });
  return parseJsonOrThrow(res);
}

export async function setItcDecision(
  invoiceId: string,
  decision: 'KEEP' | 'REVERSE',
): Promise<{ ok: boolean; summary: WorkspaceSummary }> {
  const res = await apiFetch('/api/advisor/gst/itc-decision', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify({ invoiceId, decision }),
  });
  return parseJsonOrThrow<{ ok: boolean; summary: WorkspaceSummary }>(res);
}

export async function markReceivablePaid(
  receivableId: string,
): Promise<{ ok: boolean; summary: WorkspaceSummary }> {
  const res = await apiFetch(`/api/advisor/receivables/${encodeURIComponent(receivableId)}/mark-paid`, {
    method: 'POST',
    headers: baseHeaders(true),
    body: '{}',
  });
  return parseJsonOrThrow<{ ok: boolean; summary: WorkspaceSummary }>(res);
}

export async function draftPaymentReminder(
  receivableId: string,
  tone: 'friendly' | 'firm' | 'final' = 'friendly',
): Promise<{ draft: PaymentReminderDraft }> {
  const res = await apiFetch(
    `/api/advisor/receivables/${encodeURIComponent(receivableId)}/draft-reminder`,
    {
      method: 'POST',
      headers: baseHeaders(true),
      body: JSON.stringify({ tone }),
    },
  );
  return parseJsonOrThrow<{ draft: PaymentReminderDraft }>(res);
}

export async function logReminderSent(
  receivableId: string,
  channel: 'email' | 'whatsapp' | 'copy',
  subject: string,
): Promise<{ ok: boolean; sentAt: string }> {
  const res = await apiFetch(
    `/api/advisor/receivables/${encodeURIComponent(receivableId)}/log-reminder`,
    {
      method: 'POST',
      headers: baseHeaders(true),
      body: JSON.stringify({ channel, subject }),
    },
  );
  return parseJsonOrThrow<{ ok: boolean; sentAt: string }>(res);
}

export async function addBrainFact(
  text: string,
  category: 'rule' | 'udyam' | 'ca' | 'vendor' | 'general' = 'rule',
): Promise<{ ok: boolean; fact: BrainFact; summary: WorkspaceSummary }> {
  const res = await apiFetch('/api/advisor/brain', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify({ text, category }),
  });
  return parseJsonOrThrow<{ ok: boolean; fact: BrainFact; summary: WorkspaceSummary }>(res);
}

export function getPurchaseRegisterCsvUrl(): string {
  return '/api/advisor/export/purchase-register.csv';
}

export async function analyzeBill(input: {
  file?: File;
  sampleId?: string;
  forceReanalyze?: boolean;
}): Promise<{ invoice: InvoiceRecord; replayedFromHash: boolean }> {
  if (input.file) {
    const form = new FormData();
    form.append('file', input.file);
    if (input.forceReanalyze) form.append('forceReanalyze', 'true');
    const res = await apiFetch('/api/invoices/analyze', {
      method: 'POST',
      headers: baseHeaders(false),
      body: form,
    });
    return parseJsonOrThrow<{ invoice: InvoiceRecord; replayedFromHash: boolean }>(res);
  }

  const res = await apiFetch('/api/invoices/analyze', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify({
      sampleId: input.sampleId,
      forceReanalyze: input.forceReanalyze ?? true,
    }),
  });
  return parseJsonOrThrow<{ invoice: InvoiceRecord; replayedFromHash: boolean }>(res);
}

export async function submitDecision(
  invoiceId: string,
  decision: 'APPROVED' | 'REJECTED',
  note?: string,
  duplicateOverrideReason?: string,
): Promise<{ invoice: InvoiceRecord }> {
  const res = await apiFetch(`/api/invoices/${encodeURIComponent(invoiceId)}/decision`, {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify({
      decision,
      note: note?.trim() || undefined,
      duplicateOverrideReason: duplicateOverrideReason?.trim() || undefined,
    }),
  });
  return parseJsonOrThrow<{ invoice: InvoiceRecord }>(res);
}

export async function seedDemoBaseline(reset = true): Promise<{ ok: boolean; seededCount: number }> {
  const res = await apiFetch('/api/samples/seed', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify({ reset }),
  });
  return parseJsonOrThrow<{ ok: boolean; seededCount: number }>(res);
}

export async function fetchInvoiceVerdict(invoiceId: string): Promise<Record<string, unknown>> {
  const res = await apiFetch(`/api/invoices/${encodeURIComponent(invoiceId)}/verdict`, {
    headers: baseHeaders(),
  });
  return parseJsonOrThrow<Record<string, unknown>>(res);
}

export async function mintVoiceSession(
  invoiceId?: string,
  voiceId?: string,
  chatId?: string,
): Promise<{
  ephemeralToken: string;
  expiresAt: string;
  model: string;
  voiceId: string;
  systemInstruction: string;
  tools: unknown[];
  activeInvoiceId: string | null;
}> {
  const res = await apiFetch('/api/voice/session', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify({
      ...(invoiceId ? { invoiceId } : {}),
      ...(voiceId ? { voiceId } : {}),
      ...(chatId ? { chatId } : {}),
    }),
  });
  return parseJsonOrThrow(res);
}

export async function sendFallbackVoiceTurn(input: {
  text?: string;
  invoiceId?: string;
  voiceId?: string;
  audioBlob?: Blob;
}): Promise<{
  transcript: string;
  replyText: string;
  replyAudioBase64?: string;
  replyAudioMimeType?: string;
  source: string;
  toolCalled: string;
  citations?: AdvisorCitation[];
  figures?: Array<{ label: string; value: string }>;
  askNext?: string[];
  reminderDraft?: PaymentReminderDraft;
}> {
  if (input.audioBlob) {
    const form = new FormData();
    form.append('audio', input.audioBlob, 'voice.webm');
    if (input.invoiceId) form.append('invoiceId', input.invoiceId);
    if (input.voiceId) form.append('voiceId', input.voiceId);
    const res = await apiFetch('/api/voice/turn', {
      method: 'POST',
      headers: baseHeaders(false),
      body: form,
    });
    return parseJsonOrThrow(res);
  }

  const res = await apiFetch('/api/voice/turn', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify({
      text: input.text,
      ...(input.invoiceId ? { invoiceId: input.invoiceId } : {}),
      ...(input.voiceId ? { voiceId: input.voiceId } : {}),
    }),
  });
  return parseJsonOrThrow(res);
}

export async function fetchAuthMe(): Promise<AuthMeResponse> {
  const res = await apiFetch('/api/auth/me', { headers: baseHeaders() });
  return parseJsonOrThrow<AuthMeResponse>(res);
}

export async function loginWithEmail(input: { email: string; password: string }): Promise<AuthMeResponse> {
  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow<AuthMeResponse>(res);
}

export async function registerAccount(input: {
  name: string;
  email: string;
  password: string;
  businessName: string;
  gstin?: string;
}): Promise<AuthMeResponse> {
  const res = await apiFetch('/api/auth/register', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow<AuthMeResponse>(res);
}

export async function signInDemo(): Promise<AuthMeResponse> {
  const res = await apiFetch('/api/auth/demo', {
    method: 'POST',
    headers: baseHeaders(true),
    body: '{}',
  });
  return parseJsonOrThrow<AuthMeResponse>(res);
}

export async function logoutSession(): Promise<void> {
  await apiFetch('/api/auth/logout', {
    method: 'POST',
    headers: baseHeaders(true),
    body: '{}',
  });
}

export async function fetchSettingsProfile(): Promise<{
  profile: BusinessProfile;
  members: WorkspaceMember[];
  rules: ComplianceRulePack[];
}> {
  const res = await apiFetch('/api/settings/profile', { headers: baseHeaders() });
  return parseJsonOrThrow(res);
}

export async function updateSettingsProfile(
  patch: Partial<BusinessProfile>,
): Promise<{ ok: boolean; profile: BusinessProfile; summary: WorkspaceSummary }> {
  const res = await apiFetch('/api/settings/profile', {
    method: 'PATCH',
    headers: baseHeaders(true),
    body: JSON.stringify(patch),
  });
  return parseJsonOrThrow(res);
}

export async function inviteTeamMember(input: {
  name: string;
  email: string;
  role: 'owner' | 'accountant' | 'ca' | 'staff';
}): Promise<{ ok: boolean; member: WorkspaceMember; members: WorkspaceMember[] }> {
  const res = await apiFetch('/api/settings/members', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow(res);
}

export async function removeTeamMember(
  memberId: string,
): Promise<{ ok: boolean; members: WorkspaceMember[] }> {
  const res = await apiFetch(`/api/settings/members/${encodeURIComponent(memberId)}`, {
    method: 'DELETE',
    headers: baseHeaders(false),
  });
  return parseJsonOrThrow(res);
}

export async function fetchReviewQueue(): Promise<ReviewQueueResponse> {
  const res = await apiFetch('/api/activity/review-queue', { headers: baseHeaders() });
  return parseJsonOrThrow(res);
}

export async function fetchActivityHistory(): Promise<{ items: HistoryTimelineEntry[] }> {
  const res = await apiFetch('/api/activity/history', { headers: baseHeaders() });
  return parseJsonOrThrow(res);
}

export async function fetchNotifications(): Promise<{
  unreadCount: number;
  items: WorkspaceAlertItem[];
}> {
  const res = await apiFetch('/api/activity/notifications', { headers: baseHeaders() });
  return parseJsonOrThrow(res);
}

export async function searchWorkspace(q: string): Promise<WorkspaceSearchResponse> {
  const res = await apiFetch(`/api/activity/search?q=${encodeURIComponent(q)}`, {
    headers: baseHeaders(),
  });
  return parseJsonOrThrow(res);
}

export async function fetchGmailStatus(): Promise<GmailStatusResponse> {
  const res = await apiFetch('/api/integrations/gmail/status', { headers: baseHeaders() });
  return parseJsonOrThrow(res);
}

export async function addBankAccountDigits(input: {
  bankName: string;
  accountKind: 'bank' | 'card';
  last4: string;
  label?: string;
}): Promise<{ ok: boolean; account: BankAccountDigitConfig; bankAccounts: BankAccountDigitConfig[] }> {
  const res = await apiFetch('/api/integrations/gmail/accounts', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow(res);
}

export async function deleteBankAccountDigits(
  id: string,
): Promise<{ ok: boolean; bankAccounts: BankAccountDigitConfig[] }> {
  const res = await apiFetch(`/api/integrations/gmail/accounts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: baseHeaders(false),
  });
  return parseJsonOrThrow(res);
}

export async function authorizeGmailOAuth(): Promise<{ authorizeUrl: string }> {
  const res = await apiFetch('/api/integrations/gmail/authorize', { headers: baseHeaders() });
  return parseJsonOrThrow(res);
}

export async function syncGmailInbox(mode: 'auto' | 'demo' = 'auto'): Promise<{
  ok: boolean;
  summary: GmailSyncSummary;
  alerts: BankAlertRecord[];
  importedInvoices: InvoiceRecord[];
  summaryData: WorkspaceSummary;
}> {
  const res = await apiFetch('/api/integrations/gmail/sync', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify({ mode }),
  });
  return parseJsonOrThrow(res);
}

export async function confirmBankAlert(
  alertId: string,
): Promise<{ ok: boolean; alert: BankAlertRecord; summary: WorkspaceSummary }> {
  const res = await apiFetch(`/api/integrations/gmail/alerts/${encodeURIComponent(alertId)}/confirm`, {
    method: 'POST',
    headers: baseHeaders(true),
    body: '{}',
  });
  return parseJsonOrThrow(res);
}

export async function dismissBankAlert(alertId: string): Promise<{ ok: boolean; alert: BankAlertRecord }> {
  const res = await apiFetch(`/api/integrations/gmail/alerts/${encodeURIComponent(alertId)}/dismiss`, {
    method: 'POST',
    headers: baseHeaders(true),
    body: '{}',
  });
  return parseJsonOrThrow(res);
}

export async function disconnectGmail(): Promise<{ ok: boolean }> {
  const res = await apiFetch('/api/integrations/gmail/disconnect', {
    method: 'POST',
    headers: baseHeaders(true),
    body: '{}',
  });
  return parseJsonOrThrow(res);
}

export async function scanBatchFolder(files: File[]): Promise<BatchScanResponse> {
  const form = new FormData();
  for (const f of files.slice(0, 20)) {
    form.append('files', f, f.name);
  }
  const res = await apiFetch('/api/ingest/batch-scan', {
    method: 'POST',
    headers: baseHeaders(false),
    body: form,
  });
  return parseJsonOrThrow(res);
}

export interface OnboardingPayload {
  businessName?: string;
  legalName?: string;
  gstin?: string;
  openingCashPaise?: number;
  filingFrequency?: 'MONTHLY' | 'QRMP';
  bankAccounts?: Array<{
    bankName: string;
    accountKind: 'bank' | 'card';
    last4: string;
    label?: string;
  }>;
  seedSampleData?: boolean;
}

export async function completeOnboarding(payload: OnboardingPayload): Promise<{
  ok: boolean;
  profile: BusinessProfile;
  bankAccounts: BankAccountDigitConfig[];
  summary: WorkspaceSummary;
}> {
  const res = await apiFetch('/api/settings/onboarding', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}
