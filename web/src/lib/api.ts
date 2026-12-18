/**
 * Feature: Typed Frontend REST API Client (`web/src/lib/api.ts`)
 * Use Cases:
 * - Connects the React UI to Munim's Express endpoints with explicit `X-Munim-Client: web-v1`
 *   anti-CSRF headers and per-tab demo workspace scoping.
 * - Defines shared frontend TypeScript types mirroring backend DTOs.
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

export interface InvoiceRecord {
  id: string;
  workspaceId: string;
  sourceLabel: string;
  docFamily: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'VOIDED';
  supplierName: string;
  supplierGstin: string;
  buyerGstin: string;
  invoiceNumberRaw: string;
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
  explanation: {
    hi: string;
    en: string;
    source: 'llm_verified' | 'template_fallback';
    numeralGuardOk: boolean;
  };
  decisionNote?: string;
  decidedAt?: string;
  createdAt: string;
}

export interface SampleBill {
  id: string;
  label: string;
  description: string;
  expectedVerdict: 'LOW' | 'MEDIUM' | 'HIGH';
  previewUrl: string;
}

export interface HealthResponse {
  ok: boolean;
  storeMode: 'firestore' | 'memory-file';
  storeDetail: string;
  geminiConfigured: boolean;
  models: Record<string, string>;
}

export interface VoiceSessionResponse {
  ephemeralToken: string;
  expiresAt: string;
  model: string;
  systemInstruction: string;
  tools: unknown[];
  activeInvoiceId: string | null;
  fallbackAvailable: boolean;
}

export interface VoiceTurnResponse {
  transcript: string;
  replyText: string;
  replyAudioBase64?: string;
  replyAudioMimeType?: string;
  source: 'gemini_grounded' | 'deterministic_fallback';
  toolCalled: string;
}

const CLIENT_HEADERS: Record<string, string> = {
  'X-Munim-Client': 'web-v1',
};

/**
 * Parses API JSON responses and throws descriptive errors on non-2xx codes.
 */
async function readJson<T>(res: Response): Promise<T> {
  const data = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) {
    throw new Error(data?.error?.message || `Request failed (${res.status})`);
  }
  return data;
}

/**
 * Fetches backend health and storage mode status.
 */
export async function fetchHealth(): Promise<HealthResponse> {
  return readJson(await fetch('/api/health'));
}

/**
 * Lists synthetic demo bills available for 1-click testing.
 */
export async function fetchSamples(): Promise<{ samples: SampleBill[] }> {
  return readJson(await fetch('/api/samples'));
}

/**
 * Resets and seeds baseline paid supplier records so duplicate & outlier checks trigger cleanly.
 */
export async function seedDemoBaseline(reset = true): Promise<{ ok: boolean; seededCount: number }> {
  return readJson(
    await fetch('/api/samples/seed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...CLIENT_HEADERS },
      body: JSON.stringify({ reset }),
    }),
  );
}

/**
 * Lists analyzed and seeded bills in the workspace.
 */
export async function fetchInvoices(limit = 25): Promise<{ items: InvoiceRecord[] }> {
  return readJson(await fetch(`/api/invoices?limit=${limit}`));
}

/**
 * Fetches a single invoice's compact code-verified verdict (also called by Live Voice tools).
 */
export async function fetchInvoiceVerdict(invoiceId: string): Promise<Record<string, unknown>> {
  return readJson(await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/verdict`));
}

/**
 * Uploads a bill photo/PDF OR selects a `sampleId` for full Gemini 4 + pure-code verification.
 */
export async function analyzeBill(params: {
  file?: File;
  sampleId?: string;
  forceReanalyze?: boolean;
}): Promise<{ invoice: InvoiceRecord; replayedFromHash: boolean }> {
  if (params.file) {
    const form = new FormData();
    form.append('file', params.file);
    if (params.forceReanalyze) form.append('forceReanalyze', 'true');
    return readJson(
      await fetch('/api/invoices/analyze', {
        method: 'POST',
        headers: CLIENT_HEADERS,
        body: form,
      }),
    );
  }

  return readJson(
    await fetch('/api/invoices/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...CLIENT_HEADERS },
      body: JSON.stringify({
        sampleId: params.sampleId,
        forceReanalyze: params.forceReanalyze ?? true,
      }),
    }),
  );
}

/**
 * Submits explicit human owner Approve or Reject decision.
 */
export async function submitDecision(
  invoiceId: string,
  decision: 'APPROVED' | 'REJECTED',
  note?: string,
): Promise<{ invoice: InvoiceRecord; auditEvent: { id: string; createdAt: string } }> {
  return readJson(
    await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...CLIENT_HEADERS },
      body: JSON.stringify({ decision, note }),
    }),
  );
}

/**
 * Mints a single-use server-constrained ephemeral token for `gemini-4-live` WebSocket voice.
 */
export async function mintVoiceSession(invoiceId?: string): Promise<VoiceSessionResponse> {
  return readJson(
    await fetch('/api/voice/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...CLIENT_HEADERS },
      body: JSON.stringify({ invoiceId }),
    }),
  );
}

/**
 * Sends a text chip or push-to-talk audio clip to the grounded Tier-2 voice fallback route.
 */
export async function sendFallbackVoiceTurn(params: {
  text?: string;
  audioBlob?: Blob;
  invoiceId?: string;
}): Promise<VoiceTurnResponse> {
  if (params.audioBlob) {
    const form = new FormData();
    form.append('audio', params.audioBlob, 'voice.webm');
    if (params.invoiceId) form.append('invoiceId', params.invoiceId);
    return readJson(
      await fetch('/api/voice/turn', {
        method: 'POST',
        headers: CLIENT_HEADERS,
        body: form,
      }),
    );
  }
  return readJson(
    await fetch('/api/voice/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...CLIENT_HEADERS },
      body: JSON.stringify({ text: params.text, invoiceId: params.invoiceId }),
    }),
  );
}
