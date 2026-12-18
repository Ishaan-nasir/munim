/**
 * Feature: Browser Gemini 4 Live Voice Controller (`web/src/lib/live-voice.ts`)
 * Use Cases:
 * - Connects directly to `gemini-4-live` (`v1beta` WebSocket) using a single-use constrained
 *   ephemeral token (`uses: 1`) from `/api/voice/session` ([ADR-006]).
 * - Streams 16kHz Int16 mono PCM mic chunks via `sendRealtimeInput({ audio })`, plays 24kHz PCM
 *   model audio cleanly (clearing queue immediately on `interrupted: true`), handles read-only
 *   `toolCall` requests (`get_invoice_verdict`, `get_supplier_history`, `list_recent_bills`),
 *   and closes cleanly after 90s idle to avoid WS 1008 inactivity drops.
 */
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import {
  fetchInvoices,
  fetchInvoiceVerdict,
  mintVoiceSession,
  sendFallbackVoiceTurn,
} from './api';

export interface VoiceTranscriptEntry {
  id: string;
  role: 'owner' | 'munim' | 'tool';
  text: string;
  ts: string;
}

export type LiveVoiceStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'fallback'
  | 'error';

export interface LiveVoiceCallbacks {
  onStatus: (status: LiveVoiceStatus, detail?: string) => void;
  onEntry: (entry: VoiceTranscriptEntry) => void;
  onLevel: (level: number) => void;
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
  private mediaStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private nextPlayTime = 0;
  private activeSources: AudioBufferSourceNode[] = [];
  private idleTimer: number | null = null;
  private activeInvoiceId: string | undefined;
  private cb: LiveVoiceCallbacks;
  private counter = 0;

  constructor(callbacks: LiveVoiceCallbacks) {
    this.cb = callbacks;
  }

  private emitEntry(role: VoiceTranscriptEntry['role'], text: string) {
    this.counter += 1;
    this.cb.onEntry({
      id: `vt_${Date.now()}_${this.counter}`,
      role,
      text,
      ts: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
  }

  private resetIdleTimer() {
    if (this.idleTimer !== null) window.clearTimeout(this.idleTimer);
    // Close cleanly at 90s before Gemini Live's 120s inactivity close (WS 1008)
    this.idleTimer = window.setTimeout(() => {
      this.stop();
    }, 90_000);
  }

  private clearPlaybackQueue() {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    this.activeSources = [];
    if (this.playbackCtx) {
      this.nextPlayTime = this.playbackCtx.currentTime;
    }
  }

  private enqueuePcm24k(base64Audio: string) {
    if (!this.playbackCtx) {
      this.playbackCtx = new AudioContext({ sampleRate: 24000 });
      this.nextPlayTime = this.playbackCtx.currentTime;
    }
    const pcm = base64ToInt16(base64Audio);
    const floats = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i += 1) {
      floats[i] = pcm[i]! / 32768;
    }
    const buffer = this.playbackCtx.createBuffer(1, floats.length, 24000);
    buffer.copyToChannel(floats, 0);

    const src = this.playbackCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.playbackCtx.destination);
    const startAt = Math.max(this.playbackCtx.currentTime, this.nextPlayTime);
    src.start(startAt);
    this.nextPlayTime = startAt + buffer.duration;
    this.activeSources.push(src);
    src.onended = () => {
      this.activeSources = this.activeSources.filter((s) => s !== src);
    };
  }

  private async handleToolCall(msg: LiveServerMessage) {
    const calls = msg.toolCall?.functionCalls;
    if (!calls || !this.session) return;

    const functionResponses: Array<{ id?: string; name?: string; response: Record<string, unknown> }> = [];

    for (const call of calls) {
      const name = call.name || 'get_invoice_verdict';
      const args = (call.args || {}) as Record<string, unknown>;
      const targetId =
        (typeof args.invoiceId === 'string' && args.invoiceId) || this.activeInvoiceId;

      this.emitEntry('tool', `Checked backend: ${name}()`);

      try {
        if (name === 'get_invoice_verdict' || name === 'get_supplier_history') {
          if (targetId) {
            const verdict = await fetchInvoiceVerdict(targetId);
            functionResponses.push({ id: call.id, name: call.name, response: verdict });
          } else {
            const list = await fetchInvoices(1);
            const first = list.items[0];
            const verdict = first ? await fetchInvoiceVerdict(first.id) : { error: 'No bills uploaded yet' };
            functionResponses.push({ id: call.id, name: call.name, response: verdict });
          }
        } else if (name === 'list_recent_bills') {
          const limit = typeof args.limit === 'number' ? Math.min(10, Math.max(1, args.limit)) : 5;
          const list = await fetchInvoices(limit);
          functionResponses.push({
            id: call.id,
            name: call.name,
            response: {
              bills: list.items.map((b) => ({
                id: b.id,
                supplierName: b.supplierName,
                invoiceNumber: b.invoiceNumberRaw,
                grandTotal: b.grandTotalFormatted,
                riskVerdict: b.verdict.tier,
                status: b.status,
              })),
            },
          });
        } else {
          functionResponses.push({
            id: call.id,
            name: call.name,
            response: { error: 'Unsupported read-only tool' },
          });
        }
      } catch (err) {
        functionResponses.push({
          id: call.id,
          name: call.name,
          response: { error: err instanceof Error ? err.message : 'Backend lookup failed' },
        });
      }
    }

    this.session.sendToolResponse({ functionResponses });
  }

