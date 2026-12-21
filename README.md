<div align="center">

<img src="brand/mark.svg" width="76" alt="Munim Geometric Ledger-Shield Monogram"/>

# Munim

### Code verifies, Gemini explains, the owner decides.

A voice- and vision-first AI CFO & payment shield for Indian small businesses.
Point your live camera or share your screen on **"Ye bill pay karun?"**, scan an entire messy folder to fill ledger gaps, or auto-reconcile bank debit/credit alerts from Gmail—all verified in pure **BigInt integer paise** before a single rupee moves.

<br/>

[![Demo Video](https://img.shields.io/badge/Watch-Demo_Video-C9A55C?style=for-the-badge&logo=youtube&logoColor=141A16)](https://youtu.be/G73keQlGrvE)
[![Android APK](https://img.shields.io/badge/Download-Android_APK-0F3321?style=for-the-badge&logo=android&logoColor=white)](https://munim-cwwm3j2fea-el.a.run.app/munim-app.apk)
[![Live Demo](https://img.shields.io/badge/Cloud_Run-Rehosting_Soon-5C625D?style=for-the-badge&logo=googlecloud&logoColor=white)](https://munim-cwwm3j2fea-el.a.run.app)

![Gemini 4](https://img.shields.io/badge/Gemini_4-Helium_%2B_Hydrogen_%2B_Neon-4285F4?style=flat-square&logo=googlegemini&logoColor=white)
![Gemini Decision 2](https://img.shields.io/badge/Gate-gemini--decision--2-1a73e8?style=flat-square&logo=googlegemini&logoColor=white)
![Gemini Live API](https://img.shields.io/badge/Live_Voice_%2B_Vision-gemini--4--live-0F3321?style=flat-square&logo=googlegemini&logoColor=white)
![Cloud Run](https://img.shields.io/badge/deploy-Cloud_Run-0f9d58?style=flat-square&logo=googlecloud&logoColor=white)
![Firestore](https://img.shields.io/badge/database-Firestore-ffca28?style=flat-square&logo=firebase&logoColor=1f2937)
![React + Vite](https://img.shields.io/badge/frontend-React_%2B_Vite-149eca?style=flat-square&logo=react&logoColor=white)

<sub>Built at <b>Gemini 4 Sprint</b> · Google Gurugram · Delhi NCR · Track: <b>Finance</b> · Brand Identity: [`brand/BRAND.md`](brand/BRAND.md)</sub>

<br/><br/>

<img src="docs/media/usage-voice-flow.gif" width="820" alt="Step-by-step Munim voice workflow: tap mic on mobile Home, live VoicePill dictation, ThoughtLine ledger lookup across 38 Firestore nodes, and verified answer with sources"/>
<br/>
<sub><b>How it works — Ask by voice:</b> Tap the mic in Hindi or English → <code>gemini-4-live</code> transcribes &amp; queries 38 indexed Firestore nodes → returns exact <code>BigInt</code> paise figures with clickable sources.</sub>

</div>

---

## Contents

[The problem](#-the-problem) ·
[What Munim does](#-what-munim-does) ·
[Brand identity](#-brand-identity) ·
[See it in action](#-see-it-in-action) ·
[The 60-second demo](#-the-60-second-demo) ·
[Deterministic verification engine](#-deterministic-verification-engine) ·
[Architecture](#-architecture) ·
[Tech stack](#-tech-stack) ·
[Getting started](#-getting-started) ·
[Shipped capabilities](#-shipped-capabilities)

---

## 🧩 The problem

Indian small business owners approve supplier payments every day between shop-floor calls, deliveries, and cash-flow pressure. That workflow breaks in four predictable ways:

1. **Paper and WhatsApp forwards run the books.** Suppliers send printed GST invoices, handwritten *kacha* bills, skewed phone photos, and unorganized desktop folders.
2. **Nobody catches hidden traps before NEFT goes out.** Mistyped GSTIN check characters, broken arithmetic, PO numbers stuffed into totals, wrong CGST/SGST vs. IGST state splits, and bills already debited via bank alert slip through unnoticed.
3. **Accounts sit in scattered silos.** PDF bills sit in Gmail, UTR debit/credit alerts sit in bank emails, receivables sit in CSV sheets, and tax filings sit out of sync.
4. **Dashboards don't fit on a shop floor.** Owners don't open spreadsheets mid-delivery—they will talk to their phone in Hinglish or point their camera at a paper bill.

> *"Ye bill pay karun?"* should get a code-verified answer in seconds—whether uploaded, scanned from a folder, reconciled from Gmail bank alerts, or shown live on camera.

---

## ✨ What Munim does

<table>
<tr>
<td width="50%" valign="top">

### 🎙️ Live Voice + Camera + Screenshare (`gemini-4-live`)
- Full-screen Gemini-Mobile–style Live overlay with **Camera**, **Flip Camera**, **Screen Share**, **Mute**, and **End Call**.
- Streams ~1 fps frames directly to `gemini-4-live`, which calls `verify_live_frame` on demand to run full Bill Shield verification on the live video frame and pop an **inline Approve / Reject card** inside the call.
- 12 `NON_BLOCKING` function declarations query live Payables, Receivables, GST filings, 13-week Cash Forecast, Business Memory, and Gmail Bank Alerts in Hinglish or English.

</td>
<td width="50%" valign="top">

### 🏦 Gmail + Last-4 Bank/Card Alert Pipeline
- Modeled on Clyve `v3`: register bank/card last-4 digits (`HDFC **4821`, `ICICI **9104`), connect read-only `gmail.readonly` OAuth (AES-256-GCM token vault in Firestore), or run 1-tap **Business Inbox Sync**.
- Enforces strict **SPF + DKIM** sender checks and prompt-injection screening on every incoming email.
- Imports PDF/image bill attachments straight into Bill Shield, raises `HIGH` **`bank_debit_match`** duplicate alerts against unpaid supplier bills, and surfaces **1-tap `Confirm Paid`** matches on customer Receivables.

</td>
</tr>
<tr>
<td valign="top">

### 📁 Smart Folder & Batch Gap-Filler (`/api/ingest/batch-scan`)
- Drop an entire directory (`webkitdirectory`) or up to 20 mixed files in one sweep.
- `gemini-decision-2` gates every image/PDF at **0 output tokens** to skip non-financial clutter cleanly (`ignoredNonFinancialCount`) while `.csv` ledgers import deterministically via `0-LLM BigInt CSV`.
- Automatically routes supplier bills, receivables, GST returns, bank alerts, and business rules to fill workspace ledger gaps.

</td>
<td valign="top">

### 🧮 Pure-Code Bill Shield (`BigInt` integer paise)
- Triaged in milliseconds by `gemini-decision-2` -> extracted via `gemini-4-helium` (fallback `gemini-4-hydrogen` / `gemini-3.5-flash-lite`) or escalated to `gemini-4-neon` for handwritten *kacha* / low-legibility scans.
- Runs **all verification checks in deterministic TypeScript `BigInt` paise** with strict numeral-guard enforcement before narration.
- Explicit owner gate: nothing pays or closes out without the owner's tap.

</td>
</tr>
</table>

> [!IMPORTANT]
> **Core design invariant:** The LLM never computes money. `gemini-decision-2` gates and triages, `gemini-4-helium` / `gemini-4-neon` extract, deterministic TypeScript `BigInt` code verifies every rupee and GST rule, and the owner decides.

---

## 🎨 Brand identity

Munim uses an original editorial fintech visual system documented in [`brand/BRAND.md`](brand/BRAND.md) and [`brand/brand-kit.html`](brand/brand-kit.html) (with synced Stitch canvas kit):

- **Geometric Ledger-Shield `"M"` Mark:** Double-page folded paper ledger (`#F5EFE6` Warm Khadi Paper) cradled inside a protective architectural shield (`#0F3321` Deep Forest Ink) split by a brushed brass spine & balance keystone (`#C9A55C`), at [`brand/mark.svg`](brand/mark.svg) and [`brand/wordmark.svg`](brand/wordmark.svg).
- **Color Palette:** Forest Ink `#0F3321`, Khadi Paper `#F5EFE6`, Muted Brass `#C9A55C`, Ink Charcoal `#141A16`, Amber Risk `#B45309`, Vermilion Flag `#B91C1C`.
- **Consistent Everywhere:** Web favicon & PWA icons, Auth screen, Sidebar Drawer, Live Overlay, Android Adaptive Launcher (`ic_launcher.xml`), and `munim-app.apk`.

---

## 🎬 See it in action

<div align="center">

<img src="docs/media/usage-bill-check.gif" width="820" alt="Deterministic Bill Shield checking Shree Balaji Traders INV-2026-0418: GSTIN mod-36 FAIL, duplicate FAIL, line-item math PASS, GST split PASS, stamping HIGH RISK and holding NEFT payout"/>
<br/>
<sub><b>1. Bill Shield verification flow.</b> Pure TypeScript checks run in integer paise (<code>4956000n</code>) — catching invalid GSTIN check digits and FY duplicates before any NEFT payout leaves the account.</sub>

<br/><br/>

<img src="docs/media/usage-bank-match.gif" width="820" alt="Gmail read-only HDFC **4821 debit email alert matching unpaid invoice INV-2026-0418 by exact paise (4956000n) and triggering bank_debit_match duplicate shield"/>
<br/>
<sub><b>2. Gmail last-4 bank alert matching.</b> Verified SPF/DKIM debit alerts on saved digits (<code>HDFC **4821</code>, <code>ICICI **9104</code>) match pending bills in exact paise to block double payments and surface 1-tap customer credit confirmations.</sub>

<br/><br/>

<sub>High-resolution stills: <a href="docs/media/hero-showcase.png">Hero showcase</a> · <a href="docs/media/showcase-home-voice.png">Advisor Home &amp; VoicePill</a> · <a href="docs/media/showcase-agent-dark.png">Ledger Agent &amp; Dark Mode</a></sub>

</div>

---

## 🎬 The 60-second demo

Watch the **2-minute phone walkthrough: [youtu.be/G73keQlGrvE](https://youtu.be/G73keQlGrvE)**.

> [!NOTE]
> The sprint lab GCP project (`geminisprint26del-4687`) went offline after the event window closed; migration to a fresh Cloud Run deployment is queued. Full source, signed APK ([`android/munim-app.apk`](android/munim-app.apk)), and the demo video remain available below.

When running live (or locally against the pre-seeded Cloud Firestore workspace `ishaan@nasirelectricals.in`):

1. **Overview & Bank Radar:** Open **Overview** (`Dashboard`) to inspect live cash (`₹6,40,000`), net inflows/outflows, and matched Gmail bank alert radar (`HDFC **4821`, `ICICI **9104`).
2. **Snap / Live Camera Check (`gemini-4-live`):** Start **Voice / Live Mode**, switch on **Camera** or **Share Screen**, point at a supplier invoice, and ask *"Ye bill pay karun?"* — `gemini-4-live` invokes `verify_live_frame`, catches any invalid GSTIN checksum or `bank_debit_match` UTR conflict, explains it in Hinglish, and shows an inline **Approve / Reject** card.
3. **Folder Gap-Filler (`gemini-decision-2`):** Open **Bills** -> **Scan Folder** to batch-ingest mixed CSVs, PDFs, and random junk images—`gemini-decision-2` drops junk with **0 extraction tokens** while populating Payables, Receivables, and Memory.
4. **Receivables 1-Tap Bank Credit Match:** Open **Receivables** to see the green verified **`ICICI Bank **9104` CREDIT `₹68,500` (`Sharma Hardware & Electricals`)** match banner ready for 1-tap **Confirm Paid**.

---

## 🔍 Deterministic verification engine

### Division of labour

| Responsibility | Handled by | Why |
|---|---|---|
| Fast triage & folder gate | **`gemini-decision-2`** | Zero-output-token classification, legibility scoring (0–3), handwritten detection, prompt-injection screening, and junk filtering |
| Primary printed & bank-alert extraction | **`gemini-4-helium`** (`thinking: minimal`) -> **`gemini-4-hydrogen`** -> **`gemini-3.5-flash-lite`** | Verified verbatim field & GST breakdown extraction in strict JSON Schema |
| Handwritten / degraded escalation | **`gemini-4-neon`** | Escalated automatically when `legibilityScore < 1.8` or handwritten *kacha* bill is flagged |
| Checksums, arithmetic, GST, duplicates, UTR alerts | **Pure TypeScript (`BigInt` integer paise)** + **Firestore** | 100% deterministic, immune to float rounding or LLM math hallucinations |
| Voice, live camera/screen & Hinglish explanations | **`gemini-4-live`** + **`gemini-4-helium`** + **Numeral Guard** | Speaks clearly while strictly verified against code-computed rupees |
| Final payment & credit decision | **Business owner** | Explicit Approve / Reject / Confirm Paid human-in-the-loop gate |

### Verification checks (`{ check, pass, severity, detail }`)

| # | Check | What the code verifies |
|---|---|---|
| 1 | **GSTIN format & mod-36 checksum + state check** | Validates 15-char GSTIN, ISO 7064 mod-36 checksum, allocated Indian GST state code (`01`–`38`, `97`), and 3-layer GSTIN registry shielding |
| 2 | **Line-item & grand total arithmetic** | Exact `BigInt` paise check: `qty × rate = taxable_value`, sum of lines `= subtotal`, `subtotal + tax_total = grand_total` |
| 3 | **Date-aware GST & tax split** | Date-aware GST slabs + Place of Supply precedence enforcing intra-state (`CGST = SGST`) vs. inter-state (`IGST`) |
| 4 | **Duplicate invoice detection** | Queries **Firestore** for matching FY-normalized GSTIN + invoice number + supplier-name fallback key |
| 5 | **Bank Debit UTR duplicate shield (`bank_debit_match`)** | Flags `HIGH` risk when a verified **SPF/DKIM** `DEBIT` email on saved last-4 digits already paid the same counterparty & exact paise total |
| 6 | **Amount in words, dates & supplier anomaly** | Deterministic Indian lakh/crore word converter, FY date sanity, TDS s.194C/194J flags, and statistical outlier detection (`> mean + 2 SD` or `> 3× median`) |

---

## 🧱 Architecture

<div align="center">

<img src="docs/media/architecture.png" width="880" alt="Munim system architecture diagram showing React SPA, Cloud Run Express 5 + BigInt paise verification engine, Cloud Firestore, Secret Manager, and Gemini 4 APIs"/>
<br/>
<sub><b>System Architecture:</b> React SPA + Android APK + Express 5 (<code>BigInt</code> paise engine) on Cloud Run (<code>asia-south1</code>), Cloud Firestore persistence, Secret Manager, and Gemini 4 APIs.</sub>

</div>

<details>
<summary><b>Interactive Mermaid architecture flow (Gemini 4 + Live Vision + Gmail UTR Pipeline)</b></summary>

```mermaid
flowchart TD
  subgraph Client["Web PWA & Android APK (Beige + Forest Ink Editorial UI)"]
    ING["Bills & Folder Gap-Filler: Camera / PDF / Batch Folder"]
    LIVEUI["Gemini Live Overlay: Voice + 1fps Camera / Screen Share"]
    RECV["Receivables & Review Queue: 1-Tap Bank Match / Approve / Reject"]
  end

  subgraph Gemini["Google Gemini 4 Stack"]
    DEC["gemini-decision-2 (0-Token Folder Gate & Triage)"]
    EXT["gemini-4-helium / gemini-4-hydrogen -> Escalate: gemini-4-neon"]
    LIVE["gemini-4-live (12 NON_BLOCKING Tools incl. verify_live_frame)"]
  end

  subgraph Core["Cloud Run Backend (Express 5 + Pure Code, Zero LLM Math)"]
    CHK["Deterministic Verification Engine (BigInt Paise + 6 Checks)"]
    GMAIL["Gmail Read-Only Sync + SPF/DKIM + Last-4 Bank UTR Matcher"]
    VRD["Risk Verdict & Balance Engine -> LOW / MEDIUM / HIGH"]
  end

  FS[("Cloud Firestore: Invoices, Receivables, GST, Brain Facts, Bank Alerts & AES-256-GCM Token Vault")]

  ING --> DEC
  DEC -->|"Skip junk (0 tokens) / Keep financial"| EXT
  EXT -->|"Structured JSON"| CHK
  GMAIL -->|"SPF/DKIM verified bank DEBIT/CREDIT + attachments"| CHK
  CHK <-->|"Duplicates, history & bank UTR lookup"| FS
  CHK --> VRD
  VRD --> RECV
  LIVEUI <-->|"Bidirectional audio + 1fps video frames"| LIVE
  LIVE <-->|"verify_live_frame + ledger tools"| VRD
  RECV -->|"Owner Approve / Reject / Confirm Paid"| FS
```

</details>

---

## 🧰 Tech stack

| Layer | Technology | Role |
|---|---|---|
| **Decision gate & folder triage** | **`gemini-decision-2`** (`v1beta`) | Sub-second 0-output-token document classification, legibility scoring, handwritten & tamper detection |
| **Multimodal & reasoning models** | **`gemini-4-helium`** (primary) · **`gemini-4-hydrogen`** · **`gemini-4-neon`** · **`gemini-3.5-flash-lite`** | High-accuracy structured invoice, bank alert & ledger extraction + grounded Hinglish summaries |
| **Real-time voice & vision** | **`gemini-4-live`** (`en-in-advisor-3` / `hi-in-advisor-12`) | Live bidirectional voice + camera/screen sharing with 12 `NON_BLOCKING` backend tools (`verify_live_frame`, `get_bank_alerts_and_inbox`, etc.) |
| **Gmail & UTR pipeline** | Gmail API (`gmail.readonly`) + Node `crypto` AES-256-GCM | Last-4 account/card alert matching, SPF/DKIM & injection checks, and attachment ingestion |
| **Verification & API backend** | Node.js 22 / TypeScript (Express 5) | `BigInt` paise verification engine, 13-week cash forecast, MSME s.16 calculator, GSTR-3B ITC reconciliation |
| **Frontend & Mobile APK** | [React](https://react.dev/) + [Vite](https://vite.dev/) + [Android APK](android/munim-app.apk) | Editorial Beige & Forest Ink PWA + signed Android APK (`/munim-app.apk`) |
| **Database & Hosting** | [Cloud Firestore](https://firebase.google.com/docs/firestore) & [Cloud Run](https://munim-cwwm3j2fea-el.a.run.app) | `asia-south1` container with Secret Manager `GEMINI_API_KEY` |

---

## 🚀 Getting started

> [!NOTE]
> **Demo Video (2m 22s):** **[`https://youtu.be/G73keQlGrvE`](https://youtu.be/G73keQlGrvE)**
> **Signed Android APK:** [`android/munim-app.apk`](android/munim-app.apk) (source in [`android/`](android/README.md))
> **Cloud Run (`asia-south1`):** Previous sprint lab URL (`https://munim-cwwm3j2fea-el.a.run.app`) went offline when the event lab project (`geminisprint26del-4687`) closed; rehosting onto a fresh project is queued.

### Environment variables

Copy `.env.example` to `.env` (never commit `.env` or keys—blocked in [`.gitignore`](.gitignore)).

| Variable | Required | Purpose |
|---|:---:|---|
| `GEMINI_API_KEY` | ✅ | Authenticates Gemini 4 APIs (`gemini-4-helium`, `gemini-4-live`, `gemini-decision-2`, `gemini-4-neon`) |
| `GOOGLE_CLOUD_PROJECT` | ✅ | GCP project ID (`geminisprint26del-4687`) hosting Firestore and Cloud Run |
| `FIRESTORE_DATABASE_ID` | | Firestore database ID (defaults to `(default)`) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional | Enables live Gmail OAuth alongside built-in **Business Inbox Sync** |
| `TOKEN_ENCRYPTION_KEY` / `OAUTH_STATE_SECRET` | Optional | 32-byte encryption & HMAC secrets for sealed Gmail OAuth tokens |
| `PORT` | | HTTP server port (defaults to `8080`) |

### Local development & tests

```bash
# 1. Clone and install
git clone https://github.com/Ishaan-nasir/munim.git
cd munim

# 2. Run all 35 deterministic engine, API & security tests
cd server
npm install
npm test

# 3. Build frontend SPA & backend
cd ../web
npm install
npm run build
cd ../server
npm run build
node dist/index.js
```

---

## ✅ Shipped capabilities & Verification

| Area | Status / Result | Notes |
|---|---|---|
| **Deterministic Engine, Security & Overnight Tests** (`cd server && npm test`) | **35 / 35 passed** (3 files) | Covers mod-36 GSTIN, `BigInt` paise math, GST 2.0 slabs, duplicate/UTR bank match, SPF/DKIM & injection checks, `/api/integrations/gmail/*`, and `/api/ingest/batch-scan` |
| **Live Gemini 4 Synthetic Stress-Test** (external CLYVE synthetic fixtures) | **Verified cleanly** | `gemini-decision-2` -> `gemini-4-helium` (`minimal`) extracted 1–4 line bills accurately and caught synthetic `"00"` GSTIN state code + PO-number-as-amount mismatch |
| **Live Gemini 4 Pipeline Eval** (`cd server && npx tsx scripts/run-eval.ts`) | **15 / 15 passed** | Caught **8 / 8** planted traps & passed **2 / 2** clean bills with **0 false alarms** |
| **Brand Kit & Cross-Surface UI** | **Shipped** | Geometric Ledger-Shield monogram in SVG/PNG/Android Adaptive Icon + editorial redesign across Overview, Bills, Receivables, GST & ITC, Review Queue, Memory, History, Settings, & Auth |

### Built on / Prior Work

Munim adapts core Indian financial verification and bank-alert matching architecture originally developed in our earlier compliance architecture (Clyve / Metior)—integer-paise money arithmetic, ISO 7064 mod-36 GSTIN validation, Indian date/TDS rules, MSME s.16 interest, 13-week cash forecasting, and read-only Gmail last-4 UTR reconciliation—and rebuilds them cleanly onto **Gemini 4** (`gemini-decision-2`, `gemini-4-helium`, `gemini-4-hydrogen`, `gemini-4-neon`, `gemini-4-live`), **Cloud Firestore**, **Cloud Run (`asia-south1`)**, and Android.

---

## 👤 Author

**Ishaan Nasir** · B.Tech CSE, Manipal University Jaipur · [LinkedIn](https://linkedin.com/in/ishaan-nasir) · [@Ishaan-nasir](https://github.com/Ishaan-nasir)

- 📄 Engineering specification: [`AGENT.md`](AGENT.md) · [`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md) · [`brand/BRAND.md`](brand/BRAND.md)

<div align="center">
<sub>Code verifies · Gemini explains · the owner decides.</sub>
</div>
