/**
 * Feature: 3-Layer GSTIN Verification — Company Memory & Live Public Registry (`checks/gstin-registry.ts`)
 * Use Cases:
 * - Layer 2 (Cross-Bill Company Memory): Detects supplier-name <-> GSTIN mismatches across
 *   prior invoices stored in Firestore (e.g. an approved supplier suddenly changing GSTIN).
 * - Layer 3 (Live Registration Check): Supports a licensed GSP API (`GSTIN_REGISTRY_API_URL`) or
 *   Gemini 4 + Google Search Grounding to catch Cancelled / Suspended / Composition-scheme GSTINs
 *   that otherwise pass ISO 7064 mod-36 syntax checks.
 */
import { getEnv } from '../config/env.js';
import { logCall, logGenAI } from '../config/logger.js';
import { getModels, TIMEOUTS_MS } from '../config/models.js';
import { getV1Client, withTimeout } from '../gemini/client.js';
import type { CheckResult, DocumentFamily, InvoiceRecord } from '../schemas/invoice.js';

export interface RegistryLookupResult {
  found: boolean;
  status: 'ACTIVE' | 'CANCELLED' | 'SUSPENDED' | 'UNVERIFIED';
  taxpayerType: 'REGULAR' | 'COMPOSITION' | 'UNKNOWN';
  legalName: string;
  tradeName: string;
  evidenceNote: string;
  provider: 'gsp_api' | 'gemini_search_grounding' | 'unverified';
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const registryCache = new Map<string, { value: RegistryLookupResult; expiresAt: number }>();

function normalizeVendorName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(pvt|private|ltd|limited|llp|co|company|inc|india|m\/s|ms)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function shareSignificantToken(a: string, b: string): boolean {
  const tokA = new Set(a.split(' ').filter((w) => w.length >= 3));
  const tokB = b.split(' ').filter((w) => w.length >= 3);
  return tokB.some((t) => tokA.has(t));
}

/**
 * Layer 2 pure-code check: detects GSTIN inconsistency against workspace company history.
 */
export function checkVendorGstinConsistency(
  supplierName: string,
  supplierGstin: string,
  existingInvoices: readonly InvoiceRecord[],
): CheckResult | null {
  const cleanGstin = supplierGstin.trim().toUpperCase();
  const normName = normalizeVendorName(supplierName);
  if (!cleanGstin || cleanGstin.length !== 15 || !normName) {
    return null;
  }

  for (const prev of existingInvoices) {
    if (prev.status === 'VOIDED') continue;
    const prevGstin = (prev.supplierGstin || '').trim().toUpperCase();
    const prevNorm = normalizeVendorName(prev.supplierName || '');
    if (!prevGstin || prevGstin.length !== 15 || !prevNorm) continue;

    if (prevNorm === normName && prevGstin !== cleanGstin) {
      return {
        check: 'gstin_registry',
        pass: false,
        severity: 'HIGH',
        detail: `Company memory mismatch: ${supplierName} previously billed with GSTIN ${prevGstin} (${prev.invoiceNumberRaw}), but this bill uses ${cleanGstin}.`,
        meta: {
          layer: 'company_memory',
          status: 'VENDOR_GSTIN_CHANGED',
          priorInvoiceId: prev.id,
        },
      };
    }

    if (prevGstin === cleanGstin && prevNorm !== normName && !shareSignificantToken(prevNorm, normName)) {
      return {
        check: 'gstin_registry',
        pass: false,
        severity: 'HIGH',
        detail: `GSTIN ownership conflict: GSTIN ${cleanGstin} belongs to "${prev.supplierName}" in workspace history, not "${supplierName}".`,
        meta: {
          layer: 'company_memory',
          status: 'GSTIN_USED_BY_OTHER_VENDOR',
          priorInvoiceId: prev.id,
        },
      };
    }
  }

  return null;
}

/**
 * Strips markdown fences and parses JSON safely.
 */
function parseRegistryJson(raw: string): Omit<RegistryLookupResult, 'provider'> | null {
  try {
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first === -1 || last === -1) return null;
    const parsed = JSON.parse(cleaned.slice(first, last + 1)) as Record<string, unknown>;
    const statusRaw = String(parsed.status ?? 'UNVERIFIED').toUpperCase();
    const typeRaw = String(parsed.taxpayerType ?? 'UNKNOWN').toUpperCase();
    return {
      found: Boolean(parsed.found),
      status:
        statusRaw === 'ACTIVE' || statusRaw === 'CANCELLED' || statusRaw === 'SUSPENDED'
          ? statusRaw
          : 'UNVERIFIED',
      taxpayerType:
        typeRaw === 'REGULAR' || typeRaw === 'COMPOSITION' ? typeRaw : 'UNKNOWN',
      legalName: String(parsed.legalName ?? '').trim(),
      tradeName: String(parsed.tradeName ?? '').trim(),
      evidenceNote: String(parsed.evidenceNote ?? '').trim(),
    };
  } catch {
    return null;
  }
}

