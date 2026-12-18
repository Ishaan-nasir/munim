/**
 * Feature: Indian Lakh/Crore Amount-in-Words Verification (`checks/amount-in-words.ts`)
 * Use Cases:
 * - Parses Indian-grouped English amount-in-words strings (`crore`, `lakh`/`lac`, `thousand`,
 *   `hundred`, plus optional `paise`) into exact `BigInt` paise.
 * - Flags clear mismatches between printed words and numeric grand total as HIGH severity,
 *   while degrading gracefully on empty or unreadable handwritten words.
 */
import { logCall } from '../config/logger.js';
import type { CheckResult, DocumentFamily } from '../schemas/invoice.js';
import { absBigInt, formatPaiseINR } from './money.js';

const ONES: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};

const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const SCALES: Record<string, number> = {
  hundred: 100,
  thousand: 1_000,
  lakh: 100_000,
  lakhs: 100_000,
  lac: 100_000,
  lacs: 100_000,
  crore: 10_000_000,
  crores: 10_000_000,
};

const NOISE_WORDS = new Set(['rupees', 'rupee', 'inr', 'rs', 'only', 'and', 'a', '-']);

export type ParseAmountWordsResult =
  | { ok: true; paise: bigint }
  | { ok: false; reason: 'empty' | 'unparseable' };

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter((t) => t.length > 0);
}

function wordsToInteger(tokens: string[]): number | undefined {
  let total = 0;
  let current = 0;
  let sawAnyDigitWord = false;

  for (const token of tokens) {
    if (token in ONES) {
      current += ONES[token]!;
      sawAnyDigitWord = true;
    } else if (token in TENS) {
      current += TENS[token]!;
      sawAnyDigitWord = true;
    } else if (token === 'hundred') {
      current = (current === 0 ? 1 : current) * 100;
      sawAnyDigitWord = true;
    } else if (token in SCALES) {
      total += (current === 0 ? 1 : current) * SCALES[token]!;
      current = 0;
      sawAnyDigitWord = true;
    } else {
      return undefined;
    }
  }

  return sawAnyDigitWord ? total + current : undefined;
}

/**
 * Parses Indian amount-in-words string into exact `BigInt` integer paise.
 */
export function parseAmountInWordsToPaise(text: string | undefined): ParseAmountWordsResult {
  if (typeof text !== 'string' || text.trim().length === 0) {
    return { ok: false, reason: 'empty' };
  }

  const rawTokens = tokenize(text);
  const paiseIdx = rawTokens.indexOf('paise');

  let rupeeTokensRaw = rawTokens;
  let paiseTokensRaw: string[] = [];

  if (paiseIdx !== -1) {
    const before = rawTokens.slice(0, paiseIdx);
    let markerIdx = -1;
    for (let i = before.length - 1; i >= 0; i--) {
      if (before[i] === 'and') {
        markerIdx = i;
        break;
      }
    }
    if (markerIdx !== -1) {
      rupeeTokensRaw = rawTokens.slice(0, markerIdx);
      paiseTokensRaw = before.slice(markerIdx + 1);
    } else {
      rupeeTokensRaw = before.slice(0, -1);
      paiseTokensRaw = before.slice(-1);
    }
  }

  const rupeeTokens = rupeeTokensRaw.filter((t) => !NOISE_WORDS.has(t) && t !== 'paise');
  const paiseTokens = paiseTokensRaw.filter((t) => !NOISE_WORDS.has(t) && t !== 'paise');

  const rupees = wordsToInteger(rupeeTokens);
  if (rupees === undefined) {
    return { ok: false, reason: 'unparseable' };
  }

  let paise = 0;
  if (paiseTokens.length > 0) {
    const parsedPaise = wordsToInteger(paiseTokens);
    if (parsedPaise === undefined || parsedPaise > 99) {
      return { ok: false, reason: 'unparseable' };
    }
    paise = parsedPaise;
  }

  return { ok: true, paise: BigInt(rupees) * 100n + BigInt(paise) };
}

/**
 * Compares extracted amount-in-words against the verified grand total in integer paise.
 */
export function checkAmountInWords(
  amountInWords: string | undefined,
  grandTotalPaise: bigint | null,
  docFamily: DocumentFamily,
): CheckResult {
  logCall('checkAmountInWords', { amountInWords, docFamily });

  if (!amountInWords || amountInWords.trim().length === 0) {
    if (docFamily === 'kacha_bill') {
      return {
        check: 'amount_in_words',
        pass: true,
        severity: 'LOW',
        detail: 'Amount in words not present on kacha bill.',
      };
    }
    return {
      check: 'amount_in_words',
      pass: false,
      severity: 'LOW',
      detail: 'Amount in words missing on invoice.',
    };
  }

  if (grandTotalPaise === null) {
    return {
      check: 'amount_in_words',
      pass: false,
      severity: 'MEDIUM',
      detail: 'Cannot verify amount in words because numeric grand total failed parsing.',
    };
  }

  const parsed = parseAmountInWordsToPaise(amountInWords);
  if (!parsed.ok) {
    return {
      check: 'amount_in_words',
      pass: true,
      severity: 'LOW',
      detail: `Amount in words ("${amountInWords}") could not be parsed cleanly (${parsed.reason}); skipped hard fail.`,
    };
  }

  const diff = absBigInt(parsed.paise - grandTotalPaise);
  if (diff > 100n) {
    return {
      check: 'amount_in_words',
      pass: false,
      severity: 'HIGH',
      detail: `Amount in words reads ${formatPaiseINR(parsed.paise)}, which disagrees with grand total ${formatPaiseINR(grandTotalPaise)}.`,
    };
  }

  return {
    check: 'amount_in_words',
    pass: true,
    severity: 'LOW',
    detail: `Amount in words matches grand total ${formatPaiseINR(grandTotalPaise)}.`,
  };
}
