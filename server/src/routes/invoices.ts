/**
 * Feature: Invoice Verification, Verdict & Human Approval Routes (`routes/invoices.ts`)
 * Use Cases:
 * - `POST /api/invoices/analyze`: Accepts multipart bill upload (<=10MB, magic-byte verified) OR
 *   `{ sampleId }`, runs triage -> extraction -> pure-code checks -> grounded explanation -> store save.
 * - `GET /api/invoices`, `GET /api/invoices/:id`, `GET /api/invoices/:id/verdict` (Live API tool).
 * - `POST /api/invoices/:id/decision` & `POST /api/invoices/:id/void`: atomic owner-only state transitions.
 */
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { verifyGstinRegistryLayers } from '../checks/gstin-registry.js';
import { runAllVerificationChecks } from '../checks/run-checks.js';
import { getEnv } from '../config/env.js';
import { logCall, logError } from '../config/logger.js';
import { RATE_LIMITS, UPLOAD_LIMITS } from '../config/models.js';
import { generateGroundedExplanation } from '../gemini/explain.js';
import { extractInvoiceFields } from '../gemini/extract.js';
import { triageUploadedDocument } from '../gemini/triage.js';
import {
  findMatchingDebitAlertForInvoice,
  listWorkspaceBankAlerts,
} from '../integrations/gmail-store.js';
import {
  acquireAnalysisSlot,
  createRateLimiter,
  getActorContext,
  getWorkspaceId,
  releaseAnalysisSlot,
  sniffAllowedMimeType,
} from '../middleware/security.js';
import {
  decisionRequestSchema,
  type InvoiceRecord,
  toInvoiceDto,
  voidRequestSchema,
} from '../schemas/invoice.js';
import { getBusinessProfile, recordWorkspaceActivity } from '../store/account-store.js';
import { getStore } from '../store/index.js';
import { StoreConflictError, StoreNotFoundError } from '../store/memory-file-store.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: UPLOAD_LIMITS.maxBytes,
    files: 1,
  },
});

/**
 * Resolves buffer, mimeType, and source label from either a multipart file upload or `{ sampleId }`.
 */
function resolveAnalyzeInput(req: Request): {
  buffer: Buffer;
  mimeType: string;
  sourceLabel: string;
  forceReanalyze: boolean;
} {
  const forceReanalyze = req.body?.forceReanalyze === true || req.body?.forceReanalyze === 'true';

  if (req.file) {
    const sniffed = sniffAllowedMimeType(req.file.buffer);
    if (!sniffed) {
      throw new HttpInputError(
        400,
        'UNSUPPORTED_FILE_CONTENT',
        'Uploaded file magic bytes must be JPEG, PNG, WEBP, or PDF.',
      );
    }
    return {
      buffer: req.file.buffer,
      mimeType: sniffed,
      sourceLabel: req.file.originalname || 'Uploaded bill',
      forceReanalyze,
    };
  }

  const sampleId = typeof req.body?.sampleId === 'string' ? req.body.sampleId.trim() : '';
  if (!sampleId || !/^[a-zA-Z0-9_-]+$/.test(sampleId)) {
    throw new HttpInputError(
      400,
      'MISSING_BILL_INPUT',
      'Provide either a multipart `file` (JPEG/PNG/WEBP/PDF) or a valid `sampleId`.',
    );
  }

  const { repoRoot } = getEnv();
  const samplePath = path.join(repoRoot, 'samples', `${sampleId}.pdf`);
  if (!fs.existsSync(samplePath)) {
    throw new HttpInputError(404, 'SAMPLE_NOT_FOUND', `Sample bill "${sampleId}" does not exist.`);
  }
  const buffer = fs.readFileSync(samplePath);
  const sniffed = sniffAllowedMimeType(buffer) || 'application/pdf';
  return {
    buffer,
    mimeType: sniffed,
    sourceLabel: `Sample: ${sampleId}.pdf`,
    forceReanalyze,
  };
}

export class HttpInputError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Builds the Express router for `/api/invoices/*`.
 */