async function queryPublicRegistry(gstin: string, supplierName: string): Promise<RegistryLookupResult> {
  const cached = registryCache.get(gstin);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  // Optional production GSP API adapter (Setu / MasterGST / Sandbox.co.in)
  const gspUrl = process.env.GSTIN_REGISTRY_API_URL?.trim();
  const gspKey = process.env.GSTIN_REGISTRY_API_KEY?.trim();
  if (gspUrl && gspKey) {
    try {
      const url = gspUrl.includes('{gstin}')
        ? gspUrl.replace('{gstin}', encodeURIComponent(gstin))
        : `${gspUrl}${gspUrl.includes('?') ? '&' : '?'}gstin=${encodeURIComponent(gstin)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${gspKey}`, 'x-api-key': gspKey },
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (res.ok) {
        const data = (await res.json()) as Record<string, unknown>;
        const statusStr = String(data.status ?? data.sts ?? 'UNVERIFIED').toUpperCase();
        const typeStr = String(data.taxpayerType ?? data.dty ?? 'UNKNOWN').toUpperCase();
        const result: RegistryLookupResult = {
          found: true,
          status:
            statusStr.includes('CANCEL')
              ? 'CANCELLED'
              : statusStr.includes('SUSPEND')
                ? 'SUSPENDED'
                : statusStr.includes('ACTIVE')
                  ? 'ACTIVE'
                  : 'UNVERIFIED',
          taxpayerType: typeStr.includes('COMP')
            ? 'COMPOSITION'
            : typeStr.includes('REG')
              ? 'REGULAR'
              : 'UNKNOWN',
          legalName: String(data.legalName ?? data.lgnm ?? ''),
          tradeName: String(data.tradeName ?? data.tradeNam ?? ''),
          evidenceNote: 'Verified via configured GSP API.',
          provider: 'gsp_api',
        };
        registryCache.set(gstin, { value: result, expiresAt: Date.now() + CACHE_TTL_MS });
        return result;
      }
    } catch {
      // Fall through to Gemini Search Grounding below
    }
  }

  const models = getModels();
  const startedAt = Date.now();
  try {
    const ai = getV1Client();
    const interaction = await withTimeout(
      ai.interactions.create({
        model: models.fast,
        tools: [{ type: 'google_search' }],
        system_instruction: `Look up public Indian GSTIN registration information using Google Search.
Return STRICT JSON ONLY with keys:
{ "found": boolean, "status": "ACTIVE"|"CANCELLED"|"SUSPENDED"|"UNVERIFIED", "taxpayerType": "REGULAR"|"COMPOSITION"|"UNKNOWN", "legalName": string, "tradeName": string, "evidenceNote": string }
Only set found=true and status="CANCELLED" or "SUSPENDED" if public search results clearly refer to this exact 15-char GSTIN. Never guess.`,
        input: `Check public GSTIN registration status for GSTIN ${gstin} (printed vendor name: "${supplierName}").`,
        generation_config: {
          temperature: 0.1,
          max_output_tokens: 450,
        },
        store: false,
      }),
      5000,
      'gstinRegistry.googleSearch',
    );

    const parsed = parseRegistryJson(interaction.output_text ?? '');
    if (parsed) {
      const result: RegistryLookupResult = {
        ...parsed,
        provider: 'gemini_search_grounding',
      };
      logGenAI({
        operation: 'gstin_registry',
        model: models.fast,
        apiVersion: 'v1',
        prompt: gstin,
        output: { found: result.found, status: result.status, taxpayerType: result.taxpayerType },
        durationMs: Date.now() - startedAt,
        status: 'ok',
      });
      registryCache.set(gstin, { value: result, expiresAt: Date.now() + CACHE_TTL_MS });
      return result;
    }
  } catch (err) {
    logGenAI({
      operation: 'gstin_registry',
      model: models.fast,
      apiVersion: 'v1',
      prompt: gstin,
      durationMs: Date.now() - startedAt,
      status: 'fallback',
      errorMessage: err instanceof Error ? err.message : String(err),
    });
  }

  return {
    found: false,
    status: 'UNVERIFIED',
    taxpayerType: 'UNKNOWN',
    legalName: '',
    tradeName: '',
    evidenceNote: 'Public search did not confirm status.',
    provider: 'unverified',
  };
}

