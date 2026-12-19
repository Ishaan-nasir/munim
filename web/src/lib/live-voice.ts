/**
 * Feature: Browser Gemini 4 Live 10-Tool Voice Controller (`web/src/lib/live-voice.ts`)
 * Use Cases:
 * - Connects directly to `gemini-4-live` (`v1beta` WebSocket) using a single-use constrained
 *   ephemeral token (`uses: 1`) with native Indian Financial Advisor preset voices ([ADR-006]).
 * - Streams 16kHz Int16 mono PCM mic chunks, plays 24kHz PCM audio cleanly (clearing on
 *   barge-in `interrupted`), executes all 10 read/draft/brain tools against the backend, and
 *   surfaces Reminder Drafts + Company Brain updates live to the UI.
 */
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import {
  addBrainFact,
  type AdvisorCitation,
  analyzeBill,
  askAdvisor,
  draftPaymentReminder,
  fetchAdvisorSummary,
  fetchGmailStatus,
  fetchInvoices,
  fetchInvoiceVerdict,
  type InvoiceRecord,
  mintVoiceSession,
  type PaymentReminderDraft,
  sendFallbackVoiceTurn,
} from './api';

export interface VoiceTranscriptEntry {
  id: string;
  role: 'owner' | 'munim' | 'tool';
  text: string;
  ts: string;
  toolUsed?: string;
  citations?: AdvisorCitation[];
  figures?: Array<{ label: string; value: string }>;
  askNext?: string[];
  reminderDraft?: PaymentReminderDraft;
}

export type LiveVoiceStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'fallback'
  | 'error';

export type LiveVideoMode = 'none' | 'camera' | 'screen';

export interface LiveVoiceCallbacks {
  onStatus: (status: LiveVoiceStatus, detail?: string) => void;
  onEntry: (entry: VoiceTranscriptEntry) => void;
  onLevel: (level: number) => void;
  onReminderDraft?: (draft: PaymentReminderDraft) => void;
  onWorkspaceChanged?: () => void;
  onSessionEnd?: (turns: VoiceTranscriptEntry[]) => void;
  onVideoState?: (mode: LiveVideoMode, stream: MediaStream | null) => void;
  onLiveInvoiceVerified?: (invoice: InvoiceRecord) => void;
}

/**
 * Merges streaming Live API transcript fragments (whether delta chunks or cumulative strings)
 * cleanly without duplicating prefix text or mashing words together.
 */
export function mergeTranscriptChunk(prev: string, chunk: string): string {
  const a = prev.trim();
  const b = chunk.trim();
  if (!b) return a;
  if (!a) return b;
  if (b.startsWith(a)) return b;
  if (a.startsWith(b)) return a;
  if (/^[,.;:!?'"’”)]/.test(b)) return `${a}${b}`;
  return `${a} ${b}`;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]!);
  }
  return btoa(bin);
}

function base64ToInt16(base64: string): Int16Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