export function buildInvoicesRouter(): Router {
  const router = Router();
  const analyzeLimiter = createRateLimiter('invoices.analyze', RATE_LIMITS.analyzePerMin);
  const decisionLimiter = createRateLimiter('invoices.decision', RATE_LIMITS.decisionPerMin);
  const readLimiter = createRateLimiter('invoices.read', RATE_LIMITS.defaultReadPerMin);

  router.post(
    '/analyze',
    analyzeLimiter,
    upload.single('file'),
    async (req: Request, res: Response) => {
      const workspaceId = getWorkspaceId(req);
      logCall('POST /api/invoices/analyze', {
        workspaceId,
        hasFile: Boolean(req.file),
        sampleId: req.body?.sampleId ?? null,
      });

      if (!acquireAnalysisSlot()) {
        res.setHeader('Retry-After', '5');
        res.status(429).json({
          error: {
            code: 'SERVER_BUSY',
            message: 'Too many concurrent bill analyses in flight. Retry in a few seconds.',
          },
        });
        return;
      }

      try {
        const { buffer, mimeType, sourceLabel, forceReanalyze } = resolveAnalyzeInput(req);
        const contentSha256 = createHash('sha256').update(buffer).digest('hex');
        const store = getStore();

        if (!forceReanalyze) {
          const idempotentHit = await store.findByContentHash(workspaceId, contentSha256);
          if (idempotentHit) {
            res.json({
              invoice: toInvoiceDto(idempotentHit),
              replayedFromHash: true,
            });
            return;
          }
        }

        const base64Data = buffer.toString('base64');

        // Step 1: Calibrated pre-extraction triage (Decisions API)
        const triage = await triageUploadedDocument(base64Data, mimeType);
        if (triage.docType === 'not_a_bill' && triage.docTypeConfidence >= 0.85) {
          res.status(422).json({
            error: {
              code: 'NOT_A_BILL',
              message: 'This image does not look like a supplier bill or invoice. Please upload a clear bill photo or PDF.',
              triage,
            },
          });
          return;
        }

        // Step 2: Multimodal structured extraction (Hydrogen -> Neon/Lite fallback)
        const extraction = await extractInvoiceFields(base64Data, mimeType, triage);

        // Step 3: Store lookups + pure-code integer-paise checks
        const tempPreChecks = runAllVerificationChecks({
          extracted: extraction.extracted,
          triage,
          duplicateMatch: null,
          priorApprovedPaise: [],
        });

        const [duplicateMatch, priorApprovedPaise, workspaceInvoices, profile, bankAlerts] = await Promise.all([
          store.findDuplicate(
            workspaceId,
            tempPreChecks.duplicateKey,
            tempPreChecks.fallbackDuplicateKey,
          ),
          store.listSupplierApprovedTotals(
            workspaceId,
            extraction.extracted.supplierGstin ?? '',
            extraction.extracted.supplierName,
          ),
          store.listInvoices(workspaceId, 50),
          getBusinessProfile(workspaceId),
          listWorkspaceBankAlerts(workspaceId),
        ]);

        const gstinRegistryCheck = await verifyGstinRegistryLayers({
          supplierName: extraction.extracted.supplierName,
          supplierGstin: extraction.extracted.supplierGstin ?? '',
          docFamily: tempPreChecks.docFamily,
          syntaxCheckPass: tempPreChecks.gstinSyntaxPass,
          hasTaxCharged: tempPreChecks.taxTotalPaise > 0,
          existingInvoices: workspaceInvoices.items,
        });

        const matchingBankDebit = findMatchingDebitAlertForInvoice(
          bankAlerts,
          extraction.extracted.supplierName,
          tempPreChecks.grandTotalPaise,
        );
        const extraChecks = [gstinRegistryCheck];
        if (matchingBankDebit && !duplicateMatch) {
          extraChecks.push({
            check: 'bank_debit_match',
            pass: false,
            severity: 'HIGH',
            detail: `Matched ${matchingBankDebit.bankName} **${matchingBankDebit.last4} DEBIT of ${matchingBankDebit.amountFormatted} on ${matchingBankDebit.txnDate} (UTR ${matchingBankDebit.referenceUtr}) — possible already-paid bill.`,
            meta: {
              bankAlertId: matchingBankDebit.id,
              referenceUtr: matchingBankDebit.referenceUtr,
              last4: matchingBankDebit.last4,
            },
          });
        }

        const verified = runAllVerificationChecks({
          extracted: extraction.extracted,
          triage,
          duplicateMatch,
          priorApprovedPaise,
          extraChecks,
          homeStateCode: profile.homeStateCode,
        });

        // Step 4: Grounded Hinglish + English explanation (+ numeralGuard + code fallback)
        const explanation = await generateGroundedExplanation(
          extraction.extracted,
          verified.docFamily,
          verified.grandTotalFormatted,
          verified.checks,
          verified.verdict,
        );

        const now = new Date().toISOString();
        const id = `inv_${randomUUID().slice(0, 12)}`;
        const record: InvoiceRecord = {
          id,
          workspaceId,
          sourceLabel,
          contentSha256,
          duplicateKey: verified.duplicateKey,
          docFamily: verified.docFamily,
          status: 'PENDING_APPROVAL',
          supplierName: extraction.extracted.supplierName,
          supplierGstin: (extraction.extracted.supplierGstin ?? '').trim().toUpperCase(),
          buyerGstin: (extraction.extracted.buyerGstin ?? '').trim().toUpperCase(),
          invoiceNumberRaw: extraction.extracted.invoiceNumber,
          invoiceNumberNorm: verified.invoiceNumberNorm,
          invoiceDate: extraction.extracted.invoiceDate || now.slice(0, 10),
          grandTotalPaise: verified.grandTotalPaise,
          grandTotalFormatted: verified.grandTotalFormatted,
          extracted: extraction.extracted,
          triage,
          extractionMeta: {
            modelUsed: extraction.modelUsed,
            escalated: extraction.escalated,
            durationMs: extraction.durationMs,
          },
          checks: verified.checks,
          verdict: verified.verdict,
          exposure: verified.exposure,
          explanation,
          createdAt: now,
        };

        const actor = getActorContext(req);
        await store.saveInvoice(record, {
          id: `evt_${randomUUID().slice(0, 12)}`,
          workspaceId,
          invoiceId: id,
          action: 'INVOICE_ANALYZED',
          actor: 'system',
          metadata: {
            verdict: record.verdict.tier,
            modelUsed: record.extractionMeta.modelUsed,
            sourceLabel,
          },
          createdAt: now,
        });
        await recordWorkspaceActivity({
          workspaceId,
          action: 'BILL_SCANNED',
          entityType: 'bill',
          entityId: id,
          summary: `Scanned bill ${record.supplierName} #${record.invoiceNumberRaw} (${record.grandTotalFormatted}) -> ${record.verdict.tier}`,
          actorName: actor.name,
          actorRole: actor.role,
        });

        res.json({ invoice: toInvoiceDto(record), replayedFromHash: false });
      } catch (err) {
        if (err instanceof HttpInputError) {
          res.status(err.statusCode).json({ error: { code: err.code, message: err.message } });
          return;
        }
        logError('invoices.analyze_failed', err, { workspaceId });
        res.status(502).json({
          error: {
            code: 'ANALYSIS_FAILED',
            message: 'Unable to analyze bill right now. Please try again with a clearer photo or PDF.',
          },
        });
      } finally {
        releaseAnalysisSlot();
      }
    },
  );

  router.get('/', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const rawLimit = Number(req.query.limit ?? 20);
    const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, Math.trunc(rawLimit))) : 20;
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
    try {
      const result = await getStore().listInvoices(workspaceId, limit, cursor);
      res.json({
        items: result.items.map(toInvoiceDto),
        nextCursor: result.nextCursor,
      });
    } catch (err) {
      logError('invoices.list_failed', err, { workspaceId });
      res.status(503).json({ error: { code: 'STORE_UNAVAILABLE', message: 'Database unavailable.' } });
    }
  });

  router.get('/:id', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const invoiceId = String(req.params.id ?? '');
    try {
      const inv = await getStore().getInvoice(workspaceId, invoiceId);
      if (!inv) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Invoice not found.' } });
        return;
      }
      res.json({ invoice: toInvoiceDto(inv) });
    } catch (err) {
      logError('invoices.get_failed', err, { workspaceId, invoiceId });
      res.status(503).json({ error: { code: 'STORE_UNAVAILABLE', message: 'Database unavailable.' } });
    }
  });

  router.get('/:id/verdict', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const invoiceId = String(req.params.id ?? '');
    try {
      const store = getStore();
      const inv = await store.getInvoice(workspaceId, invoiceId);
      if (!inv) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Invoice not found.' } });
        return;
      }
      const prior = await store.listSupplierApprovedTotals(
        workspaceId,
        inv.supplierGstin,
        inv.supplierName,
      );
      res.json({
        invoiceId: inv.id,
        supplierName: inv.supplierName,
        supplierGstin: inv.supplierGstin,
        invoiceNumber: inv.invoiceNumberRaw,
        grandTotal: inv.grandTotalFormatted,
        status: inv.status,
        riskVerdict: inv.verdict.tier,
        riskScore: inv.verdict.score,
        failedChecks: inv.checks.filter((c) => !c.pass),
        checks: inv.checks,
        priorApprovedBillCount: prior.length,
        explanation: inv.explanation,
      });
    } catch (err) {
      logError('invoices.verdict_failed', err, { workspaceId, invoiceId });
      res.status(503).json({ error: { code: 'STORE_UNAVAILABLE', message: 'Database unavailable.' } });
    }
  });

  router.post('/:id/decision', decisionLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const invoiceId = String(req.params.id ?? '');
    const parsed = decisionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'INVALID_DECISION_PAYLOAD', message: parsed.error.issues[0]?.message || 'Invalid body' },
      });
      return;
    }

    try {
      const actor = getActorContext(req);
      const output = await getStore().recordDecision({
        workspaceId,
        invoiceId,
        decision: parsed.data.decision,
        note: parsed.data.note,
        duplicateOverrideReason: parsed.data.duplicateOverrideReason,
        actorLabel: actor.label,
      });
      await recordWorkspaceActivity({
        workspaceId,
        action: parsed.data.decision === 'APPROVED' ? 'BILL_APPROVED' : 'BILL_REJECTED',
        entityType: 'bill',
        entityId: invoiceId,
        summary: `${parsed.data.decision === 'APPROVED' ? 'Approved' : 'Rejected'} ${output.invoice.supplierName} #${output.invoice.invoiceNumberRaw} (${output.invoice.grandTotalFormatted})`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      res.json({ invoice: toInvoiceDto(output.invoice), auditEvent: output.auditEvent });
    } catch (err) {
      if (err instanceof StoreNotFoundError) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: err.message } });
        return;
      }
      if (err instanceof StoreConflictError) {
        res.status(409).json({ error: { code: 'INVALID_STATE_TRANSITION', message: err.message } });
        return;
      }
      logError('invoices.decision_failed', err, { workspaceId, invoiceId });
      res.status(503).json({ error: { code: 'STORE_UNAVAILABLE', message: 'Failed to persist decision.' } });
    }
  });

  router.post('/:id/void', decisionLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const invoiceId = String(req.params.id ?? '');
    const parsed = voidRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'INVALID_VOID_PAYLOAD', message: 'Void reason (min 3 chars) is required.' },
      });
      return;
    }

    try {
      const actor = getActorContext(req);
      const output = await getStore().voidInvoice(
        workspaceId,
        invoiceId,
        parsed.data.reason,
        actor.label,
      );
      await recordWorkspaceActivity({
        workspaceId,
        action: 'BILL_VOIDED',
        entityType: 'bill',
        entityId: invoiceId,
        summary: `Voided ${output.invoice.supplierName} #${output.invoice.invoiceNumberRaw}: ${parsed.data.reason}`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      res.json({ invoice: toInvoiceDto(output.invoice), auditEvent: output.auditEvent });
    } catch (err) {
      if (err instanceof StoreNotFoundError) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: err.message } });
        return;
      }
      if (err instanceof StoreConflictError) {
        res.status(409).json({ error: { code: 'INVALID_STATE_TRANSITION', message: err.message } });
        return;
      }
      logError('invoices.void_failed', err, { workspaceId, invoiceId });
      res.status(503).json({ error: { code: 'STORE_UNAVAILABLE', message: 'Failed to void invoice.' } });
    }
  });

  return router;
}
