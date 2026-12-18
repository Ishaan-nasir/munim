# Architecture Decisions (`DECISIONS.md`)

> Record of load-bearing technical choices and trade-offs for **Munim**. Full C4 diagrams and capacity envelope live in [`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md).

| ID | Decision | Rationale | Alternatives Considered | Reopen Trigger |
|---|---|---|---|---|
| **ADR-001** | `BigInt` integer paise (`1 ₹ = 100n`) in pure `checks/` | Eliminates IEEE-754 float rounding drift and enforces *"the LLM never computes money."* | `number` rupees or LLM self-checking | Never |
| **ADR-002** | Single `@google/genai` gateway (`server/src/gemini/`) + centralized `models.ts` | Cleanly routes Interactions (`v1`), Decisions (`v1beta`), Live (`v1beta`), Transcribe, and TTS with unified redacted logging and timeouts. | Scattering raw SDK calls in route handlers | Never |
| **ADR-003** | Multi-tier fallback on every AI stage + pure-code explanation template | Hackathon guide explicitly warns of `503` overwhelmed errors on newly released models and venue Wi-Fi WS blocks. | Single-model hard dependency | — |
| **ADR-004** | Mechanical `numeralGuard` on all explanations | Prompt instructions alone leak numbers on noisy scans; code verifies every numeral traces to checks or extracted text. | Prompt-only grounding | — |
| **ADR-005** | Read-only voice tools; owner tap required for Approve/Reject | Prevents prompt injection printed on a bill or noisy Hindi ASR from approving fraudulent payouts. | Voice `approve_invoice` tool | Explicit PIN/2FA voice confirmation flow |
| **ADR-006** | Constrained single-use Ephemeral Tokens (`uses: 1`, `liveConnectConstraints`) | Achieves sub-second direct browser↔Gemini Live audio latency while keeping `GEMINI_API_KEY` 100% server-side. | Exposing `VITE_GEMINI_API_KEY` (unsafe) or proxying all PCM through Express (doubles latency) | — |
| **ADR-007** | Explicit `POST /api/invoices/:id/decision` inside atomic Firestore transaction | Enforces `PENDING_APPROVAL -> APPROVED | REJECTED` state machine and prevents double-tap race conditions. | `PATCH` status field | — |
| **ADR-008** | Native Cloud Firestore (`asia-south1`) fail-closed in prod + dev local JSON fallback | Zero idle cost, strong transactional consistency, and seamless local unit/dev velocity. | Cloud SQL Postgres (always-on hourly cost > $5 budget) | `> 500` write QPS |
| **ADR-009** | Magic-byte upload check (`10 MB`) + per-IP rate limits + concurrency cap (`4`) | Prevents OOM on 512 MiB Cloud Run, blocks spoofed files/zips, and protects Tier 3 hackathon quota on a public URL. | Unthrottled public upload | `max-instances > 3` (add Redis) |
| **ADR-010** | Redacted structured JSON logger (`logger.ts`) + per-file feature headers | Complies with hackathon coding guidelines while guaranteeing base64 bill images and keys never pollute logs. | `console.log` ad-hoc debugging | — |
| **ADR-011** | Cloud Run uses sandbox compute SA + resource-scoped Secret Manager binding | Temporary `gcplab.me` hackathon account denies project-level `setIamPolicy` (`roles/resourcemanager.projectIamAdmin` absent), while granting `roles/secretmanager.admin` + `roles/run.admin`. `setup.sh` uses custom least-privilege `munim-run-sa` where project IAM is permitted and falls back cleanly on sandboxes. | Custom SA (blocked by sandbox IAM) | Deploy to standard non-sandbox GCP project |