function downsampleTo16kInt16(floatSamples: Float32Array, inputRate: number): Int16Array {
  if (inputRate === 16000) {
    const out = new Int16Array(floatSamples.length);
    for (let i = 0; i < floatSamples.length; i += 1) {
      const s = Math.max(-1, Math.min(1, floatSamples[i]!));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = inputRate / 16000;
  const outLen = Math.floor(floatSamples.length / ratio);
  const out = new Int16Array(outLen);
  for (let i = 0; i < outLen; i += 1) {
    const idx = Math.min(floatSamples.length - 1, Math.floor(i * ratio));
    const s = Math.max(-1, Math.min(1, floatSamples[idx]!));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export class MunimVoiceController {
  private session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
  private captureCtx: AudioContext | null = null;
  private playbackCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private muteSinkNode: GainNode | null = null;
  private bargeInFrames = 0;
  private nextPlayTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private fallbackAudioEl: HTMLAudioElement | null = null;
  private activeInvoiceId: string | null = null;
  private activeChatId: string | null = null;
  private voiceId = 'en-in-advisor-3';
  private callbacks: LiveVoiceCallbacks;
  private closed = true;
  private idleTimer: number | null = null;
  private activeUserTurn: VoiceTranscriptEntry | null = null;
  private activeModelTurn: VoiceTranscriptEntry | null = null;
  private sessionTurns: VoiceTranscriptEntry[] = [];
  private turnSeq = 0;
  private lastToolUsed: string | undefined = undefined;
  private lastTurnReminderDraft: PaymentReminderDraft | undefined = undefined;
  private muted = false;
  private videoMode: LiveVideoMode = 'none';
  private facingMode: 'environment' | 'user' = 'environment';
  private videoStream: MediaStream | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private videoTimer: number | null = null;

  constructor(callbacks: LiveVoiceCallbacks) {
    this.callbacks = callbacks;
  }

  public setActiveInvoice(invoiceId: string | null, _meta?: unknown): void {
    this.activeInvoiceId = invoiceId;
  }

  public setActiveChatId(chatId: string | null): void {
    this.activeChatId = chatId;
  }

  public start(invoiceId?: string | null): Promise<void> {
    if (invoiceId !== undefined) this.activeInvoiceId = invoiceId;
    return this.startLive();
  }

  public askQuestion(text: string, invoiceId?: string | null): Promise<void> {
    if (invoiceId !== undefined) this.activeInvoiceId = invoiceId;
    return this.askViaFallback(text);
  }

  public setVoiceId(voiceId: string): void {
    this.voiceId = voiceId;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.micStream) {
      this.micStream.getAudioTracks().forEach((t) => {
        t.enabled = !muted;
      });
    }
    if (muted) {
      this.callbacks.onLevel(0);
    }
  }

  public getVideoMode(): LiveVideoMode {
    return this.videoMode;
  }

  private async attachVideoStream(mode: 'camera' | 'screen', stream: MediaStream): Promise<void> {
    this.stopVideo();
    this.videoMode = mode;
    this.videoStream = stream;

    const vid = document.createElement('video');
    vid.muted = true;
    vid.playsInline = true;
    vid.srcObject = stream;
    this.videoEl = vid;
    await vid.play().catch(() => {});

    stream.getVideoTracks().forEach((t) => {
      t.onended = () => {
        this.stopVideo();
      };
    });

    this.callbacks.onVideoState?.(mode, stream);

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    this.videoTimer = window.setInterval(() => {
      if (this.closed || !this.session || !this.videoEl || !ctx) return;
      if (this.videoEl.videoWidth === 0 || this.videoEl.videoHeight === 0) return;
      const targetW = 640;
      const targetH = Math.max(240, Math.round((this.videoEl.videoHeight / this.videoEl.videoWidth) * targetW));
      canvas.width = targetW;
      canvas.height = targetH;
      ctx.drawImage(this.videoEl, 0, 0, targetW, targetH);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.68);
      const b64 = dataUrl.split(',')[1];
      if (!b64) return;
      try {
        this.session.sendRealtimeInput({
          video: {
            data: b64,
            mimeType: 'image/jpeg',
          },
        });
      } catch {
        // Ignore transient closing frame error
      }
    }, 1000);
  }

  public async startCamera(facing: 'environment' | 'user' = this.facingMode): Promise<void> {
    this.facingMode = facing;
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facing },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
    await this.attachVideoStream('camera', stream);
  }

  public async flipCamera(): Promise<void> {
    const next = this.facingMode === 'environment' ? 'user' : 'environment';
    await this.startCamera(next);
  }

  public async startScreenShare(): Promise<void> {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 2, max: 5 } },
      audio: false,
    });
    await this.attachVideoStream('screen', stream);
  }

  public stopVideo(): void {
    if (this.videoTimer !== null) {
      window.clearInterval(this.videoTimer);
      this.videoTimer = null;
    }
    if (this.videoStream) {
      this.videoStream.getTracks().forEach((t) => t.stop());
      this.videoStream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
      this.videoEl = null;
    }
    if (this.videoMode !== 'none') {
      this.videoMode = 'none';
      this.callbacks.onVideoState?.('none', null);
    }
  }

  public async captureHighResFrameFile(): Promise<File | null> {
    if (!this.videoEl || this.videoEl.videoWidth === 0 || this.videoEl.videoHeight === 0) {
      return null;
    }
    const canvas = document.createElement('canvas');
    const targetW = Math.min(1440, this.videoEl.videoWidth);
    const targetH = Math.round((this.videoEl.videoHeight / this.videoEl.videoWidth) * targetW);
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(this.videoEl, 0, 0, targetW, targetH);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9),
    );
    if (!blob) return null;
    return new File([blob], `live_bill_${Date.now()}.jpg`, { type: 'image/jpeg' });
  }

  public async triggerManualFrameVerify(): Promise<InvoiceRecord | null> {
    const file = await this.captureHighResFrameFile();
    if (!file) return null;
    const res = await analyzeBill({ file, forceReanalyze: true });
    this.activeInvoiceId = res.invoice.id;
    this.callbacks.onLiveInvoiceVerified?.(res.invoice);
    this.callbacks.onWorkspaceChanged?.();
    return res.invoice;
  }

  private bumpIdleTimer(): void {
    if (this.idleTimer !== null) {
      window.clearTimeout(this.idleTimer);
    }
    this.idleTimer = window.setTimeout(() => {
      if (!this.closed) {
        this.callbacks.onEntry({
          id: `sys_${Date.now()}`,
          role: 'tool',
          text: 'Live session paused cleanly after 90s idle. Tap mic to resume.',
          ts: new Date().toISOString(),
        });
        void this.stop();
      }
    }, 90_000);
  }

  private finalizeUserTurn(): void {
    if (this.activeUserTurn && this.activeUserTurn.text.trim()) {
      this.sessionTurns.push({ ...this.activeUserTurn });
    }
    this.activeUserTurn = null;
  }

  private finalizeModelTurn(): void {
    if (this.activeModelTurn && this.activeModelTurn.text.trim()) {
      this.sessionTurns.push({ ...this.activeModelTurn });
    }
    this.activeModelTurn = null;
    this.lastToolUsed = undefined;
    this.lastTurnReminderDraft = undefined;
  }

  private finalizeOpenTurns(): void {
    this.finalizeUserTurn();
    this.finalizeModelTurn();
  }

  private clearAudioQueue(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeSources.clear();
    if (this.playbackCtx) {
      this.nextPlayTime = this.playbackCtx.currentTime;
    }
  }

  public interrupt(): void {
    this.clearAudioQueue();
    this.finalizeModelTurn();
    this.bargeInFrames = 0;
    if (!this.closed) {
      this.callbacks.onStatus('listening', 'Listening');
    }
  }

  private playPcm24k(base64Pcm: string): void {
    if (!this.playbackCtx) {
      this.playbackCtx = new AudioContext({ sampleRate: 24000 });
    }
    if (this.playbackCtx.state === 'suspended') {
      void this.playbackCtx.resume();
    }
    const pcm = base64ToInt16(base64Pcm);
    const floats = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i += 1) {
      floats[i] = pcm[i]! / 32768;
    }
    const buf = this.playbackCtx.createBuffer(1, floats.length, 24000);
    buf.getChannelData(0).set(floats);

    const src = this.playbackCtx.createBufferSource();
    src.buffer = buf;
    src.connect(this.playbackCtx.destination);
    const startAt = Math.max(this.playbackCtx.currentTime, this.nextPlayTime);
    src.start(startAt);
    this.nextPlayTime = startAt + buf.duration;
    this.activeSources.add(src);
    src.onended = () => {
      this.activeSources.delete(src);
      if (this.activeSources.size === 0 && !this.closed) {
        this.callbacks.onStatus('listening', 'Listening');
      }
    };
  }

  private playWavBase64(base64: string, mimeType = 'audio/wav'): void {
    if (this.fallbackAudioEl) {
      this.fallbackAudioEl.pause();
    }
    const audio = new Audio(`data:${mimeType};base64,${base64}`);
    this.fallbackAudioEl = audio;
    this.callbacks.onStatus('speaking', 'Speaking');
    audio.onended = () => {
      this.callbacks.onStatus('idle');
    };
    void audio.play().catch(() => {
      this.callbacks.onStatus('idle');
    });
  }

  private async startMicCapture(): Promise<void> {
    this.micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    this.captureCtx = new AudioContext();
    const source = this.captureCtx.createMediaStreamSource(this.micStream);
    this.processorNode = this.captureCtx.createScriptProcessor(2048, 1, 1);

    this.processorNode.onaudioprocess = (ev) => {
      if (this.closed || !this.session || this.muted) return;
      const input = ev.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < input.length; i += 1) {
        sum += input[i]! * input[i]!;
      }
      const rms = Math.sqrt(sum / Math.max(1, input.length));
      this.callbacks.onLevel(Math.min(1, rms * 6));

      // Local echo-cancelled barge-in: cut off queued 24kHz PCM immediately when human voice overrides playback
      if (this.activeSources.size > 0 && !this.muted) {
        if (rms > 0.085) {
          this.bargeInFrames += 1;
          if (this.bargeInFrames >= 4) {
            this.interrupt();
          }
        } else {
          this.bargeInFrames = 0;
        }
      } else {
        this.bargeInFrames = 0;
      }

      const pcm16 = downsampleTo16kInt16(input, this.captureCtx?.sampleRate ?? 48000);
      const b64 = bytesToBase64(new Uint8Array(pcm16.buffer));
      try {
        this.session.sendRealtimeInput({
          audio: {
            data: b64,
            mimeType: 'audio/pcm;rate=16000',
          },
        });
      } catch {
        // Session closing
      }
    };

    this.muteSinkNode = this.captureCtx.createGain();
    this.muteSinkNode.gain.value = 0;
    source.connect(this.processorNode);
    this.processorNode.connect(this.muteSinkNode);
    this.muteSinkNode.connect(this.captureCtx.destination);
  }

  private async handleToolCalls(
    calls: NonNullable<LiveServerMessage['toolCall']>['functionCalls'],
  ): Promise<void> {
    if (!calls || calls.length === 0 || !this.session) return;
    const responses: Array<{ id?: string; name?: string; response: Record<string, unknown> }> = [];

    for (const call of calls) {
      const name = call.name || 'unknown';
      const args = (call.args ?? {}) as Record<string, unknown>;
      const targetId =
        typeof args.invoiceId === 'string' && args.invoiceId.trim()
          ? args.invoiceId.trim()
          : this.activeInvoiceId;

      this.lastToolUsed = name;
      this.callbacks.onEntry({
        id: `tool_${Date.now()}_${Math.random()}`,
        role: 'tool',
        text: `${name}()`,
        toolUsed: name,
        ts: new Date().toISOString(),
      });

      try {
        let result: Record<string, unknown> = {};
        if (name === 'get_invoice_verdict' || name === 'get_supplier_history') {
          let resolvedId = targetId;
          if (!resolvedId) {
            const list = await fetchInvoices(1);
            resolvedId = list.items[0]?.id ?? null;
          }
          result = resolvedId
            ? await fetchInvoiceVerdict(resolvedId)
            : { error: 'No supplier bill uploaded yet.' };
        } else if (name === 'list_recent_bills') {
          const limit = typeof args.limit === 'number' ? Math.min(10, Math.max(1, args.limit)) : 5;
          const [list, summary] = await Promise.all([fetchInvoices(limit), fetchAdvisorSummary()]);
          result = {
            payFirstQueue: summary.insights.payFirstQueue.slice(0, limit),
            bills: list.items.map((b) => ({
              id: b.id,
              supplier: b.supplierName,
              invoiceNumber: b.invoiceNumberRaw,
              total: b.grandTotalFormatted,
              risk: b.verdict.tier,
              status: b.status,
            })),
          };
        } else if (name === 'get_gst_itc_summary') {
          const summary = await fetchAdvisorSummary();
          result = {
            savedByMunim: summary.savedByMunimFormatted,
            pendingPayables: summary.pendingPayablesFormatted,
            pendingSafe: summary.pendingSafeFormatted,
            pendingHold: summary.pendingHoldFormatted,
            eligibleItc: summary.eligibleItcFormatted,
            blockedItc: summary.blockedItcFormatted,
            netGstPayable: summary.gstFilingsSummary.netGstPayableFormatted,
          };
        } else if (name === 'get_gst_filing_status') {
          const summary = await fetchAdvisorSummary();
          result = summary.gstFilingsSummary as unknown as Record<string, unknown>;
        } else if (name === 'get_unpaid_receivables') {
          const summary = await fetchAdvisorSummary();
          result = summary.receivablesSummary as unknown as Record<string, unknown>;
        } else if (name === 'get_spend_insights') {
          const summary = await fetchAdvisorSummary();
          result = summary.insights as unknown as Record<string, unknown>;
        } else if (name === 'remember_business_fact') {
          const fact = typeof args.fact === 'string' ? args.fact : '';
          if (fact.trim()) {
            const saved = await addBrainFact(fact.trim(), 'rule');
            this.callbacks.onWorkspaceChanged?.();
            result = { ok: true, saved: saved.fact };
          } else {
            result = { ok: false, error: 'Missing fact text.' };
          }
        } else if (name === 'draft_payment_reminder') {
          const partyQ = String(args.partyQuery ?? '').toLowerCase();
          const toneRaw = String(args.tone ?? 'friendly').toLowerCase();
          const tone =
            toneRaw === 'final' ? 'final' : toneRaw === 'firm' ? 'firm' : 'friendly';
          const summary = await fetchAdvisorSummary();
          const targetRec =
            summary.receivablesSummary.items.find((r) =>
              r.partyName.toLowerCase().includes(partyQ),
            ) ??
            summary.receivablesSummary.items.find((r) => r.status === 'OVERDUE') ??
            summary.receivablesSummary.items[0];
          if (targetRec && targetRec.status !== 'PAID') {
            const { draft } = await draftPaymentReminder(targetRec.id, tone);
            this.lastTurnReminderDraft = draft;
            this.callbacks.onReminderDraft?.(draft);
            result = {
              readyForOwnerConfirmation: true,
              partyName: draft.partyName,
              invoiceNumber: draft.invoiceNumber,
              amount: draft.amountFormatted,
              daysOverdue: draft.daysOverdue,
              tone: draft.tone,
            };
          } else {
            result = { error: 'No unpaid receivable matched.' };
          }
        } else if (name === 'ask_document_advisor') {
          const q = typeof args.question === 'string' ? args.question : 'Summarize all bills.';
          const ans = await askAdvisor(q, {
            ...(targetId ? { activeInvoiceId: targetId } : {}),
          });
          if (ans.reminderDraft) {
            this.lastTurnReminderDraft = ans.reminderDraft;
            this.callbacks.onReminderDraft?.(ans.reminderDraft);
          }
          result = ans as unknown as Record<string, unknown>;
        } else if (name === 'verify_live_frame') {
          const file = await this.captureHighResFrameFile();
          if (!file) {
            result = { error: 'Camera or screenshare is not active right now. Ask the owner to tap Camera or Share Screen first.' };
          } else {
            const analyzed = await analyzeBill({ file, forceReanalyze: true });
            const inv = analyzed.invoice;
            this.activeInvoiceId = inv.id;
            this.callbacks.onLiveInvoiceVerified?.(inv);
            this.callbacks.onWorkspaceChanged?.();
            const failed = inv.checks.filter((c) => !c.pass).map((c) => ({ check: c.check, detail: c.detail }));
            result = {
              verifiedByCode: true,
              invoiceId: inv.id,
              supplierName: inv.supplierName,
              supplierGstin: inv.supplierGstin,
              invoiceNumber: inv.invoiceNumberRaw,
              grandTotal: inv.grandTotalFormatted,
              riskTier: inv.verdict.tier,
              score: inv.verdict.score,
              rupeesAtRisk: inv.exposure?.totalAtRiskFormatted ?? '₹0',
              failedChecks: failed,
              explanationHinglish: inv.explanation.hi,
              approveCardVisibleOnScreen: true,
            };
          }
        } else if (name === 'get_bank_alerts_and_inbox') {
          const st = await fetchGmailStatus();
          result = {
            registeredAccounts: st.bankAccounts.map((b) => `${b.bankName} **${b.last4}`),
            bankPaidConflictsCount: st.bankPaidConflictsCount,
            pendingCreditMatchesCount: st.pendingCreditMatchesCount,
            alerts: st.alerts.slice(0, 6).map((a) => ({
              id: a.id,
              bank: `${a.bankName} **${a.last4}`,
              side: a.side,
              amount: a.amountFormatted,
              counterparty: a.counterparty,
              utr: a.referenceUtr,
              txnDate: a.txnDate,
              status: a.status,
              matchedInvoiceNumber: a.matchedInvoiceNumber,
              matchedReceivableNumber: a.matchedReceivableNumber,
            })),
          };
        }
        responses.push({ id: call.id, name: call.name, response: result });
      } catch (err) {
        responses.push({
          id: call.id,
          name: call.name,
          response: { error: err instanceof Error ? err.message : 'Backend lookup failed.' },
        });
      }
    }

    try {
      this.session.sendToolResponse({ functionResponses: responses });
    } catch {
      // Session already closed
    }
  }

  public async startLive(): Promise<void> {
    if (!this.closed) {
      await this.stop();
      return;
    }

    this.sessionTurns = [];
    this.activeUserTurn = null;
    this.activeModelTurn = null;
    this.lastToolUsed = undefined;
    this.lastTurnReminderDraft = undefined;

    this.callbacks.onStatus('connecting', 'Connecting voice');
    try {
      const tokenPayload = await mintVoiceSession(
        this.activeInvoiceId ?? undefined,
        this.voiceId,
        this.activeChatId ?? undefined,
      );
      this.closed = false;

      const liveAi = new GoogleGenAI({
        apiKey: tokenPayload.ephemeralToken,
        httpOptions: { apiVersion: 'v1beta' },
      });

      this.session = await liveAi.live.connect({
        model: tokenPayload.model,
        config: {
          responseModalities: [Modality.AUDIO],
        },
        callbacks: {
          onopen: () => {
            this.callbacks.onStatus('listening', 'Listening');
            this.bumpIdleTimer();
          },
          onmessage: (msg: LiveServerMessage) => {
            this.bumpIdleTimer();
            const content = msg.serverContent;
            if (content?.interrupted) {
              this.clearAudioQueue();
              this.finalizeOpenTurns();
              this.callbacks.onStatus('listening', 'Listening');
              return;
            }
            if (content?.modelTurn?.parts) {
              for (const part of content.modelTurn.parts) {
                if (part.inlineData?.data) {
                  this.callbacks.onStatus('speaking', 'Speaking');
                  this.playPcm24k(part.inlineData.data);
                }
              }
            }
            if (content?.inputTranscription?.text) {
              const rawChunk = content.inputTranscription.text;
              if (rawChunk.trim()) {
                if (this.activeSources.size > 0) {
                  this.clearAudioQueue();
                  this.callbacks.onStatus('listening', 'Listening');
                }
                this.finalizeModelTurn();
                if (!this.activeUserTurn) {
                  this.turnSeq += 1;
                  this.activeUserTurn = {
                    id: `voice_u_${Date.now()}_${this.turnSeq}`,
                    role: 'owner',
                    text: rawChunk.trim(),
                    ts: new Date().toISOString(),
                  };
                } else {
                  this.activeUserTurn = {
                    ...this.activeUserTurn,
                    text: mergeTranscriptChunk(this.activeUserTurn.text, rawChunk),
                  };
                }
                this.callbacks.onEntry({ ...this.activeUserTurn });
              }
            }
            if (content?.outputTranscription?.text) {
              const rawChunk = content.outputTranscription.text;
              if (rawChunk.trim()) {
                this.finalizeUserTurn();
                if (!this.activeModelTurn) {
                  this.turnSeq += 1;
                  this.activeModelTurn = {
                    id: `voice_m_${Date.now()}_${this.turnSeq}`,
                    role: 'munim',
                    text: rawChunk.trim(),
                    ts: new Date().toISOString(),
                    ...(this.lastToolUsed ? { toolUsed: this.lastToolUsed } : {}),
                    ...(this.lastTurnReminderDraft ? { reminderDraft: this.lastTurnReminderDraft } : {}),
                  };
                } else {
                  this.activeModelTurn = {
                    ...this.activeModelTurn,
                    text: mergeTranscriptChunk(this.activeModelTurn.text, rawChunk),
                    ...(this.lastToolUsed ? { toolUsed: this.lastToolUsed } : {}),
                    ...(this.lastTurnReminderDraft ? { reminderDraft: this.lastTurnReminderDraft } : {}),
                  };
                }
                this.callbacks.onEntry({ ...this.activeModelTurn });
              }
            }
            if (content?.turnComplete) {
              this.finalizeOpenTurns();
            }
            if (msg.toolCall?.functionCalls) {
              void this.handleToolCalls(msg.toolCall.functionCalls);
            }
          },
          onerror: () => {
            this.callbacks.onStatus('fallback', 'Using voice turn backup');
          },
          onclose: () => {
            if (!this.closed) {
              void this.stop();
            }
          },
        },
      });

      await this.startMicCapture();
      this.bumpIdleTimer();
    } catch (err) {
      this.closed = true;
      const reason = err instanceof Error ? err.message : 'Live microphone unavailable.';
      this.callbacks.onStatus('fallback', reason);
      await this.stopAudioOnly();
    }
  }

  public async askViaFallback(text: string): Promise<void> {
    this.callbacks.onStatus('connecting', 'Checking Munim ledger');
    this.callbacks.onEntry({
      id: `u_${Date.now()}`,
      role: 'owner',
      text,
      ts: new Date().toISOString(),
    });
    const res = await sendFallbackVoiceTurn({
      text,
      invoiceId: this.activeInvoiceId ?? undefined,
      voiceId: this.voiceId,
    });
    this.callbacks.onEntry({
      id: `m_${Date.now()}`,
      role: 'munim',
      text: res.replyText,
      toolUsed: res.toolCalled,
      citations: res.citations,
      figures: res.figures,
      askNext: res.askNext,
      reminderDraft: res.reminderDraft,
      ts: new Date().toISOString(),
    });
    if (res.reminderDraft) {
      this.callbacks.onReminderDraft?.(res.reminderDraft);
    }
    if (res.replyAudioBase64) {
      this.playWavBase64(res.replyAudioBase64, res.replyAudioMimeType);
    } else {
      this.callbacks.onStatus('idle');
    }
  }

  private async stopAudioOnly(): Promise<void> {
    this.clearAudioQueue();
    this.bargeInFrames = 0;
    if (this.processorNode) {
      this.processorNode.disconnect();
      this.processorNode = null;
    }
    if (this.muteSinkNode) {
      this.muteSinkNode.disconnect();
      this.muteSinkNode = null;
    }
    if (this.captureCtx) {
      await this.captureCtx.close().catch(() => {});
      this.captureCtx = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    this.callbacks.onLevel(0);
  }

  public async stop(_notify = true): Promise<void> {
    this.closed = true;
    this.finalizeOpenTurns();
    const completedTurns = [...this.sessionTurns];
    this.sessionTurns = [];
    this.lastToolUsed = undefined;
    this.lastTurnReminderDraft = undefined;

    if (this.idleTimer !== null) {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (this.session) {
      try {
        this.session.close();
      } catch {
        // Ignore
      }
      this.session = null;
    }
    await this.stopAudioOnly();
    this.stopVideo();
    this.muted = false;
    this.callbacks.onStatus('idle');
    if (completedTurns.length > 0) {
      this.callbacks.onSessionEnd?.(completedTurns);
    }
  }
}
