<div align="center">

<img src="brand/mark.svg" width="72" alt="Munim"/>

# Munim

### Code verifies. Gemini explains. Owner decides.

Voice- and vision-first AI CFO &amp; GST payment shield for Indian SMBs.

<br/>

[![Demo Video](https://img.shields.io/badge/Watch-Demo_Video-C9A55C?style=for-the-badge&logo=youtube&logoColor=141A16)](https://youtu.be/IBZBWH7EnYI)
[![Live Demo](https://img.shields.io/badge/Live_Demo-Cloud_Run-0F3321?style=for-the-badge&logo=googlecloud&logoColor=white)](https://munim-8049454957.asia-south1.run.app)
[![Android APK](https://img.shields.io/badge/Download-Android_APK-0F3321?style=for-the-badge&logo=android&logoColor=white)](https://munim-8049454957.asia-south1.run.app/munim-app.apk)

![Gemini 4](https://img.shields.io/badge/Gemini_4-Live_%C2%B7_Helium_%C2%B7_Neon-4285F4?style=flat-square&logo=googlegemini&logoColor=white)
![Decision 2](https://img.shields.io/badge/Gate-gemini--decision--2-1a73e8?style=flat-square&logo=googlegemini&logoColor=white)
![Cloud Run](https://img.shields.io/badge/Cloud_Run-asia--south1-0f9d58?style=flat-square&logo=googlecloud&logoColor=white)
![Firestore](https://img.shields.io/badge/Firestore-Native-ffca28?style=flat-square&logo=firebase&logoColor=1f2937)

<sub>Built for <b>Gemini 4 Sprint · Delhi NCR</b> · Track: <b>Finance</b> · Brand kit crafted with Gemini · Launch video made by Gemini &amp; Antigravity</sub>

<br/><br/>

<img src="docs/media/hero-phone-anim.gif" width="840" alt="Munim mobile UI: Advisor Home, VoicePill dictation, Ledger Agent with ThoughtLine trace, and Dark Mode"/>
<br/>
<sub>Advisor Home → <code>VoicePill</code> dictation → verified Ledger Agent → Calm-Luxury Dark Mode.</sub>

</div>

---

## What It Does

<table>
<tr>
<td width="50%" valign="top">

### Live Voice &amp; Camera (`gemini-4-live`)
Ask *"Ye bill pay karun?"* in Hindi or English, interrupt mid-sentence, share your screen or point the camera live, and approve/reject inline with 12 non-blocking ledger tools.

</td>
<td width="50%" valign="top">

### Gmail &amp; Last-4 Bank Radar
Connect read-only `gmail.readonly` (AES-256-GCM vault) with saved last-4 digits (`HDFC **4821`, `ICICI **9104`). SPF/DKIM-checked alerts flag paid-at-bank duplicates and 1-tap customer credits.

</td>
</tr>
<tr>
<td valign="top">

### Smart Folder Gap-Filler
Drop a messy folder (`webkitdirectory`) of mixed PDFs, photos, and CSVs. `gemini-decision-2` skips junk at 0 output tokens while routing real bills, returns, and bank alerts.

</td>
<td valign="top">

### Pure-Code Bill Shield (`BigInt` paise)
Zero LLM math. Code checks ISO 7064 mod-36 GSTINs, line arithmetic, GST 2.0 splits (`CGST/SGST` vs `IGST`), FY duplicates, UTR conflicts, and prompt-injection payloads.

</td>
</tr>
</table>

> **Demo video (2m 56s):** [youtu.be/IBZBWH7EnYI](https://youtu.be/IBZBWH7EnYI) — *made by Gemini &amp; Antigravity* (voiced with Gemini 3.8 Flash TTS `Puck`).

---

## In Action

<div align="center">

<img src="docs/media/dashboard-radar-anim.gif" width="840" alt="Munim Overview Dashboard with cash balance, HDFC and ICICI alert cards, and safe cash ratio"/>
<br/>
<sub><b>Gmail &amp; Bank Radar:</b> Matched UTR conflicts, customer credits, and 9-week cash runway.</sub>

<br/><br/>

<img src="docs/media/shield-proof-anim.gif" width="840" alt="Munim Bill Shield 7 deterministic checks and mobile GSTIN mod-36 FAIL alert"/>
<br/>
<sub><b>Bill Shield:</b> 7 deterministic checks in integer paise + mobile <code>HIGH RISK</code> payout hold.</sub>

</div>

---

## Brand &amp; Craft

- **Brand Kit &amp; Logo:** Ledger-shield `"M"` monogram, palette (`#0F3321` Forest Ink, `#F5EFE6` Khadi Paper, `#C9A55C` Brass), PWA &amp; Android adaptive icons — *crafted with Gemini* ([`brand/BRAND.md`](brand/BRAND.md)).
- **Launch Video &amp; README Media:** Directed, scored, voiced, and rendered with *Gemini &amp; Antigravity* ([youtu.be/IBZBWH7EnYI](https://youtu.be/IBZBWH7EnYI)).
- **High-res stills:** [Hero](docs/media/hero-showcase.png) · [Home &amp; VoicePill](docs/media/showcase-home-voice.png) · [Agent &amp; Dark Mode](docs/media/showcase-agent-dark.png)

---

## Architecture &amp; Stack

<div align="center">
<img src="docs/media/architecture.png" width="840" alt="Munim architecture diagram"/>
</div>

| Layer | Technology | Made With |
|---|---|---|
| **Triage &amp; folder gate** | `gemini-decision-2` | Gemini 4 API |
| **Extraction &amp; reasoning** | `gemini-4-helium` → `gemini-4-hydrogen` / `gemini-4-neon` | Gemini 4 API |
| **Live voice &amp; vision** | `gemini-4-live` (barge-in + 12 tools) | Gemini 4 API |
| **Verification &amp; API** | Node.js 22 · Express 5 · TypeScript `BigInt` paise | Pure deterministic code |
| **Frontend &amp; Android** | React + Vite PWA · Signed APK (`v2+v3`) | Crafted with Gemini &amp; Antigravity |
| **Data &amp; hosting** | Cloud Firestore (`asia-south1`) · Cloud Run (`min=0`) · Secret Manager | Google Cloud |

---

## Run Locally &amp; Try Live

- **Web App:** [munim-8049454957.asia-south1.run.app](https://munim-8049454957.asia-south1.run.app) *(use 1-tap **Demo**, sign up with onboarding, or log in with the judge credentials on Kaggle)*
- **Android APK:** [munim-8049454957.asia-south1.run.app/munim-app.apk](https://munim-8049454957.asia-south1.run.app/munim-app.apk) ([`android/`](android/README.md))
- **Tests:** **`35 / 35` passed** (`server/tests/` — mod-36 GSTIN, `BigInt` math, GST 2.0, UTR matches, SPF/DKIM, batch scan)

```bash
cp .env.example .env   # add GEMINI_API_KEY & GOOGLE_CLOUD_PROJECT=gen-lang-client-0838590743
cd server && npm ci && npm test && npm run build
cd ../web && npm ci && npm run build
cd ../server && node dist/index.js
```

---

## Author

**Ishaan Nasir** · B.Tech CSE, Manipal University Jaipur · [LinkedIn](https://linkedin.com/in/ishaan-nasir) · [@Ishaan-nasir](https://github.com/Ishaan-nasir)

<sub>Adapts integer-paise verification, mod-36 GSTIN, MSME s.16, and Gmail last-4 UTR patterns from earlier work (Clyve / Metior), rebuilt on Gemini 4, Firestore, Cloud Run, and Android. Docs: [`AGENT.md`](AGENT.md) · [`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md) · [`brand/BRAND.md`](brand/BRAND.md)</sub>
