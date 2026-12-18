# Munim brand

A traditional munim kept the shop's bahi-khata; this one checks the bill before you pay. The mark is that ledger, open: two ruled pages whose spine dips into an M, with a brass ribbon marking today's page. Warm paper, forest green, a brass ledger rule.

| Token | Value | Use |
|---|---|---|
| Forest | `#14532D` | brand, primary buttons, the mark |
| Forest deep | `#0F3321` | the one dark band, pressed states |
| Paper | `#F5EFE6` | page ground |
| Paper light | `#FBF8F3` | cards |
| Ink | `#161B17` | text |
| Ink muted | `#3D4840` | secondary text (7:1 on paper) |
| Brass | `#C9A55C` | the ribbon in the mark, thin rules only; never text |
| Kumkum | `#B3261E` | problems only: a failed check, Hold payment. Never decoration, never a zero |

Type: Fraunces (display, the wordmark, page titles), Plus Jakarta Sans (text), IBM Plex Mono (GSTIN, invoice numbers, ARN only; its Z never reads as 2).

Files: `mark.svg` (the seal), `mark-small.svg` (16 to 32 px, pages without ruling), `mark-mono.svg` (one colour, `currentColor`), `mark-maskable.svg` (Android/PWA, 34 percent safe padding), `wordmark.svg`, `png/` (favicons, touch and PWA icons, social card). `generate.mjs` rebuilds every PNG.
Do not: add a dot, glow, sparkle, ₹ sign or inner border to the mark; set the wordmark in any other face; use red for anything that is fine.
