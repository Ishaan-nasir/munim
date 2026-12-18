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

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const payload = (await res.json().catch(() => ({}))) as {
    error?: { code?: string; message?: string };
  };
  if (!res.ok) {
    throw new Error(payload.error?.message || `HTTP ${res.status}`);
  }
  return payload as T;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch('/api/health', { headers: baseHeaders() });
  return parseJsonOrThrow<HealthResponse>(res);
}

export async function fetchSamples(): Promise<{ samples: SampleBill[] }> {
  const res = await fetch('/api/samples', { headers: baseHeaders() });
  return parseJsonOrThrow<{ samples: SampleBill[] }>(res);
}

export async function fetchInvoices(limit = 25): Promise<{ items: InvoiceRecord[]; mode: string }> {
  const res = await fetch(`/api/invoices?limit=${limit}`, { headers: baseHeaders() });
  return parseJsonOrThrow<{ items: InvoiceRecord[]; mode: string }>(res);
}

export async function fetchAdvisorSummary(): Promise<WorkspaceSummary> {
  const res = await fetch('/api/advisor/summary', { headers: baseHeaders() });
  return parseJsonOrThrow<WorkspaceSummary>(res);
}

export async function askAdvisor(
  question: string,
  options?: { activeInvoiceId?: string; chatId?: string },
): Promise<AdvisorAnswer> {
  const res = await fetch('/api/advisor/ask', {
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

export async function fetchChats(): Promise<{ items: ChatSummaryItem[] }> {
  const res = await fetch('/api/advisor/chats', { headers: baseHeaders() });
  return parseJsonOrThrow<{ items: ChatSummaryItem[] }>(res);
}

export async function createNewChat(title?: string): Promise<{ chat: ChatSessionDetail }> {
  const res = await fetch('/api/advisor/chats', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify(title ? { title } : {}),
  });
  return parseJsonOrThrow<{ chat: ChatSessionDetail }>(res);
}

export async function fetchChatById(chatId: string): Promise<{ chat: ChatSessionDetail }> {
  const res = await fetch(`/api/advisor/chats/${encodeURIComponent(chatId)}`, {
    headers: baseHeaders(),
  });
  return parseJsonOrThrow<{ chat: ChatSessionDetail }>(res);
}

export async function toggleStarChat(chatId: string): Promise<{ chat: ChatSessionDetail }> {
  const res = await fetch(`/api/advisor/chats/${encodeURIComponent(chatId)}/star`, {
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
  const res = await fetch('/api/advisor/chats/voice-transcript', {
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
  const res = await fetch('/api/ingest/document', {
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
    const res = await fetch('/api/ingest/csv', {
      method: 'POST',
      headers: baseHeaders(false),
      body: form,
    });
    return parseJsonOrThrow(res);
  }
  const res = await fetch('/api/ingest/csv', {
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
  const res = await fetch('/api/advisor/gst/itc-decision', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify({ invoiceId, decision }),
  });
  return parseJsonOrThrow<{ ok: boolean; summary: WorkspaceSummary }>(res);
}

export async function markReceivablePaid(
  receivableId: string,
): Promise<{ ok: boolean; summary: WorkspaceSummary }> {
  const res = await fetch(`/api/advisor/receivables/${encodeURIComponent(receivableId)}/mark-paid`, {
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
  const res = await fetch(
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
  const res = await fetch(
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
  const res = await fetch('/api/advisor/brain', {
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
    const res = await fetch('/api/invoices/analyze', {
      method: 'POST',
      headers: baseHeaders(false),
      body: form,
    });
    return parseJsonOrThrow<{ invoice: InvoiceRecord; replayedFromHash: boolean }>(res);
  }

  const res = await fetch('/api/invoices/analyze', {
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
  const res = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/decision`, {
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
  const res = await fetch('/api/samples/seed', {
    method: 'POST',
    headers: baseHeaders(true),
    body: JSON.stringify({ reset }),
  });
  return parseJsonOrThrow<{ ok: boolean; seededCount: number }>(res);
}

export async function fetchInvoiceVerdict(invoiceId: string): Promise<Record<string, unknown>> {
  const res = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/verdict`, {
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
  const res = await fetch('/api/voice/session', {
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
    const res = await fetch('/api/voice/turn', {
      method: 'POST',
      headers: baseHeaders(false),
      body: form,
    });
    return parseJsonOrThrow(res);
  }

  const res = await fetch('/api/voice/turn', {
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