  /**
   * Starts a live `gemini-4-live` WebSocket session with browser mic streaming.
   */
  async start(invoiceId?: string): Promise<void> {
    this.activeInvoiceId = invoiceId;
    this.stop();
    this.cb.onStatus('connecting', 'Minting secure voice session...');

    try {
      const tokenResp = await mintVoiceSession(invoiceId);
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      this.playbackCtx = new AudioContext({ sampleRate: 24000 });
      this.nextPlayTime = this.playbackCtx.currentTime;

      const ai = new GoogleGenAI({
        httpOptions: { apiVersion: 'v1beta' },
        apiKey: tokenResp.ephemeralToken,
      });

      this.session = await ai.live.connect({
        model: tokenResp.model,
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: { parts: [{ text: tokenResp.systemInstruction }] },
          tools: tokenResp.tools as never,
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
        callbacks: {
          onopen: () => {
            this.resetIdleTimer();
            this.cb.onStatus('listening', 'Connected · Ask in Hindi or English');
          },
          onmessage: (msg: LiveServerMessage) => {
            this.resetIdleTimer();
            if (msg.toolCall) {
              void this.handleToolCall(msg);
            }
            const sc = msg.serverContent;
            if (!sc) return;

            if (sc.interrupted) {
              this.clearPlaybackQueue();
              this.cb.onStatus('listening');
            }
            if (sc.modelTurn?.parts) {
              for (const part of sc.modelTurn.parts) {
                if (part.inlineData?.data) {
                  this.cb.onStatus('speaking');
                  this.enqueuePcm24k(part.inlineData.data);
                }
              }
            }
            if (sc.inputTranscription?.text) {
              this.emitEntry('owner', sc.inputTranscription.text);
            }
            if (sc.outputTranscription?.text) {
              this.emitEntry('munim', sc.outputTranscription.text);
            }
            if (sc.turnComplete) {
              this.cb.onStatus('listening');
            }
          },
          onerror: (err) => {
            this.cb.onStatus('fallback', err?.message || 'Live voice interrupted — use quick questions below');
            this.stop(false);
          },
          onclose: () => {
            this.cb.onStatus('idle');
            this.stop(false);
          },
        },
      });

      // Stream 16kHz PCM mic chunks
      this.captureCtx = new AudioContext();
      const source = this.captureCtx.createMediaStreamSource(this.mediaStream);
      this.processor = this.captureCtx.createScriptProcessor(4096, 1, 1);
      this.processor.onaudioprocess = (ev) => {
        if (!this.session) return;
        const floats = ev.inputBuffer.getChannelData(0);
        let peak = 0;
        for (let i = 0; i < floats.length; i += 8) {
          const v = Math.abs(floats[i]!);
          if (v > peak) peak = v;
        }
        this.cb.onLevel(Math.min(1, peak * 4));
        const pcm16 = downsampleTo16kInt16(floats, this.captureCtx?.sampleRate ?? 48000);
        const bytes = new Uint8Array(pcm16.buffer);
        this.session.sendRealtimeInput({
          audio: { data: bytesToBase64(bytes), mimeType: 'audio/pcm;rate=16000' },
        });
      };
      source.connect(this.processor);
      this.processor.connect(this.captureCtx.destination);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone or live voice unavailable';
      this.stop(false);
      this.cb.onStatus('fallback', `${msg} — tap a quick question below.`);
    }
  }

  /**
   * Sends a text question through the active Live session OR automatically falls back to `/api/voice/turn`.
   */
  async askQuestion(text: string, invoiceId?: string): Promise<void> {
    this.activeInvoiceId = invoiceId ?? this.activeInvoiceId;
    this.emitEntry('owner', text);

    if (this.session) {
      this.resetIdleTimer();
      this.session.sendRealtimeInput({ text });
      return;
    }

    // Tier-2 / Tier-3 grounded fallback
    this.cb.onStatus('speaking', 'Checking verified verdict...');
    try {
      const resp = await sendFallbackVoiceTurn({ text, invoiceId: this.activeInvoiceId });
      this.emitEntry('tool', `Checked backend: ${resp.toolCalled}()`);
      this.emitEntry('munim', resp.replyText);

      if (resp.replyAudioBase64) {
        const audio = new Audio(
          `data:${resp.replyAudioMimeType || 'audio/wav'};base64,${resp.replyAudioBase64}`,
        );
        void audio.play().catch(() => {});
      } else if ('speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utt = new SpeechSynthesisUtterance(resp.replyText);
          utt.lang = 'hi-IN';
          utt.rate = 1.02;
          window.speechSynthesis.speak(utt);
        } catch {
          // ignore speech synthesis restrictions
        }
      }
      this.cb.onStatus('idle');
    } catch (err) {
      this.cb.onStatus('error', err instanceof Error ? err.message : 'Voice lookup failed');
    }
  }

  /**
   * Cleanly closes mic capture, audio playback, and upstream Gemini Live WebSocket.
   */
  stop(setIdle = true): void {
    if (this.idleTimer !== null) {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.clearPlaybackQueue();
    if (this.processor) {
      this.processor.disconnect();
      this.processor = null;
    }
    if (this.captureCtx) {
      void this.captureCtx.close();
      this.captureCtx = null;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) track.stop();
      this.mediaStream = null;
    }
    if (this.session) {
      try {
        this.session.sendRealtimeInput({ audioStreamEnd: true });
        this.session.close();
      } catch {
        // ignore close errors
      }
      this.session = null;
    }
    this.cb.onLevel(0);
    if (setIdle) this.cb.onStatus('idle');
  }
}
