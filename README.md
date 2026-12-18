<div align="center">

# ₹ Munim

### Code verifies, Gemini explains, the owner decides.

A voice-first fraud and risk check for Indian small businesses.
Snap a supplier bill—printed GST invoice, handwritten *kacha* bill, or WhatsApp photo—ask **"Ye bill pay karun?"** in Hindi or English, and get a straight, **code-verified** verdict spoken back before a single rupee leaves the account.

<br/>

![Deployment Status](https://img.shields.io/badge/Live_demo-TBD_%C2%B7_Cloud_Run_in_progress-0f172a?style=for-the-badge&logo=googlecloud&logoColor=white)

![Gemini API](https://img.shields.io/badge/Gemini_API-Vision_%2B_JSON-4285F4?style=flat-square&logo=googlegemini&logoColor=white)
![Gemini Live API](https://img.shields.io/badge/Gemini_Live_API-Hindi_%2F_English_Voice-1a73e8?style=flat-square&logo=googlegemini&logoColor=white)
![Cloud Run](https://img.shields.io/badge/deploy-Cloud_Run-0f9d58?style=flat-square&logo=googlecloud&logoColor=white)
![Firestore](https://img.shields.io/badge/database-Firestore-ffca28?style=flat-square&logo=firebase&logoColor=1f2937)
![React + Vite](https://img.shields.io/badge/frontend-React_%2B_Vite-149eca?style=flat-square&logo=react&logoColor=white)
![Track](https://img.shields.io/badge/track-Finance-7c3aed?style=flat-square)

<sub>Built at <b>Gemini 4 Sprint</b> · Google Gurugram · Delhi NCR · Track: <b>Finance</b></sub>

<br/><br/>

<img src="docs/media/hero-check.svg" width="880" alt="Munim scanning a Shree Balaji Traders GST invoice, verifying arithmetic and mod-36 GSTIN checksums in integer paise, speaking a Hindi HIGH RISK verdict over Gemini Live API, and recording the owner's Reject decision in Firestore"/>
<br/>
<sub><i>End-to-end verification: Gemini Vision extracts the bill, deterministic code catches the invalid GSTIN checksum and duplicate invoice in integer paise, Munim explains the flags in Hindi voice, and the owner explicitly approves or rejects.</i></sub>

</div>

---

## Contents

[The problem](#-the-problem) ·
[What Munim does](#-what-munim-does) ·
[See it in action](#-see-it-in-action) ·
[The 60-second demo](#-the-60-second-demo) ·
[Verification engine](#-deterministic-verification-engine) ·
[Architecture](#-architecture) ·
[Tech stack](#-tech-stack) ·
[Getting started](#-getting-started) ·
[Roadmap](#-roadmap) ·
[Author](#-author)

---

## 🧩 The problem

Indian small business owners approve supplier payments every day between shop-floor calls, deliveries, and cash-flow pressure. That workflow breaks in three predictable ways:

1. **Paper runs the books.** Suppliers send printed GST invoices, handwritten *kacha* bills, and crooked WhatsApp photos of both.
2. **Nobody is checking.** Fake or mistyped GSTINs, wrong GST slabs, line items that don't add up, and the exact same bill paid twice all slip through. Most SMBs have no accountant watching day to day.
3. **Dashboards don't fit.** Owners are busy and many are not comfortable navigating English accounting software. They will talk to their phone in Hindi.

> *"Ye bill pay karun?"* should get a straight, correct answer in five seconds.

**Munim splits the job cleanly.** Gemini reads messy bills and talks to the owner like a trusted accountant; deterministic code checks every rupee, checksum, tax split, and duplicate record before anything is spoken aloud.

---

## ✨ What Munim does

<table>
<tr>
<td width="50%" valign="top">

### 📸 Capture & structured extraction
- Mobile-friendly web upload for supplier bill photos (printed GST invoices, handwritten *kacha* bills, WhatsApp forwards) and PDFs.
- **Gemini multimodal extraction** with a strict **JSON Schema** structured output: supplier/buyer GSTINs, invoice number and date, HSN/SAC line items, quantities, rates, tax splits, totals, amount in words, and place of supply.

</td>
<td width="50%" valign="top">

### 🧮 Pure-code verification (integer paise)
- Six independent, deterministic checks run in backend code—**zero LLM involvement in the math**.
- All money is stored and computed in **integer paise** (no floating-point rounding bugs).
- Each check returns a uniform `{ check, pass, severity, detail }` record, combined into a deterministic `LOW` / `MEDIUM` / `HIGH` risk verdict.

</td>
</tr>
<tr>
<td valign="top">

### 🎙️ Hindi & English voice (Gemini Live API)
- Ask naturally in Hindi, English, or Hinglish: *"Ye bill pay karun?"*, *"Kya galat hai?"*
- Uses **function calling** so the live voice agent fetches the verified check results directly from the backend instead of inventing numbers.
- Gemini only narrates figures that code already computed.

</td>
<td valign="top">

### ✋ Explicit owner approval gate
- Result card surfaces every red flag alongside the extracted bill fields and risk tier.
- Nothing is paid, posted, or written to a ledger automatically.
- The owner explicitly taps **Approve** or **Reject**; the decision is recorded in **Cloud Firestore** with a timestamp and full check snapshot.

</td>
</tr>
</table>

> [!IMPORTANT]
> **Core design invariant:** The LLM never computes money. Gemini extracts and explains; deterministic code verifies; the owner decides.

---

## 🎬 See it in action

<div align="center">

<img src="docs/media/checks.svg" width="880" alt="Munim deterministic verification engine: Gemini Vision outputs structured JSON, the backend casts currency to integer paise with zero LLM math, runs all six independent checks, and calculates a deterministic HIGH RISK verdict"/>
<br/>
<sub><b>1. Pure-code verification (integer paise):</b> Gemini extracts raw bill fields into JSON; backend code casts rupees to integer paise, runs all six independent checks, and computes a reproducible risk verdict with zero LLM math.</sub>

<br/><br/>

<img src="docs/media/voice-approve.svg" width="880" alt="Munim Gemini Live API voice and owner approval gate: owner asks in Hindi, Live API calls get_invoice_verdict on the backend, narrates only verified flags, and writes the owner's Reject decision with timestamp to Firestore"/>
<br/>
<sub><b>2. Grounded Hindi/English voice &amp; owner approval gate:</b> Gemini Live API fetches the backend verdict via function calling before speaking, narrates only code-verified flags, and waits for an explicit owner tap before recording the timestamped audit trail in Cloud Firestore.</sub>

<br/><br/>

<sub>Animated SVGs generated with pure Python stdlib SMIL via [`docs/media/make_svgs.py`](docs/media/make_svgs.py).</sub>

</div>

---

## 🎬 The 60-second demo

The sprint MVP is built end to end around a single 60-second verification flow using real Gemini API calls (no hardcoded output):

1. **Snap & upload a bill.** Upload a supplier invoice containing two planted red flags: a mistyped GSTIN (invalid mod-36 check character) and an invoice number already paid to that supplier.
2. **Ask out loud.** Tap the mic and ask: *"Ye bill pay karun?"*
3. **Extract & verify.** Gemini extracts the invoice into structured JSON. The deterministic engine runs all six checks in integer paise, catching both the **invalid GSTIN checksum** and the **duplicate invoice** in Firestore, and computes a `HIGH` risk verdict.
4. **Hear the verdict.** Over **Gemini Live API**, Munim fetches the backend verdict via function calling and explains both issues in plain Hindi/English—telling the owner *not* to pay yet and exactly why.
5. **Decide.** The owner reviews the red flags on the result card and taps **Approve** or **Reject**. Firestore stores the decision with its timestamp.

---

## 🔍 Deterministic verification engine

Munim is a **hybrid system**. Language models handle messy real-world inputs (bill photos, natural speech) and clear human explanations; pure code owns every mathematical and compliance claim.

### Division of labour

| Responsibility | Handled by | Why |
|---|---|---|
| Read bill photo / PDF into fields | **Gemini API** (multimodal + structured JSON schema) | Handles printed GST layouts, skewed WhatsApp photos, and handwritten *kacha* bills. |
| Checksums, arithmetic, GST rules, duplicates, anomalies | **Pure backend code** (integer paise) + **Firestore** | 100% deterministic, auditable, unit-testable, and immune to LLM arithmetic errors. |
| Risk tier (`LOW` / `MEDIUM` / `HIGH`) | **Pure backend code** (deterministic weights) | Reproducible scoring from check severities; never left to model discretion. |
| Hindi / English explanation & live voice | **Gemini API** + **Gemini Live API** (with function calling) | Speaks clearly in the owner's language while strictly restating code-verified values. |
| Final payment decision | **Business owner** (Approve / Reject UI) | Human-in-the-loop gate; no automatic payment or ledger mutation. |

### The 6 deterministic checks

Every check returns a structured result: `{ check, pass, severity, detail }`.

| # | Check | What the code verifies |
|---|---|---|
| 1 | **GSTIN format & mod-36 checksum** | Validates the 15-character structure (2-digit state code, 10-character PAN, entity number, literal `'Z'`, check character) and recomputes the **mod-36 checksum** character. |
| 2 | **Line-item & grand total arithmetic** | Runs all math in **integer paise** (no floats): `qty × rate = taxable_value`, sum of line items `= subtotal`, and `subtotal + tax_total = grand_total` (allowing ₹1 / 100 paise rounding tolerance). |
| 3 | **GST rate & CGST/SGST vs IGST rules** | Checks that tax rates fall in valid GST slabs `{0, 5, 12, 18, 28}%` (plus `{0.25, 3}%` for special goods) and enforces intra-state (`CGST = SGST = rate / 2`) vs. inter-state (`IGST = rate`) by comparing supplier and buyer GSTIN state codes against place of supply. |
| 4 | **Duplicate invoice detection** | Queries **Firestore** for an existing bill matching the same `supplier_gstin` + `invoice_number` to catch double-billing before payment. |
| 5 | **Amount-in-words verification** | Converts the grand total using a deterministic **Indian numbering system** converter (lakh / crore) and verifies it matches the bill's written amount in words. |
| 6 | **Supplier historical anomaly** | Compares the grand total against that supplier's prior bills in Firestore once history exists, flagging statistical outliers (e.g. `> mean + 2 SD` or `> 3× median`). |

### Risk verdict tiers

Deterministic weights combine the six check outputs into one of three tiers:

| Verdict | Meaning | Typical triggers |
|---|---|---|
| **LOW** | All checks passed; no anomalies detected | Valid GSTIN, matching totals and tax split, no duplicate, normal amount for supplier |
| **MEDIUM** | Minor discrepancy or caution worth a quick look | Historical amount spike, missing optional metadata, or minor wording mismatch |
| **HIGH** | Hard fraud or compliance red flag—do not pay blindly | Invalid GSTIN checksum, duplicate invoice number, broken arithmetic, or invalid GST rate / state tax split |

<details>
<summary><b>Structured extraction schema fields</b> (Gemini multimodal output)</summary>

<br/>

The extraction step constrains Gemini to a typed JSON schema capturing:

- **Parties & metadata:** `supplier_name`, `supplier_gstin`, `buyer_gstin`, `invoice_number`, `invoice_date`, `place_of_supply`
- **Line items (`[]`):** `description`, `hsn_sac`, `qty`, `rate`, `taxable_value`, `gst_rate_pct`, `cgst`, `sgst`, `igst`
- **Totals:** `subtotal`, `tax_total`, `grand_total`, `amount_in_words`

All currency fields are converted to **integer paise** at the backend boundary before any verification check executes.

</details>

---

## 🧱 Architecture

```mermaid
flowchart TD
  subgraph Client["Mobile-friendly Web UI (React + Vite)"]
    ING["1. Ingest: Upload GST invoice, kacha bill photo, or PDF"]
    VOX["6. Voice: Hindi/English mic via Gemini Live API"]
    APP["7. Owner Approval: Review red flags and tap Approve or Reject"]
  end

  subgraph Gemini["Google Gemini APIs"]
    EXT["2. Extract: Gemini Multimodal -> Structured JSON Schema"]
    EXP["5. Explain: Gemini turns verified check JSON into Hindi/English"]
    LIVE["Gemini Live API (Voice + Function Calling)"]
  end

  subgraph Core["Cloud Run Backend (Pure Code, Zero LLM in Math)"]
    CHK["3. Deterministic Verification Engine (6 checks in integer paise)"]
    VRD["4. Risk Verdict: Deterministic weights -> LOW / MEDIUM / HIGH"]
  end

  FS[("Cloud Firestore: Invoices, Supplier History, Check Results, Approvals")]

  ING --> EXT
  EXT -->|"Structured bill JSON"| CHK
  CHK <-->|"Duplicate and supplier history lookup"| FS
  CHK -->|"Check results: check, pass, severity, detail"| VRD
  VRD -->|"Verified verdict JSON"| EXP
  EXP -->|"Grounded Hindi/English summary"| APP
  VOX <-->|"Bidirectional audio"| LIVE
  LIVE -->|"Function call to fetch verdict"| VRD
  VRD -->|"Verified facts only"| LIVE
  APP -->|"Timestamped Approve / Reject"| FS
```

### Hard engineering rules

From [`AGENT.md`](AGENT.md):

- **The LLM never computes money.** All arithmetic, GST calculations, checksums, and totals run in backend code using integer paise (no floats). Gemini extracts and explains; code verifies.
- **No payment or ledger write without explicit owner approval.** Munim only recommends and records the owner's Approve / Reject decision.
- **Zero hardcoded secrets.** API keys and cloud credentials come exclusively from environment variables locally and Secret Manager / ADC on Cloud Run. `.env` files and service-account keys are git-ignored.
- **Real API calls end to end.** No hardcoded demo verdicts or mocked Gemini responses.

---

## 🧰 Tech stack

| Layer | Technology | Role |
|---|---|---|
| **Multimodal & structured extraction** | [Gemini API](https://ai.google.dev/) (Vision + Structured Output + Function Calling) | Extracts invoice fields into a strict JSON schema and narrates verified check results in Hindi/English |
| **Real-time voice** | [Gemini Live API](https://ai.google.dev/) | Low-latency Hindi/English voice conversation grounded in backend verdicts via function calling |
| **Prompt & schema iteration** | [Google AI Studio](https://aistudio.google.com/) | Prompt tuning and structured-output testing against Indian GST and *kacha* bill samples |
| **Verification & API backend** | Node.js / TypeScript (Express) or Python (FastAPI) | Hosts the deterministic verification engine (integer paise), Gemini orchestration, and Firestore integration |
| **Frontend** | [React](https://react.dev/) + [Vite](https://vite.dev/) | Mobile-friendly single-page UI (bill upload, red-flag result card, mic button, Approve / Reject) served from the same Cloud Run service |
| **Database** | [Cloud Firestore](https://firebase.google.com/docs/firestore) | Stores extracted invoices, supplier payment history, check outputs, review queue, and timestamped approvals |
| **Hosting** | [Google Cloud Run](https://cloud.google.com/run) | Live deployment (`TBD — Cloud Run deployment in progress`) |

---

## 🚀 Getting started

> [!NOTE]
> **Sprint status:** Munim is being built live during the **Gemini 4 Sprint** (Google Gurugram, Fri 18 Dec 2026). This repository currently contains the engineering specification ([`AGENT.md`](AGENT.md)) and pitch deck ([`Munim_Gemini_Sprint_Deck.pdf`](Munim_Gemini_Sprint_Deck.pdf)); the application scaffold, unit tests, and Cloud Run deployment are actively being added during the sprint. Live Cloud Run URL: **TBD (Cloud Run deployment in progress)**.

### Prerequisites

- **Node.js 20+** (for the React + Vite frontend and Express backend, if TypeScript) and/or **Python 3.11+** (if FastAPI backend)
- A **Gemini API key** from [Google AI Studio](https://aistudio.google.com/)
- A **Google Cloud project** with **Cloud Firestore** and **Cloud Run** enabled (for duplicate/history checks and deployment)

### Environment variables

Copy `.env.example` to `.env` once the app scaffold is initialized (never commit `.env` or any credential JSON—both are blocked in [`.gitignore`](.gitignore)).

| Variable | Required | Purpose |
|---|:---:|---|
| `GEMINI_API_KEY` | ✅ | Authenticates Gemini API (multimodal extraction, explanations, Gemini Live API) |
| `GOOGLE_CLOUD_PROJECT` | ✅ | GCP project ID hosting Firestore and Cloud Run |
| `FIRESTORE_DATABASE_ID` | | Firestore database ID (defaults to `(default)`) |
| `GOOGLE_APPLICATION_CREDENTIALS` | | Local development only: path to service-account key (on Cloud Run, use ADC / Secret Manager instead) |
| `PORT` | | HTTP server port (defaults to `8080` for Cloud Run compatibility) |

Example `.env` placeholder template:

```bash
GEMINI_API_KEY=your_gemini_api_key_here
GOOGLE_CLOUD_PROJECT=your_gcp_project_id
FIRESTORE_DATABASE_ID=(default)
PORT=8080
```

### Local development (once scaffold is committed)

```bash
# 1. Clone the repository
git clone https://github.com/Ishaan-nasir/munim.git
cd munim

# 2. Configure local environment variables (never commit .env)
cp .env.example .env

# 3. Install dependencies and start the app (exact scripts finalized with the sprint scaffold)
# Frontend (React + Vite) & Backend (Express or FastAPI)
# Check package.json / requirements.txt once committed:
#   - Run unit tests for all 6 deterministic checks (with planted errors)
#   - Start local dev server (serving frontend + backend API)
```

### Deployment (Cloud Run)

The React + Vite frontend and verification backend are packaged into a single **Cloud Run** service, with `GEMINI_API_KEY` injected via Google Cloud Secret Manager (never baked into the container image).

- **Live URL:** `TBD (Cloud Run deployment in progress)`

> [!IMPORTANT]
> Browser microphone access for **Gemini Live API** requires a secure context (`HTTPS` on Cloud Run, or `localhost` during local development).

---

## 🚦 Roadmap

<table>
<tr><th>🏗️ Sprint MVP (In progress)</th><th>🔭 Post-sprint</th></tr>
<tr>
<td valign="top">

- Multimodal bill extraction endpoint with strict JSON Schema
- All 6 deterministic checks in integer paise + unit tests with planted errors
- Firestore persistence for invoices, duplicate detection, and supplier history
- Deterministic `LOW` / `MEDIUM` / `HIGH` risk verdict + grounded Hindi/English explanation
- Gemini Live API Hindi/English voice interface with function calling
- Mobile-friendly React + Vite UI with Approve / Reject audit trail
- Single-service Cloud Run deployment + PNG architecture diagram

</td>
<td valign="top">

- **WhatsApp front end:** forward supplier bill photos directly from WhatsApp chats
- **Bank statement reconciliation:** upload bank PDFs and match payouts against approved bills
- **Supplier risk scores over time:** track repeat red flags, GSTIN mismatches, and billing anomalies per vendor

</td>
</tr>
</table>

---

## 👤 Author

**Ishaan Nasir** · B.Tech CSE, Manipal University Jaipur · [LinkedIn](https://linkedin.com/in/ishaan-nasir) · [@Ishaan-nasir](https://github.com/Ishaan-nasir)

- 📄 Engineering specification & sprint build plan: [`AGENT.md`](AGENT.md)
- 📽️ Shortlisted pitch deck: [`Munim_Gemini_Sprint_Deck.pdf`](Munim_Gemini_Sprint_Deck.pdf)

---

<div align="center">
<sub>Code verifies · Gemini explains · the owner decides.</sub>
</div>
