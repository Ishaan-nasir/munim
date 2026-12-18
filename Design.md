# Design.md — Munim Feature & Architecture Specification

> *"Code verifies, Gemini explains, the owner decides."*
> Living feature specification per the Gemini 4 Sprint guidelines. See [`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md) for C4 diagrams, capacity envelope, failure matrix, and agent `PILLARS`.

## Implemented & Planned Features

### 1. Pre-Extraction Triage (`server/src/gemini/triage.ts`)
- Uses **Gemini Decisions API (`gemini-decision-2`, `v1beta`)** with `0` output tokens.
- Evaluates 4 calibrated signals in one multimodal pass:
  - `doc_type` (`choice`: `gst_tax_invoice`, `kacha_bill`, `credit_note`, `purchase_order`, `not_a_bill`)
  - `legibility` (`score` 0..3)
  - `is_handwritten` (`noul` probability)
  - `prompt_injection_or_tamper` (`noul` probability)
- **Fallback:** Soft-open degrade on 503/timeout so extraction still runs.

### 2. Multimodal Structured Extraction (`server/src/gemini/extract.ts`)
- Uses **Gemini Interactions API (`v1`)** with `INVOICE_EXTRACTION_JSON_SCHEMA`.
- Routes printed GST bills to `gemini-4-hydrogen` (`thinking_level: "low"`) and handwritten/low-legibility *kacha* bills to `gemini-4-neon` (`thinking_level: "high"`).
- **Fallback:** Cross-model retry (`hydrogen` ↔ `neon` → `gemini-3.5-flash-lite`), returning `NEEDS_RETAKE` if unreadable.
- All currency, quantity, and tax fields cross the LLM boundary strictly as strings (`[ADR-001]`).

### 3. Deterministic Verification Engine (`server/src/checks/`)
- Zero LLM involvement; all math executes in `BigInt` integer paise (`1 ₹ = 100n paise`):
  1. **GSTIN format & mod-36 checksum** (`checks/gstin.ts`): 15-char shape + base-36 weighted checksum + allocated state codes (`01`–`38`).
  2. **Line-item & grand total arithmetic** (`checks/arithmetic.ts`): `qty × rate = taxableValue`, line sum `= subtotal`, `subtotal + tax + roundOff = grandTotal` (±₹1 rounding tolerance).
  3. **GST rate & intra/inter-state split** (`checks/gst-rules.ts`): permitted slabs `{0, 0.25, 3, 5, 12, 18, 28}%`, `CGST == SGST` for intra-state vs `IGST` for inter-state.
  4. **Duplicate invoice detection** (`checks/duplicate-key.ts` + Firestore): FY-aware invoice number canonicalization (`26-27 == FY26-27`, `25-26 != 26-27`).
  5. **Amount-in-words verification** (`checks/amount-in-words.ts`): deterministic Indian `lakh`/`lac`/`crore`/`paise` parser.
  6. **Supplier historical anomaly** (`checks/anomaly.ts`): flags totals `> mean + 2*SD` or `> 3× median` against approved supplier history.
- Combines results deterministically into `LOW`, `MEDIUM`, or `HIGH` risk (`checks/verdict.ts`).

### 4. Grounded Bilingual Explanation (`server/src/gemini/explain.ts` + `checks/numeral-guard.ts`)
- Generates crisp Hinglish (`hi`) and English (`en`) summaries from verified check JSON.
- Mechanically enforced by `verifyExplanationNumerals()` so no hallucinated rupee figures ever reach the owner.
- **Fallback:** `renderDeterministicExplanation()` renders natural Hinglish + English purely in code (<1ms).

### 5. Real-Time Hindi/English Voice (`server/src/gemini/live-session.ts`, `voice-fallback.ts`, `web/src/lib/live-voice.ts`)
- Primary: **`gemini-4-live` (`v1beta` WebSocket)** via single-use server-constrained Ephemeral Tokens (`uses: 1`, read-only tools `get_invoice_verdict`, `get_supplier_history`, `list_recent_bills`).
- Fallback 1: `POST /api/voice/turn` (`gemini-transcribe-1` + grounded reply + `gemini-3.8-flash-lite-tts` WAV).
- Fallback 2: 1-tap question chips (`"Ye bill pay karun?"`, `"Kya galat hai?"`) + Web Speech synthesis.

### 6. Explicit Human Approval Gate (`server/src/store/`, `POST /api/invoices/:id/decision`)
- Cloud Firestore Native (`asia-south1`, `(default)`) stores `invoices` and append-only `audit_events` inside atomic `runTransaction()` calls.
- No LLM tool or background process can approve, reject, or pay an invoice.
