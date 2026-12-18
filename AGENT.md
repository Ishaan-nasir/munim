# AGENT.md: Munim (Gemini 4 Sprint, Google Gurugram, Fri 18 Dec 2026)

Read this whole file before writing code. The pitch deck that got us shortlisted is `Munim_Gemini_Sprint_Deck.pdf` in this folder.

## What we are building
**Munim: a voice-first fraud and risk check for Indian small businesses.**
An owner snaps a photo of a supplier bill (GST invoice, handwritten kacha bill, WhatsApp photo) or uploads a bank statement, then asks in Hindi or English: "Ye bill pay karun?" Munim extracts the bill, runs deterministic checks, gives a risk verdict, explains it by voice, and waits for the owner's yes. Nothing is paid or posted without the owner's approval.

## Pipeline
1. **Ingest**: image/PDF upload (web UI, mobile-friendly).
2. **Extract**: Gemini multimodal call with **structured output (JSON schema)**. Fields: supplier name, supplier GSTIN, buyer GSTIN, invoice number, invoice date, line items (description, HSN/SAC, qty, rate, taxable value, GST rate %, CGST/SGST/IGST), subtotal, tax total, grand total, amount in words, place of supply.
3. **Check (pure code, no LLM)**, each returns `{check, pass, severity, detail}`:
   - GSTIN format + **mod-36 checksum** (15 chars: 2-digit state code, 10-char PAN, entity no., 'Z', check char).
   - Line-item arithmetic: qty x rate = taxable value; sum of lines = subtotal; subtotal + tax = total (tolerance 1 rupee for rounding).
   - GST rate rules: rate in {0, 5, 12, 18, 28} (plus 0.25/3 for special goods); CGST = SGST = rate/2 for intra-state, IGST for inter-state (compare state codes of both GSTINs vs place of supply).
   - **Duplicate invoice**: same supplier GSTIN + invoice number already seen (Firestore lookup).
   - **Amount in words** matches grand total (write a deterministic Indian number-to-words: lakh/crore).
   - **Unusual amount** vs that supplier's history (e.g. > mean + 2 sd, or > 3x median) once history exists.
4. **Verdict**: code combines check results into LOW / MEDIUM / HIGH risk (deterministic weights).
5. **Explain**: Gemini turns the check results (JSON) into a short Hindi/English explanation. It may only restate numbers that code produced.
6. **Voice**: **Gemini Live API** for Hindi/English conversation ("Ye bill pay karun?", "Kya galat hai?"). Use function calling so the voice agent fetches verdicts from our backend instead of inventing them.
7. **Approve**: owner taps Approve / Reject; store decision in Firestore with timestamp.

## Hard rules
- **The LLM never computes money.** All arithmetic, tax and totals are in code, using integer paise (no floats). Gemini extracts and explains; code verifies.
- No payment or ledger write without the owner's explicit approval.
- Never commit secrets. API keys come from env vars / Secret Manager on Cloud Run. `.env` stays git-ignored.
- Keep it demo-first: the 60-second demo must work end to end before anything extra.

## Stack
- Gemini API (vision + structured output + function calling), Gemini Live API (voice), AI Studio for prompt testing.
- Backend: Node/TypeScript (Express) or Python (FastAPI), whichever is faster to ship. Deploy on **Cloud Run**.
- **Firestore** for invoices, supplier history, check results, approvals.
- Frontend: simple React/Vite page served from the same Cloud Run service (upload, result card with red flags, mic button, approve/reject).

## Deliverables (by 5 PM; final submission deadline Sat 19 Dec 11:59 PM IST)
1. Working **Cloud Run URL**.
2. **Public GitHub repo** (README with setup, architecture, demo steps).
3. **Architecture diagram** (Mermaid in README + PNG).
4. 60-second demo: snap a bill -> "Ye bill pay karun?" -> Munim flags a wrong GSTIN and a duplicate and says why.

## Build order (keep to this)
1. Extraction endpoint with JSON schema + one sample bill (by ~12:00).
2. All deterministic checks + unit tests with planted errors (by ~1:00).
3. Firestore + duplicate/history checks, verdict, explanation (by ~3:00).
4. Live API voice + approve button (by ~4:15).
5. Deploy to Cloud Run, README, diagram (by 5:00).

## Reference pipelines
To be added later. Ishaan will point you at the latest version of his earlier document-pipeline project (extraction, validation, eval harness) at the venue. Until then, build from this spec.

## Secrets
Never read, copy or commit any `.env` file, service-account JSON key or credentials file from other folders. Create fresh keys for this project.

## Pitch line
"Code verifies, Gemini explains, the owner decides."
