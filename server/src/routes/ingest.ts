/**
 * Feature: Multi-Document & Zero-LLM CSV Carry-Over Ingestion Routes (`routes/ingest.ts`)
 * Use Cases:
 * - `POST /api/ingest/document`: Classifies uploaded PDFs/photos with `gemini-decision-2` and routes
 *   to Payables (full Bill Shield), Receivables (`gemini-3.5-flash-lite` + `BigInt` paise),
 *   GST Filings (`gemini-3.5-flash-lite` + ARN), or Company Brain memory.
 * - `POST /api/ingest/csv`: Imports exported Tally/Zoho/Vyapar CSV registers (Payables, Receivables,
 *   GST Filings) in pure deterministic code (0 LLM tokens).
 */
import { createHash, randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { importCsvRegister } from '../advisor/bulk-import.js';
import { buildWorkspaceFinancialSummary } from '../advisor/ledger-advisor.js';
import { parseIndianDateUtcMs } from '../checks/dates.js';
import { verifyGstinRegistryLayers } from '../checks/gstin-registry.js';
import { formatPaiseINR, parseAmountToPaise } from '../checks/money.js';
import { runAllVerificationChecks } from '../checks/run-checks.js';
import { logCall, logError } from '../config/logger.js';
import { RATE_LIMITS, UPLOAD_LIMITS } from '../config/models.js';
import { generateGroundedExplanation } from '../gemini/explain.js';
import { extractInvoiceFields } from '../gemini/extract.js';
import {
  classifyDocumentCategory,
  extractQuickDocumentFields,
  type IngestDocCategory,
} from '../gemini/ingest.js';
import { triageUploadedDocument } from '../gemini/triage.js';
import {
  acquireAnalysisSlot,
  createRateLimiter,
  getActorContext,
  getWorkspaceId,
  releaseAnalysisSlot,
  sniffAllowedMimeType,
} from '../middleware/security.js';
import { type InvoiceRecord, toInvoiceDto } from '../schemas/invoice.js';
import { recordWorkspaceActivity } from '../store/account-store.js';
import { getStore } from '../store/index.js';
import {
  addWorkspaceBrainFact,
  type ReceivableStatus,
  upsertWorkspaceGstFiling,
  upsertWorkspaceReceivable,
} from '../store/workspace-data.js';
import { loadWorkspaceBundle } from './advisor.js';

const docUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: UPLOAD_LIMITS.maxBytes, files: 1 },
});

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

const hintSchema = z
  .enum(['auto', 'supplier_bill', 'sales_invoice', 'gst_return', 'business_document'])
  .optional()
  .default('auto');

const csvBodySchema = z.object({
  kind: z.enum(['auto', 'payables', 'receivables', 'gst_filings']).optional().default('auto'),
  csvText: z.string().min(5).max(2_000_000),
});

function toIsoDateOrToday(raw: string): string {
  const ms = parseIndianDateUtcMs(raw);
  return ms === null ? new Date().toISOString().slice(0, 10) : new Date(ms).toISOString().slice(0, 10);
}

/**
 * Builds the Express router for `/api/ingest/*`.
 */
