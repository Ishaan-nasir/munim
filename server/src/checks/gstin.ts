/**
 * Feature: GSTIN Format, State Code & Mod-36 Checksum Validator (`checks/gstin.ts`)
 * Use Cases:
 * - Validates Indian 15-character GSTINs purely in code: 2-digit state code + 10-char PAN +
 *   1-char entity count + reserved `'Z'` + GSTN base-36 weighted checksum character.
 * - Reports exact expected vs. actual 15th check digit so Munim can explain *why* a GSTIN failed.
 */
import { logCall } from '../config/logger.js';
import type { CheckResult, DocumentFamily } from '../schemas/invoice.js';

const CHECKSUM_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const CHECKSUM_MODULUS = CHECKSUM_ALPHABET.length; // 36
const GSTIN_SHAPE_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/**
 * Currently allocated GSTN 2-digit state/UT codes (01-38).
 */
export const KNOWN_GST_STATE_CODES = new Set([
  '01', '02', '03', '04', '05', '06', '07', '08', '09', '10',
  '11', '12', '13', '14', '15', '16', '17', '18', '19', '20',
  '21', '22', '23', '24', '25', '26', '27', '28', '29', '30',
  '31', '32', '33', '34', '35', '36', '37', '38',
]);

/**
 * Computes GSTN's published mod-36 weighted check character over the first 14 characters of a GSTIN.
 */
export function computeGstinCheckDigit(first14Chars: string): string {
  if (first14Chars.length !== 14) {
    throw new RangeError(`Expected 14 chars for GSTIN checksum, got ${first14Chars.length}`);
  }
  let factor = 2;
  let sum = 0;
  for (let i = first14Chars.length - 1; i >= 0; i--) {
    const codePoint = CHECKSUM_ALPHABET.indexOf(first14Chars[i]!);
    if (codePoint === -1) {
      throw new RangeError(`Invalid GSTIN character "${first14Chars[i]}" at position ${i}`);
    }
    const product = factor * codePoint;
    const digit = Math.floor(product / CHECKSUM_MODULUS) + (product % CHECKSUM_MODULUS);
    sum += digit;
    factor = factor === 2 ? 1 : 2;
  }
  const checkCodePoint = (CHECKSUM_MODULUS - (sum % CHECKSUM_MODULUS)) % CHECKSUM_MODULUS;
  return CHECKSUM_ALPHABET[checkCodePoint]!;
}

/**
 * Checks 15-character GSTIN regex shape AND mod-36 checksum equality.
 */
export function isValidGstinChecksum(rawGstin: string): boolean {
  const gstin = rawGstin.trim().toUpperCase();
  if (!GSTIN_SHAPE_PATTERN.test(gstin)) {
    return false;
  }
  return computeGstinCheckDigit(gstin.slice(0, 14)) === gstin[14];
}

/**
 * Returns true if the 2-digit GSTIN prefix belongs to an allocated Indian state/UT code.
 */
export function isKnownStateCode(rawGstin: string): boolean {
  return KNOWN_GST_STATE_CODES.has(rawGstin.trim().slice(0, 2));
}

/**
 * Runs deterministic GSTIN format + mod-36 checksum + state-code check on the supplier GSTIN.
 */
export function checkGstinValidity(
  supplierGstin: string | undefined,
  docFamily: DocumentFamily,
): CheckResult {
  const gstin = (supplierGstin ?? '').trim().toUpperCase();
  logCall('checkGstinValidity', { gstin, docFamily });

  if (!gstin) {
    if (docFamily === 'kacha_bill') {
      return {
        check: 'gstin_checksum',
        pass: true,
        severity: 'LOW',
        detail: 'No GSTIN printed (expected on informal kacha bill).',
        meta: { missingOnKacha: true },
      };
    }
    return {
      check: 'gstin_checksum',
      pass: false,
      severity: 'MEDIUM',
      detail: 'Supplier GSTIN is missing on a GST invoice.',
    };
  }

  if (!GSTIN_SHAPE_PATTERN.test(gstin)) {
    return {
      check: 'gstin_checksum',
      pass: false,
      severity: 'HIGH',
      detail: `Supplier GSTIN "${gstin}" fails 15-character GSTN structure (2-digit state + 10-char PAN + entity + Z + check char).`,
    };
  }

  const expectedCheck = computeGstinCheckDigit(gstin.slice(0, 14));
  const actualCheck = gstin[14]!;
  if (expectedCheck !== actualCheck) {
    return {
      check: 'gstin_checksum',
      pass: false,
      severity: 'HIGH',
      detail: `Invalid GSTIN mod-36 checksum on ${gstin}: got check char '${actualCheck}', expected '${expectedCheck}'.`,
      meta: { actualCheck, expectedCheck },
    };
  }

  if (!isKnownStateCode(gstin)) {
    return {
      check: 'gstin_checksum',
      pass: false,
      severity: 'HIGH',
      detail: `GSTIN ${gstin} passes checksum but state code "${gstin.slice(0, 2)}" is not an allocated Indian GST state code.`,
    };
  }

  return {
    check: 'gstin_checksum',
    pass: true,
    severity: 'LOW',
    detail: `Supplier GSTIN ${gstin} passed 15-char format, state code, and mod-36 checksum (check char '${actualCheck}').`,
    meta: { actualCheck, expectedCheck },
  };
}
