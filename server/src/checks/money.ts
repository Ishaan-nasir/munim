/**
 * Feature: Pure Integer-Paise Money, Quantity & Rate Parsers (`checks/money.ts`)
 * Use Cases:
 * - Converts untrusted string amounts extracted by Gemini into exact `BigInt` paise (`1 ₹ = 100n`)
 *   with zero floating-point arithmetic ([ADR-001]).
 * - Handles real Indian GST invoice notations: ₹, Rs., INR, Indian commas (`1,23,456.78`), `/-`,
 *   accounting parentheses `(12.50)`, and OCR negative round-off markers `(-)0.34` / `( - )0.34`.
 * - Formats `BigInt` paise back into Indian-grouped `₹` strings (`₹1,23,456.00`).
 */
import { logCall } from '../config/logger.js';

const PAISE_PER_RUPEE = 100n;
const MAX_SAFE_PAISE = 10_000_000_000_000n; // ₹1,00,000 crore

export type MoneyParseFailureReason =
  | 'empty'
  | 'not_numeric'
  | 'multiple_decimal_points'
  | 'too_many_decimal_places'
  | 'out_of_range';

export type ParsePaiseResult =
  | { ok: true; paise: bigint }
  | { ok: false; reason: MoneyParseFailureReason };

export type ParseScaledResult =
  | { ok: true; value: bigint; components: number }
  | { ok: false; reason: MoneyParseFailureReason };

/**
 * Strips currency markers, Indian commas, `/-`, and parenthetical negative signs into a canonical signed decimal string.
 */
function stripToSignedDigits(raw: string): string {
  let s = raw.trim();
  const markerMatch = /^\(\s*-\s*\)/.exec(s);
  const isMarkerNegative = markerMatch !== null;
  if (markerMatch) {
    s = s.slice(markerMatch[0].length).trim();
  }
  const isParenNegative = /^\(.*\)$/.test(s);
  if (isParenNegative) {
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/^(₹|Rs\.?|INR)\s*/i, '');
  s = s.replace(/\/-$/, '');
  s = s.replace(/,/g, '').trim();
  const isLeadingNegative = s.startsWith('-');
  if (isLeadingNegative) {
    s = s.slice(1).trim();
  }
  return (isMarkerNegative || isParenNegative || isLeadingNegative ? '-' : '') + s;
}

/**
 * Parses an Indian currency amount string into exact `BigInt` integer paise (`1 ₹ = 100n`).
 */
export function parseAmountToPaise(raw: string | undefined | null): ParsePaiseResult {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return { ok: false, reason: 'empty' };
  }
  const cleaned = stripToSignedDigits(raw);
  const negative = cleaned.startsWith('-');
  const unsigned = negative ? cleaned.slice(1) : cleaned;
  if (unsigned.length === 0) return { ok: false, reason: 'empty' };

  if ((unsigned.match(/\./g) ?? []).length > 1) {
    return { ok: false, reason: 'multiple_decimal_points' };
  }
  if (!/^\d+(\.\d+)?$/.test(unsigned)) {
    return { ok: false, reason: 'not_numeric' };
  }

  const [integerPart = '0', fractionPart = ''] = unsigned.split('.');
  if (fractionPart.length > 2) {
    return { ok: false, reason: 'too_many_decimal_places' };
  }

  const magnitude =
    BigInt(integerPart) * PAISE_PER_RUPEE + BigInt(fractionPart.padEnd(2, '0'));
  if (magnitude > MAX_SAFE_PAISE) {
    return { ok: false, reason: 'out_of_range' };
  }
  return { ok: true, paise: negative ? -magnitude : magnitude };
}

/**
 * Parses a decimal quantity string into milli-units (`1 = 1000n`) so `qty * rate` runs without floats.
 */
export function parseQuantityMilli(raw: string | undefined | null): ParseScaledResult {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return { ok: false, reason: 'empty' };
  }
  // Strip trailing unit tokens like "pcs", "nos", "kg", "mtrs"
  const s = raw.trim().replace(/,/g, '').replace(/\s*[a-zA-Z.]+\s*$/, '').trim();
  if (!/^\d+(\.\d+)?$/.test(s)) {
    return { ok: false, reason: 'not_numeric' };
  }
  const [intPart = '0', fracPart = ''] = s.split('.');
  if (fracPart.length > 3) {
    return { ok: false, reason: 'too_many_decimal_places' };
  }
  const value = BigInt(intPart) * 1000n + BigInt(fracPart.padEnd(3, '0'));
  return { ok: true, value, components: 1 };
}

/**
 * Parses a GST percentage string (including composite forms like `"9+9%"` or `"18%"`) into basis points (`1% = 100n`).
 */
export function parseRateToBasisPoints(raw: string | undefined | null): ParseScaledResult {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return { ok: false, reason: 'empty' };
  }
  const stripped = raw.trim().replace(/%/g, '').trim();
  const parts = stripped.split('+').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return { ok: false, reason: 'empty' };

  let totalBp = 0n;
  for (const part of parts) {
    const clean = part.replace(/,/g, '');
    if (!/^\d+(\.\d+)?$/.test(clean)) {
      return { ok: false, reason: 'not_numeric' };
    }
    const [intPart = '0', fracPart = ''] = clean.split('.');
    if (fracPart.length > 2) {
      return { ok: false, reason: 'too_many_decimal_places' };
    }
    totalBp += BigInt(intPart) * 100n + BigInt(fracPart.padEnd(2, '0'));
  }

  return { ok: true, value: totalBp, components: parts.length };
}

/**
 * Returns absolute value of a `BigInt`.
 */
export function absBigInt(v: bigint): bigint {
  return v < 0n ? -v : v;
}

/**
 * Computes `round(a * b / divisor)` in pure integer BigInt arithmetic (half-up).
 */
export function mulDivRoundHalfUp(a: bigint, b: bigint, divisor: bigint): bigint {
  const sign = (a < 0n) !== (b < 0n) ? -1n : 1n;
  const num = absBigInt(a) * absBigInt(b);
  const absDiv = absBigInt(divisor);
  const rounded = (num + absDiv / 2n) / absDiv;
  return sign * rounded;
}

/**
 * Formats integer paise into Indian numbering system string, e.g. `4956000n -> "₹49,560.00"`.
 */
export function formatPaiseINR(paise: bigint): string {
  const neg = paise < 0n;
  const abs = neg ? -paise : paise;
  const rupees = abs / 100n;
  const remPaise = (abs % 100n).toString().padStart(2, '0');
  const s = rupees.toString();
  let grouped: string;
  if (s.length <= 3) {
    grouped = s;
  } else {
    const last3 = s.slice(-3);
    const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    grouped = `${rest},${last3}`;
  }
  const out = remPaise === '00' ? `₹${grouped}` : `₹${grouped}.${remPaise}`;
  return neg ? `-${out}` : out;
}

/**
 * Converts `BigInt` paise to a bounded JS safe integer for JSON/Firestore storage.
 */
export function paiseToSafeNumber(paise: bigint): number {
  logCall('paiseToSafeNumber', { paise });
  if (paise > BigInt(Number.MAX_SAFE_INTEGER) || paise < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError(`Paise exceeds safe integer range: ${paise}`);
  }
  return Number(paise);
}