export function buildIngestRouter(): Router {
  const router = Router();
  const analyzeLimiter = createRateLimiter('ingest.document', RATE_LIMITS.analyzePerMin);
  const csvLimiter = createRateLimiter('ingest.csv', RATE_LIMITS.decisionPerMin);

  router.post(
    '/document',
    analyzeLimiter,
    docUpload.single('file'),
    async (req: Request, res: Response) => {
      const workspaceId = getWorkspaceId(req);
      if (!req.file) {
        res.status(400).json({
          error: { code: 'MISSING_FILE', message: 'Upload a JPEG, PNG, WEBP, or PDF file.' },
        });
        return;
      }

      const sniffed = sniffAllowedMimeType(req.file.buffer);
      if (!sniffed) {
        res.status(400).json({
          error: {
            code: 'UNSUPPORTED_FILE_CONTENT',
            message: 'Uploaded file magic bytes must be JPEG, PNG, WEBP, or PDF.',
          },
        });
        return;
      }

      if (!acquireAnalysisSlot()) {
        res.setHeader('Retry-After', '5');
        res.status(429).json({
          error: { code: 'SERVER_BUSY', message: 'Too many document analyses in flight. Retry shortly.' },
        });
        return;
      }

      const hintParsed = hintSchema.safeParse(req.body?.hint);
      const hint = hintParsed.success ? hintParsed.data : 'auto';
      const base64Data = req.file.buffer.toString('base64');

      logCall('POST /api/ingest/document', { workspaceId, hint, mimeType: sniffed });

      try {
        let targetCategory: IngestDocCategory = 'supplier_bill';
        if (hint !== 'auto') {
          targetCategory = hint;
        } else {
          const classified = await classifyDocumentCategory(base64Data, sniffed);
          if (classified.category === 'unrelated' && classified.confidence >= 0.85) {
            res.status(422).json({
              error: {
                code: 'NOT_A_BUSINESS_DOC',
                message: 'This file does not look like a business bill, invoice, GST filing, or certificate.',
              },
            });
            return;
          }
          targetCategory = classified.category === 'unrelated' ? 'supplier_bill' : classified.category;
        }

        if (targetCategory === 'supplier_bill') {
          const store = getStore();
          const contentSha256 = createHash('sha256').update(req.file.buffer).digest('hex');
          const triage = await triageUploadedDocument(base64Data, sniffed);
          const extraction = await extractInvoiceFields(base64Data, sniffed, triage);

          const pre = runAllVerificationChecks({
            extracted: extraction.extracted,
            triage,
            duplicateMatch: null,
            priorApprovedPaise: [],
          });

          const [dup, priorTotals, wsInvoices] = await Promise.all([
            store.findDuplicate(workspaceId, pre.duplicateKey, pre.fallbackDuplicateKey),
            store.listSupplierApprovedTotals(
              workspaceId,
              extraction.extracted.supplierGstin ?? '',
              extraction.extracted.supplierName,
            ),
            store.listInvoices(workspaceId, 50),
          ]);

          const gstinReg = await verifyGstinRegistryLayers({
            supplierName: extraction.extracted.supplierName,
            supplierGstin: extraction.extracted.supplierGstin ?? '',
            docFamily: pre.docFamily,
            syntaxCheckPass: pre.gstinSyntaxPass,
            hasTaxCharged: pre.taxTotalPaise > 0,
            existingInvoices: wsInvoices.items,
          });

          const verified = runAllVerificationChecks({
            extracted: extraction.extracted,
            triage,
            duplicateMatch: dup,
            priorApprovedPaise: priorTotals,
            extraChecks: [gstinReg],
          });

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
            sourceLabel: req.file.originalname || 'Ingested supplier bill',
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

          await store.saveInvoice(record, {
            id: `evt_${randomUUID().slice(0, 12)}`,
            workspaceId,
            invoiceId: id,
            action: 'INVOICE_ANALYZED',
            actor: 'system',
            metadata: { routedTo: 'payables', modelUsed: extraction.modelUsed },
            createdAt: now,
          });

          const b = await loadWorkspaceBundle(workspaceId);
          const actor = getActorContext(req);
          await recordWorkspaceActivity({
            workspaceId,
            action: 'DOC_INGESTED_PAYABLE',
            entityType: 'ingest',
            entityId: record.id,
            summary: `Ingested supplier bill ${record.supplierName} #${record.invoiceNumberRaw} (${record.grandTotalFormatted})`,
            actorName: actor.name,
            actorRole: actor.role,
          });
          res.status(201).json({
            routedTo: 'payables',
            modelUsed: extraction.modelUsed,
            invoice: toInvoiceDto(record),
            summary: buildWorkspaceFinancialSummary(
              b.invoices,
              b.receivables,
              b.filings,
              b.brainFacts,
              b.itcDecisions,
              b.chats,
              b.profile.openingCashPaise,
            ),
          });
          return;
        }

        if (targetCategory === 'sales_invoice') {
          const ext = await extractQuickDocumentFields('sales_invoice', base64Data, sniffed);
          const amtP = parseAmountToPaise(ext.data.totalAmountRaw);
          const amountPaise = amtP.ok && amtP.paise > 0n ? amtP.paise : 0n;
          const invoiceDate = toIsoDateOrToday(ext.data.invoiceDate);
          const dueDate = toIsoDateOrToday(ext.data.dueDate || invoiceDate);
          const dueMs = parseIndianDateUtcMs(dueDate) ?? Date.now();
          const daysOverdue =
            !ext.data.alreadyPaid && dueMs < Date.now()
              ? Math.max(0, Math.floor((Date.now() - dueMs) / 86_400_000))
              : 0;
          const status: ReceivableStatus = ext.data.alreadyPaid
            ? 'PAID'
            : daysOverdue > 0
              ? 'OVERDUE'
              : 'UNPAID';

          const receivable = await upsertWorkspaceReceivable(workspaceId, {
            partyName: ext.data.partyName,
            partyGstin: ext.data.partyGstin.trim().toUpperCase(),
            contactName: ext.data.contactName || ext.data.partyName,
            email: ext.data.email || 'billing@customer.in',
            phone: ext.data.phone,
            invoiceNumber: ext.data.invoiceNumber,
            invoiceDate,
            dueDate,
            amountPaise: Number(amountPaise),
            amountFormatted: formatPaiseINR(amountPaise),
            status,
            daysOverdue,
            ...(status === 'PAID' ? { paidAt: invoiceDate } : {}),
          });

          const b = await loadWorkspaceBundle(workspaceId);
          const actor = getActorContext(req);
          await recordWorkspaceActivity({
            workspaceId,
            action: 'DOC_INGESTED_RECEIVABLE',
            entityType: 'ingest',
            entityId: receivable.id,
            summary: `Ingested sales invoice ${receivable.partyName} #${receivable.invoiceNumber} (${receivable.amountFormatted})`,
            actorName: actor.name,
            actorRole: actor.role,
          });
          res.status(201).json({
            routedTo: 'receivables',
            modelUsed: ext.modelUsed,
            receivable,
            summary: buildWorkspaceFinancialSummary(
              b.invoices,
              b.receivables,
              b.filings,
              b.brainFacts,
              b.itcDecisions,
              b.chats,
              b.profile.openingCashPaise,
            ),
          });
          return;
        }

        if (targetCategory === 'gst_return') {
          const ext = await extractQuickDocumentFields('gst_return', base64Data, sniffed);
          const taxP = parseAmountToPaise(ext.data.outputTaxRaw);
          const outputTaxPaise = taxP.ok && taxP.paise >= 0n ? taxP.paise : 0n;
          const dueDate = toIsoDateOrToday(ext.data.dueDate);
          const periodCode =
            ext.data.periodCode.trim() || `${dueDate.slice(5, 7)}${dueDate.slice(0, 4)}`;

          const filing = await upsertWorkspaceGstFiling(workspaceId, {
            returnType: ext.data.returnType,
            periodLabel: ext.data.periodLabel,
            periodCode,
            dueDate,
            status: ext.data.status,
            outputTaxPaise: Number(outputTaxPaise),
            outputTaxFormatted: formatPaiseINR(outputTaxPaise),
            ...(ext.data.arn ? { arn: ext.data.arn } : {}),
            ...(ext.data.status === 'FILED'
              ? { filedAt: toIsoDateOrToday(ext.data.filedAt) }
              : {}),
          });

          const b = await loadWorkspaceBundle(workspaceId);
          const actor = getActorContext(req);
          await recordWorkspaceActivity({
            workspaceId,
            action: 'DOC_INGESTED_GST',
            entityType: 'ingest',
            entityId: filing.id,
            summary: `Ingested ${filing.returnType} (${filing.periodLabel}) status ${filing.status}`,
            actorName: actor.name,
            actorRole: actor.role,
          });
          res.status(201).json({
            routedTo: 'gst_filings',
            modelUsed: ext.modelUsed,
            filing,
            summary: buildWorkspaceFinancialSummary(
              b.invoices,
              b.receivables,
              b.filings,
              b.brainFacts,
              b.itcDecisions,
              b.chats,
              b.profile.openingCashPaise,
            ),
          });
          return;
        }

        const ext = await extractQuickDocumentFields('business_document', base64Data, sniffed);
        const fact = await addWorkspaceBrainFact({
          workspaceId,
          text: ext.data.summaryFact,
          category: ext.data.category,
        });
        const b = await loadWorkspaceBundle(workspaceId);
        const actor = getActorContext(req);
        await recordWorkspaceActivity({
          workspaceId,
          action: 'DOC_INGESTED_BRAIN',
          entityType: 'ingest',
          entityId: fact.id,
          summary: `Ingested business document note: ${fact.text.slice(0, 80)}`,
          actorName: actor.name,
          actorRole: actor.role,
        });
        res.status(201).json({
          routedTo: 'company_brain',
          modelUsed: ext.modelUsed,
          fact,
          summary: buildWorkspaceFinancialSummary(
            b.invoices,
            b.receivables,
            b.filings,
            b.brainFacts,
            b.itcDecisions,
            b.chats,
            b.profile.openingCashPaise,
          ),
        });
      } catch (err) {
        logError('ingest.document_failed', err, { workspaceId });
        res.status(502).json({
          error: {
            code: 'INGEST_FAILED',
            message: err instanceof Error ? err.message : 'Document ingestion failed.',
          },
        });
      } finally {
        releaseAnalysisSlot();
      }
    },
  );

  router.post(
    '/csv',
    csvLimiter,
    csvUpload.single('file'),
    async (req: Request, res: Response) => {
      const workspaceId = getWorkspaceId(req);
      let csvText = '';
      let kind: 'auto' | 'payables' | 'receivables' | 'gst_filings' = 'auto';

      if (req.file) {
        csvText = req.file.buffer.toString('utf8');
        const rawKind = typeof req.body?.kind === 'string' ? req.body.kind : 'auto';
        if (rawKind === 'payables' || rawKind === 'receivables' || rawKind === 'gst_filings') {
          kind = rawKind;
        }
      } else {
        const parsed = csvBodySchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          res.status(400).json({
            error: {
              code: 'INVALID_CSV_INPUT',
              message: 'Provide either a `.csv` file upload or `{ csvText }` JSON.',
            },
          });
          return;
        }
        csvText = parsed.data.csvText;
        kind = parsed.data.kind;
      }

      logCall('POST /api/ingest/csv', { workspaceId, kind, csvLen: csvText.length });
      try {
        const result = await importCsvRegister({
          workspaceId,
          csvText,
          kind,
          store: getStore(),
        });
        const actor = getActorContext(req);
        await recordWorkspaceActivity({
          workspaceId,
          action: 'CSV_BULK_IMPORT',
          entityType: 'ingest',
          entityId: result.kind,
          summary: `Imported ${result.importedCount} ${result.kind} rows via CSV (${result.flaggedCount} flagged)`,
          actorName: actor.name,
          actorRole: actor.role,
        });
        const b = await loadWorkspaceBundle(workspaceId);
        res.status(201).json({
          ok: true,
          ...result,
          summary: buildWorkspaceFinancialSummary(
            b.invoices,
            b.receivables,
            b.filings,
            b.brainFacts,
            b.itcDecisions,
            b.chats,
            b.profile.openingCashPaise,
          ),
        });
      } catch (err) {
        logError('ingest.csv_failed', err, { workspaceId });
        res.status(400).json({
          error: {
            code: 'CSV_IMPORT_FAILED',
            message: err instanceof Error ? err.message : 'CSV register import failed.',
          },
        });
      }
    },
  );

  return router;
}
