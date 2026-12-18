/**
 * Feature: Programmatic Numeral Provenance Guard (`checks/numeral-guard.ts`)
 * Use Cases:
 * - Enforces [ADR-004] mechanically: every numeric token inside Gemini's Hindi/English
 *   explanation MUST match either a code-verified figure/check detail or a verbatim string
 *   extracted from the bill (or GST slab constants).
 * - Prevents hallucinated rupee totals, fabricated GST percentages, or prompt-injected amounts
 *   from ever reaching the SMB owner.
 */
import { logCall } from '../config/logger.js';

const NUMERIC_TOKEN_RE = /(-\s?)?((?:₹|Rs\.?\s*))?(-)?\d[\d,]*(?:\.\d+)?%?/gi;

export interface NumeralGuardResult {
  ok: boolean;
  offendingTokens: string[];
  checkedCount: number;
}

/**
 * Normalizes a numeric display token (`₹49,560.00`, `Rs 49560`, `49,560`) to canonical value text.
 */
export function canonicalizeNumericToken(raw: string): string {
  let s = raw.trim();
  s = s.replace(/(?:₹|Rs\.?|INR)/gi, '');
  s = s.replace(/%/g, '');
  s = s.replace(/,/g, '');
  s = s.replace(/\s+/g, '');
  const neg = s.startsWith('-');
  if (neg) s = s.slice(1);
  if (s.includes('.')) {
    s = s.replace(/0+$/, '').replace(/\.$/, '');
  }
  s = s.replace(/^0+(?=\d)/, '');
  if (s === '' || s === '0') return '0';
  return (neg ? '-' : '') + s;
}

/**
 * Extracts standalone numeric tokens from prose while ignoring digits glued inside IDs (`INV-2026-0418`, `Z3`).
 */
export function extractNumericTokens(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(NUMERIC_TOKEN_RE)) {
    const token = m[0];
    const start = m.index ?? 0;
    const end = start + token.length;
    const before = start > 0 ? text[start - 1]! : '';
    const after = end < text.length ? text[end]! : '';

    // Skip alphanumeric identifier substrings like "07AABCS1429B1Z3" or "INV-2026-0418"
    if (/[A-Za-z0-9/_-]/.test(before) && !/[₹\s(]/.test(before)) {
      continue;
    }
    if (/[A-Za-z/_-]/.test(after)) {
      continue;
    }
    // Skip dates/invoice fragments separated by slashes/hyphens on either side like "2026-0418" or "14/12/2026"
    if ((before === '-' || before === '/') && !/\s/.test(before)) {
      continue;
    }
    if (after === '-' || after === '/') {
      continue;
    }

    out.push(token);
  }
  return out;
}

/**
 * Verifies every numeric claim in `explanationText` traces back to `allowedCorpusTexts`.
 */
export function verifyExplanationNumerals(
  explanationText: string,
  allowedCorpusTexts: readonly string[],
): NumeralGuardResult {
  logCall('verifyExplanationNumerals', {
    textLen: explanationText.length,
    corpusCount: allowedCorpusTexts.length,
  });

  const allowedSet = new Set<string>();
  // Permitted static domain numbers (check digit count, GST slabs, 1 rupee tolerance)
  for (const base of ['0', '0.25', '1', '2', '3', '5', '6', '9', '12', '14', '15', '18', '28', '36', '100']) {
    allowedSet.add(base);
  }

  for (const snippet of allowedCorpusTexts) {
    if (!snippet) continue;
    for (const tok of extractNumericTokens(snippet)) {
      allowedSet.add(canonicalizeNumericToken(tok));
    }
    // Also scan all raw digit groups inside check details & strings
    for (const rawNum of snippet.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
      allowedSet.add(canonicalizeNumericToken(rawNum[0]));
    }
  }

  const tokens = extractNumericTokens(explanationText);
  const offendingTokens: string[] = [];
  for (const tok of tokens) {
    const norm = canonicalizeNumericToken(tok);
    if (!allowedSet.has(norm)) {
      offendingTokens.push(tok);
    }
  }

  return {
    ok: offendingTokens.length === 0,
    offendingTokens,
    checkedCount: tokens.length,
  };
}