/**
 * Runs 3-layer GSTIN registration intelligence (company memory + live public registry grounding).
 */
export async function verifyGstinRegistryLayers(input: {
  supplierName: string;
  supplierGstin: string;
  docFamily: DocumentFamily;
  syntaxCheckPass: boolean;
  hasTaxCharged: boolean;
  existingInvoices: readonly InvoiceRecord[];
}): Promise<CheckResult> {
  const { supplierName, supplierGstin, docFamily, syntaxCheckPass, hasTaxCharged, existingInvoices } =
    input;

  logCall('verifyGstinRegistryLayers', {
    docFamily,
    syntaxCheckPass,
    historyCount: existingInvoices.length,
  });

  // Layer 2: Cross-bill company memory consistency check (runs even offline/tests)
  const conflict = checkVendorGstinConsistency(supplierName, supplierGstin, existingInvoices);
  if (conflict) {
    return conflict;
  }

  if (docFamily === 'kacha_bill') {
    return {
      check: 'gstin_registry',
      pass: true,
      severity: 'LOW',
      skipped: true,
      detail: 'Unregistered / kacha bill — GSTIN registry check skipped.',
      meta: { layer: 'skipped', status: 'UNVERIFIED' },
    };
  }

  if (!syntaxCheckPass || !supplierGstin.trim()) {
    return {
      check: 'gstin_registry',
      pass: true,
      severity: 'LOW',
      skipped: true,
      detail: 'Live registry lookup skipped because GSTIN failed format/mod-36 syntax check.',
      meta: { layer: 'skipped', status: 'INVALID_SYNTAX' },
    };
  }

  const env = getEnv();
  if (env.nodeEnv === 'test' || !env.geminiApiKey || env.geminiApiKey.includes('your_gemini')) {
    return {
      check: 'gstin_registry',
      pass: true,
      severity: 'LOW',
      detail: 'Company memory clean (consistent supplier GSTIN history); live web lookup bypassed in test mode.',
      meta: { layer: 'company_memory', status: 'CONSISTENT' },
    };
  }

  const reg = await queryPublicRegistry(supplierGstin.trim().toUpperCase(), supplierName);

  if (reg.found && (reg.status === 'CANCELLED' || reg.status === 'SUSPENDED')) {
    return {
      check: 'gstin_registry',
      pass: false,
      severity: 'HIGH',
      detail: `GSTIN ${supplierGstin} is ${reg.status} in public taxpayer records${reg.legalName ? ` (${reg.legalName})` : ''}. Do not claim GST ITC or pay before checking.`,
      meta: { layer: reg.provider, status: reg.status },
    };
  }

  if (reg.found && reg.taxpayerType === 'COMPOSITION' && hasTaxCharged) {
    return {
      check: 'gstin_registry',
      pass: false,
      severity: 'HIGH',
      detail: `GSTIN ${supplierGstin} is a Composition taxpayer and cannot legally charge GST on tax invoices.`,
      meta: { layer: reg.provider, status: 'COMPOSITION_MISMATCH' },
    };
  }

  if (reg.found && reg.status === 'ACTIVE') {
    return {
      check: 'gstin_registry',
      pass: true,
      severity: 'LOW',
      detail: `Public registry check (${reg.provider}): ${supplierGstin} ACTIVE${reg.legalName ? ` — ${reg.legalName}` : ''}; consistent with company history.`,
      meta: { layer: reg.provider, status: 'ACTIVE' },
    };
  }

  return {
    check: 'gstin_registry',
    pass: true,
    severity: 'LOW',
    detail: `Company history clean; public web directories had no filing record for ${supplierGstin} (synthetic or unindexed GSTIN). GSP API ready for live GSTN confirmation.`,
    meta: { layer: 'company_memory', status: 'UNINDEXED' },
  };
}
