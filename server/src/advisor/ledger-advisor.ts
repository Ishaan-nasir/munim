/**
 * Feature: Persistent Multi-Document Ledger Advisor (`advisor/ledger-advisor.ts`)
 * Use Cases:
 * - Aggregates Payables, Receivables (w/ MSMED Act s.16 compound interest & trapped GST),
 *   GSTR-1/3B Filings (w/ live `Keep/Reverse ITC` override), Cash Insights & 13-week
 *   Forecast, and Company Memory in exact integer paise.
 * - Traverses the structured 5-branch Workspace Tree Index (`tree-index.ts`) with clickable
 *   tree-path citations, contextual follow-ups, numeral verification, and RFC-4180 CSV export.
 * - Drafts human-in-the-loop payment reminder emails & WhatsApp messages in 3 tones.
 */
import { computeFinancialExposure } from '../checks/exposure.js';
import { formatPaiseINR, paiseToSafeNumber, parseAmountToPaise } from '../checks/money.js';
import { verifyExplanationNumerals } from '../checks/numeral-guard.js';
import { getEnv } from '../config/env.js';
import { logCall, logGenAI } from '../config/logger.js';
import { getModels, THINKING_LEVELS, TIMEOUTS_MS } from '../config/models.js';
import { getV1Client, withTimeout } from '../gemini/client.js';
import type { BankAlertRecord } from '../integrations/gmail-store.js';
import type { FinancialExposureSummary, InvoiceRecord } from '../schemas/invoice.js';
import {
  addWorkspaceBrainFact,
  type BrainFact,
  type ChatSessionRecord,
  DEFAULT_OPENING_CASH_PAISE,
  getBaselineRecurringDebits,
  type GstFilingRecord,
  type ItcDecision,
  type ReceivableRecord,
  type StoredChatMessage,
} from '../store/workspace-data.js';
import {
  computeReceivableStatutoryMetrics,
  computeWorkspaceInsights,
  type MsmeInterestBreakdown,
  type WorkspaceInsights,
} from './insights-engine.js';
import {
  buildWorkspaceTreeIndex,
  type WorkspaceTreeIndex,
  type WorkspaceTreeNode,
  walkTreeForQuery,
} from './tree-index.js';

export type ReminderTone = 'friendly' | 'firm' | 'final';

export interface EnrichedReceivableRecord extends ReceivableRecord {
  statutory: MsmeInterestBreakdown;
}

export interface SupplierLedgerSummary {
  name: string;
  gstins: string[];
  hasGstinConflict: boolean;
  billCount: number;
  approvedCount: number;
  flaggedCount: number;
  totalApprovedPaise: number;
  totalApprovedFormatted: string;
  averageApprovedPaise: number;
  averageApprovedFormatted: string;
  lastInvoiceDate: string;
  lastVerdictTier: 'LOW' | 'MEDIUM' | 'HIGH';
  watchlist: boolean;
}

export interface ReceivablesSummary {
  totalCount: number;
  overdueCount: number;
  unpaidCount: number;
  paidCount: number;
  overdueTotalPaise: number;
  overdueTotalFormatted: string;
  unpaidTotalPaise: number;
  unpaidTotalFormatted: string;
  collectedTotalPaise: number;
  collectedTotalFormatted: string;
  totalMsmeInterestFormatted: string;
  totalTrappedGstFormatted: string;
  items: EnrichedReceivableRecord[];
}

export interface GstItcCandidateRow {
  invoiceId: string;
  supplierName: string;
  invoiceNumber: string;
  grandTotalFormatted: string;
  taxAmountFormatted: string;
  verdictTier: 'LOW' | 'MEDIUM' | 'HIGH';
  defaultEligible: boolean;
  effectiveDecision: ItcDecision;
  reason: string;
}

export interface GstFilingsSummary {
  outputGstPaise: number;
  outputGstFormatted: string;
  eligibleItcPaise: number;
  eligibleItcFormatted: string;
  blockedItcPaise: number;
  blockedItcFormatted: string;
  netGstPayablePaise: number;
  netGstPayableFormatted: string;
  nextDueLabel: string;
  gstr1Status: string;
  gstr3bStatus: string;
  itcCandidates: GstItcCandidateRow[];
  filings: GstFilingRecord[];
}

export interface WorkspaceFinancialSummary {
  totalBills: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  highRiskPendingCount: number;
  savedByMunimPaise: number;
  savedByMunimFormatted: string;
  pendingPayablesPaise: number;
  pendingPayablesFormatted: string;
  pendingSafePaise: number;
  pendingSafeFormatted: string;
  pendingHoldPaise: number;
  pendingHoldFormatted: string;
  approvedPaidPaise: number;
  approvedPaidFormatted: string;
  eligibleItcPaise: number;
  eligibleItcFormatted: string;
  blockedItcPaise: number;
  blockedItcFormatted: string;
  totalAtRiskPaise: number;
  totalAtRiskFormatted: string;
  suppliers: SupplierLedgerSummary[];
  receivablesSummary: ReceivablesSummary;
  gstFilingsSummary: GstFilingsSummary;
  insights: WorkspaceInsights;
  brainFacts: BrainFact[];
  itcDecisions: Record<string, ItcDecision>;
  treeStats: {
    mode: 'vectorless_hierarchical_tree';
    totalNodes: number;
    payablesNodes: number;
    receivablesNodes: number;
    gstFilingNodes: number;
    companyBrainNodes: number;
    pastChatNodes: number;
    partiesIndexed: number;
    samplePaths: string[];
  };
}

export interface AdvisorCitation {
  invoiceId: string;
  branch: 'payables' | 'receivables' | 'gst_filings' | 'company_brain' | 'past_chats';
  treePath: string;
  invoiceNumber: string;
  supplierName: string;
  invoiceDate: string;
  status: string;
  verdictTier: 'LOW' | 'MEDIUM' | 'HIGH';
  grandTotalFormatted: string;
  reason: string;
}

export interface AdvisorFigure {
  label: string;
  value: string;
}

export interface PaymentReminderDraft {
  receivableId: string;
  partyName: string;
  contactName: string;
  toEmail: string;
  phone: string;
  invoiceNumber: string;
  dueDate: string;
  daysOverdue: number;
  amountFormatted: string;
  msmeInterestFormatted: string;
  tone: ReminderTone;
  subject: string;
  emailBody: string;
  whatsappText: string;
  mailtoUrl: string;
  whatsappUrl: string;
  lastRemindedAt?: string;
}

export interface ClarifyingQuestion {
  question: string;
  stepLabel?: string;
  options: Array<{ label: string; prompt: string }>;
}

export interface AdvisorStepEvent {
  label: string;
  detail?: string;
}

export interface AdvisorAnswer {
  question: string;
  answer: string;
  citations: AdvisorCitation[];
  figures: AdvisorFigure[];
  askNext: string[];
  searchedBillCount: number;
  totalWorkspaceBills: number;
  treeNodesWalked: number;
  missingDataNote?: string;
  reminderDraft?: PaymentReminderDraft;
  savedBrainFact?: BrainFact;
  clarifyingQuestion?: ClarifyingQuestion;
  clarifyingQuestions?: ClarifyingQuestion[];
  modelUsed: string;
  source: 'gemini_grounded' | 'deterministic_fallback';
  toolUsed: string;
}

/**
 * Resolves exact `BigInt` paise tax amount from an invoice record.
 */
function extractTaxPaiseBig(inv: InvoiceRecord): bigint {
  const explicitTax = parseAmountToPaise(inv.extracted?.taxTotal);
  const cgst = parseAmountToPaise(inv.extracted?.cgstAmount);
  const sgst = parseAmountToPaise(inv.extracted?.sgstAmount);
  const igst = parseAmountToPaise(inv.extracted?.igstAmount);
  return explicitTax.ok
    ? explicitTax.paise
    : (cgst.ok ? cgst.paise : 0n) + (sgst.ok ? sgst.paise : 0n) + (igst.ok ? igst.paise : 0n);
}

/**
 * Ensures any invoice (including legacy or seeded records) has deterministic FinancialExposureSummary.
 */
export function resolveInvoiceExposure(inv: InvoiceRecord): FinancialExposureSummary {
  if (inv.exposure) {
    return inv.exposure;
  }

  const grandBig = BigInt(inv.grandTotalPaise || 0);
  const taxBig = extractTaxPaiseBig(inv);
  const subParsed = parseAmountToPaise(inv.extracted?.subtotalTaxableValue);
  const roundParsed = parseAmountToPaise(inv.extracted?.roundOff);

  return computeFinancialExposure({
    docFamily: inv.docFamily,
    checks: inv.checks,
    subtotalPaise: subParsed.ok ? subParsed.paise : null,
    taxTotalPaise: taxBig,
    grandTotalPaise: grandBig,
    roundOffPaise: roundParsed.ok ? roundParsed.paise : 0n,
  });
}

/**
 * Computes workspace-wide Payables, Receivables w/ MSME interest, GSTR-3B Keep/Reverse ITC,
 * 13-week Cash Forecast, Company Memory facts, and structured tree index stats.
 */
export function buildWorkspaceFinancialSummary(
  invoices: readonly InvoiceRecord[],
  receivables: readonly ReceivableRecord[] = [],
  filings: readonly GstFilingRecord[] = [],
  brainFacts: readonly BrainFact[] = [],
  itcDecisions: Record<string, ItcDecision> = {},
  pastChats: readonly ChatSessionRecord[] = [],
  openingCashPaise = DEFAULT_OPENING_CASH_PAISE,
): WorkspaceFinancialSummary {
  logCall('buildWorkspaceFinancialSummary', {
    invoiceCount: invoices.length,
    receivablesCount: receivables.length,
    filingsCount: filings.length,
    brainCount: brainFacts.length,
  });

  let pendingCount = 0;
  let approvedCount = 0;
  let rejectedCount = 0;
  let highRiskPendingCount = 0;

  let savedByMunimBig = 0n;
  let pendingPayablesBig = 0n;
  let pendingSafeBig = 0n;
  let pendingHoldBig = 0n;
  let approvedPaidBig = 0n;
  let eligibleItcBig = 0n;
  let blockedItcBig = 0n;
  let totalAtRiskBig = 0n;

  const itcCandidates: GstItcCandidateRow[] = [];

  const supplierMap = new Map<
    string,
    {
      name: string;
      gstins: Set<string>;
      billCount: number;
      approvedCount: number;
      flaggedCount: number;
      totalApprovedBig: bigint;
      lastInvoiceDate: string;
      lastVerdictTier: 'LOW' | 'MEDIUM' | 'HIGH';
    }
  >();

  for (const inv of invoices) {
    if (inv.status === 'VOIDED') continue;
    const grandBig = BigInt(inv.grandTotalPaise || 0);
    const exp = resolveInvoiceExposure(inv);
    const riskBig = BigInt(exp.totalAtRiskPaise || 0);
    const taxBig = extractTaxPaiseBig(inv);

    if (inv.status === 'PENDING_APPROVAL') {
      pendingCount += 1;
      pendingPayablesBig += grandBig;
      if (inv.verdict.tier === 'LOW') {
        pendingSafeBig += grandBig;
      } else {
        pendingHoldBig += grandBig;
      }
      if (inv.verdict.tier === 'HIGH') {
        highRiskPendingCount += 1;
      }
      totalAtRiskBig += riskBig;
    } else if (inv.status === 'APPROVED') {
      approvedCount += 1;
      approvedPaidBig += grandBig;
    } else if (inv.status === 'REJECTED') {
      rejectedCount += 1;
      savedByMunimBig += riskBig > 0n ? riskBig : inv.verdict.tier === 'HIGH' ? grandBig : 0n;
    }

    // GSTR-3B Keep / Reverse ITC accounting (non-rejected GST invoices)
    if (inv.status !== 'REJECTED' && inv.docFamily === 'gst_tax_invoice' && taxBig > 0n) {
      const defaultEligible = inv.verdict.tier === 'LOW' && BigInt(exp.blockedItcPaise) === 0n;
      const override = itcDecisions[inv.id];
      const effectiveDecision: ItcDecision = override ?? (defaultEligible ? 'KEEP' : 'REVERSE');
      if (effectiveDecision === 'KEEP') {
        eligibleItcBig += taxBig;
      } else {
        blockedItcBig += taxBig;
      }

      const failDetail =
        inv.checks.find((c) => !c.pass)?.detail ?? 'Clean GST invoice · eligible for 3B claim';
      itcCandidates.push({
        invoiceId: inv.id,
        supplierName: inv.supplierName,
        invoiceNumber: inv.invoiceNumberRaw,
        grandTotalFormatted: inv.grandTotalFormatted,
        taxAmountFormatted: formatPaiseINR(taxBig),
        verdictTier: inv.verdict.tier,
        defaultEligible,
        effectiveDecision,
        reason: failDetail,
      });
    }

    const key = (inv.supplierName || 'Unknown Supplier').trim().toLowerCase();
    const existing = supplierMap.get(key) ?? {
      name: inv.supplierName || 'Unknown Supplier',
      gstins: new Set<string>(),
      billCount: 0,
      approvedCount: 0,
      flaggedCount: 0,
      totalApprovedBig: 0n,
      lastInvoiceDate: inv.invoiceDate || '',
      lastVerdictTier: inv.verdict.tier,
    };

    if (inv.supplierGstin?.trim()) {
      existing.gstins.add(inv.supplierGstin.trim().toUpperCase());
    }
    existing.billCount += 1;
    if (inv.verdict.tier !== 'LOW') {
      existing.flaggedCount += 1;
    }
    if (inv.status === 'APPROVED') {
      existing.approvedCount += 1;
      existing.totalApprovedBig += grandBig;
    }
    if (inv.invoiceDate && inv.invoiceDate > existing.lastInvoiceDate) {
      existing.lastInvoiceDate = inv.invoiceDate;
      existing.lastVerdictTier = inv.verdict.tier;
    }
    supplierMap.set(key, existing);
  }

  const suppliers: SupplierLedgerSummary[] = Array.from(supplierMap.values())
    .map((s) => {
      const avgBig = s.approvedCount > 0 ? s.totalApprovedBig / BigInt(s.approvedCount) : 0n;
      return {
        name: s.name,
        gstins: Array.from(s.gstins),
        hasGstinConflict: s.gstins.size > 1,
        billCount: s.billCount,
        approvedCount: s.approvedCount,
        flaggedCount: s.flaggedCount,
        totalApprovedPaise: paiseToSafeNumber(s.totalApprovedBig),
        totalApprovedFormatted: formatPaiseINR(s.totalApprovedBig),
        averageApprovedPaise: paiseToSafeNumber(avgBig),
        averageApprovedFormatted: formatPaiseINR(avgBig),
        lastInvoiceDate: s.lastInvoiceDate,
        lastVerdictTier: s.lastVerdictTier,
        watchlist: s.gstins.size > 1 || s.flaggedCount > 0,
      };
    })
    .sort((a, b) => b.flaggedCount - a.flaggedCount || b.billCount - a.billCount);

  // Enrich receivables with statutory MSME s.16 interest & trapped GST
  let overdueCount = 0;
  let unpaidCount = 0;
  let paidCount = 0;
  let overdueTotalBig = 0n;
  let unpaidTotalBig = 0n;
  let collectedTotalBig = 0n;

  const enrichedReceivables: EnrichedReceivableRecord[] = receivables.map((r) => {
    const amt = BigInt(r.amountPaise || 0);
    if (r.status === 'OVERDUE') {
      overdueCount += 1;
      overdueTotalBig += amt;
      unpaidTotalBig += amt;
    } else if (r.status === 'UNPAID') {
      unpaidCount += 1;
      unpaidTotalBig += amt;
    } else if (r.status === 'PAID') {
      paidCount += 1;
      collectedTotalBig += amt;
    }
    return {
      ...r,
      statutory: computeReceivableStatutoryMetrics(r),
    };
  });

  // Insights & 13-week Cash Forecast
  const insights = computeWorkspaceInsights({
    invoices,
    receivables,
    openingCashPaise,
    recurringDebits: getBaselineRecurringDebits(),
  });

  // GST Filings BigInt net payable computation (Output GST - Eligible ITC >= 0)
  const gstr1 = filings.find((f) => f.returnType === 'GSTR-1' && f.periodCode === '2026-11') ?? filings[0];
  const gstr3b = filings.find((f) => f.returnType === 'GSTR-3B') ?? filings[1];
  const outputGstBig = gstr3b ? BigInt(gstr3b.outputTaxPaise || 0) : 0n;
  const netGstPayableBig = outputGstBig > eligibleItcBig ? outputGstBig - eligibleItcBig : 0n;
  const nextDue = filings.find((f) => f.status === 'DUE_SOON' || f.status === 'OVERDUE') ?? filings[0];

  const tree: WorkspaceTreeIndex = buildWorkspaceTreeIndex(
    invoices,
    receivables,
    filings,
    brainFacts,
    pastChats,
  );

  return {
    totalBills: invoices.filter((i) => i.status !== 'VOIDED').length,
    pendingCount,
    approvedCount,
    rejectedCount,
    highRiskPendingCount,
    savedByMunimPaise: paiseToSafeNumber(savedByMunimBig),
    savedByMunimFormatted: formatPaiseINR(savedByMunimBig),
    pendingPayablesPaise: paiseToSafeNumber(pendingPayablesBig),
    pendingPayablesFormatted: formatPaiseINR(pendingPayablesBig),
    pendingSafePaise: paiseToSafeNumber(pendingSafeBig),
    pendingSafeFormatted: formatPaiseINR(pendingSafeBig),
    pendingHoldPaise: paiseToSafeNumber(pendingHoldBig),
    pendingHoldFormatted: formatPaiseINR(pendingHoldBig),
    approvedPaidPaise: paiseToSafeNumber(approvedPaidBig),
    approvedPaidFormatted: formatPaiseINR(approvedPaidBig),
    eligibleItcPaise: paiseToSafeNumber(eligibleItcBig),
    eligibleItcFormatted: formatPaiseINR(eligibleItcBig),
    blockedItcPaise: paiseToSafeNumber(blockedItcBig),
    blockedItcFormatted: formatPaiseINR(blockedItcBig),
    totalAtRiskPaise: paiseToSafeNumber(totalAtRiskBig),
    totalAtRiskFormatted: formatPaiseINR(totalAtRiskBig),
    suppliers,
    receivablesSummary: {
      totalCount: enrichedReceivables.length,
      overdueCount,
      unpaidCount,
      paidCount,
      overdueTotalPaise: paiseToSafeNumber(overdueTotalBig),
      overdueTotalFormatted: formatPaiseINR(overdueTotalBig),
      unpaidTotalPaise: paiseToSafeNumber(unpaidTotalBig),
      unpaidTotalFormatted: formatPaiseINR(unpaidTotalBig),
      collectedTotalPaise: paiseToSafeNumber(collectedTotalBig),
      collectedTotalFormatted: formatPaiseINR(collectedTotalBig),
      totalMsmeInterestFormatted: insights.totalMsmeInterestFormatted,
      totalTrappedGstFormatted: insights.totalTrappedGstFormatted,
      items: enrichedReceivables,
    },
    gstFilingsSummary: {
      outputGstPaise: paiseToSafeNumber(outputGstBig),
      outputGstFormatted: formatPaiseINR(outputGstBig),
      eligibleItcPaise: paiseToSafeNumber(eligibleItcBig),
      eligibleItcFormatted: formatPaiseINR(eligibleItcBig),
      blockedItcPaise: paiseToSafeNumber(blockedItcBig),
      blockedItcFormatted: formatPaiseINR(blockedItcBig),
      netGstPayablePaise: paiseToSafeNumber(netGstPayableBig),
      netGstPayableFormatted: formatPaiseINR(netGstPayableBig),
      nextDueLabel: nextDue
        ? `${nextDue.returnType} (${nextDue.periodLabel}) · due ${nextDue.dueDate}`
        : 'All returns up to date',
      gstr1Status: gstr1?.status ?? 'UNTRACKED',
      gstr3bStatus: gstr3b?.status ?? 'UNTRACKED',
      itcCandidates,
      filings: [...filings],
    },
    insights,
    brainFacts: [...brainFacts],
    itcDecisions,
    treeStats: {
      mode: tree.mode,
      totalNodes: tree.totalNodes,
      payablesNodes: tree.branchCounts.payables,
      receivablesNodes: tree.branchCounts.receivables,
      gstFilingNodes: tree.branchCounts.gstFilings,
      companyBrainNodes: tree.branchCounts.companyBrain,
      pastChatNodes: tree.branchCounts.pastChats,
      partiesIndexed: tree.partiesIndexed,
      samplePaths: tree.nodes.slice(0, 8).map((n) => n.path),
    },
  };
}

/**
 * Generates an editable human-in-the-loop payment reminder email & WhatsApp draft in 3 tones.
 */
export async function buildReminderDraftForReceivable(
  receivable: ReceivableRecord,
  tone: ReminderTone = 'friendly',
): Promise<PaymentReminderDraft> {
  logCall('buildReminderDraftForReceivable', {
    receivableId: receivable.id,
    partyName: receivable.partyName,
    tone,
  });

  const statutory = computeReceivableStatutoryMetrics(receivable);
  const subject =
    tone === 'final'
      ? `Final Notice (MSMED s.16): Invoice ${receivable.invoiceNumber} (${receivable.amountFormatted}) — ${receivable.daysOverdue}d overdue`
      : tone === 'firm'
        ? `Urgent Follow-Up: Overdue Invoice ${receivable.invoiceNumber} (${receivable.amountFormatted})`
        : `Payment Reminder: Invoice ${receivable.invoiceNumber} (${receivable.amountFormatted})`;

  const msmeClause =
    tone === 'final' && statutory.statutoryInterestPaise > 0
      ? `\n\nAs per our Udyam MSME terms (MSMED Act s.16), statutory interest currently accrues at ${statutory.statutoryInterestFormatted}. Kindly settle the principal today to close cleanly.`
      : '';

  const defaultBody =
    tone === 'firm'
      ? `Dear ${receivable.contactName},\n\nFollowing up firmly on overdue invoice ${receivable.invoiceNumber} dated ${receivable.invoiceDate} for ${receivable.amountFormatted} (due ${receivable.dueDate}, ${receivable.daysOverdue} days overdue).\n\nKindly clear this payment today via NEFT/UPI and share the UTR reference.\n\nRegards,\nAccounts Team · Munim Ledger`
      : tone === 'final'
        ? `Dear ${receivable.contactName},\n\nThis is our final reminder for invoice ${receivable.invoiceNumber} dated ${receivable.invoiceDate} for ${receivable.amountFormatted}, now overdue by ${receivable.daysOverdue} days.${msmeClause}\n\nPlease transfer the balance immediately and confirm UTR.\n\nAccounts Team · Munim Ledger`
        : `Namaste ${receivable.contactName},\n\nHope you are doing well.\n\nGentle reminder regarding invoice ${receivable.invoiceNumber} dated ${receivable.invoiceDate} for ${receivable.amountFormatted} (due ${receivable.dueDate}).\n\nKindly share payment status / UTR when settled.\n\nWarm regards,\nAccounts Team · Munim Ledger`;

  let emailBody = defaultBody;
  const env = getEnv();
  if (env.nodeEnv !== 'test' && env.geminiApiKey && !env.geminiApiKey.includes('your_gemini')) {
    const models = getModels();
    const startedAt = Date.now();
    try {
      const ai = getV1Client();
      const res = await withTimeout(
        ai.interactions.create({
          model: models.fast,
          system_instruction: `Write a crisp Indian B2B payment reminder email body (4 short lines) in a ${tone} tone. Use ONLY exact numbers/dates provided. Never invent bank details or figures.`,
          input: JSON.stringify({
            tone,
            contactName: receivable.contactName,
            partyName: receivable.partyName,
            invoiceNumber: receivable.invoiceNumber,
            invoiceDate: receivable.invoiceDate,
            dueDate: receivable.dueDate,
            daysOverdue: receivable.daysOverdue,
            amount: receivable.amountFormatted,
            msmeInterest: tone === 'final' ? statutory.statutoryInterestFormatted : undefined,
          }),
          generation_config: {
            thinking_level: THINKING_LEVELS.explain,
            temperature: 0.2,
            max_output_tokens: 320,
          },
          store: false,
        }),
        TIMEOUTS_MS.explain,
        'advisor.reminderDraft',
      );
      const candidate = (res.output_text ?? '').trim();
      const guard = verifyExplanationNumerals(candidate, [
        receivable.invoiceNumber,
        receivable.invoiceDate,
        receivable.dueDate,
        String(receivable.daysOverdue),
        receivable.amountFormatted,
        statutory.statutoryInterestFormatted,
      ]);
      if (candidate && guard.ok) {
        emailBody = candidate;
        logGenAI({
          operation: 'advisor',
          model: models.fast,
          apiVersion: 'v1',
          prompt: `draft_reminder:${receivable.id}:${tone}`,
          output: { len: candidate.length },
          durationMs: Date.now() - startedAt,
          status: 'ok',
        });
      }
    } catch {
      // Keep clean deterministic fallback body
    }
  }

  const whatsappText =
    tone === 'final'
      ? `Namaste ${receivable.contactName}, final notice for Invoice ${receivable.invoiceNumber} (${receivable.amountFormatted}, ${receivable.daysOverdue}d overdue; MSME accrued interest ${statutory.statutoryInterestFormatted}). Kindly remit today and share UTR.`
      : `Namaste ${receivable.contactName}, gentle reminder: Invoice ${receivable.invoiceNumber} (${receivable.amountFormatted}, due ${receivable.dueDate}) is pending. Please share payment update / UTR when done.`;
  const cleanPhone = receivable.phone.replace(/[^0-9]/g, '');

  return {
    receivableId: receivable.id,
    partyName: receivable.partyName,
    contactName: receivable.contactName,
    toEmail: receivable.email,
    phone: receivable.phone,
    invoiceNumber: receivable.invoiceNumber,
    dueDate: receivable.dueDate,
    daysOverdue: receivable.daysOverdue,
    amountFormatted: receivable.amountFormatted,
    msmeInterestFormatted: statutory.statutoryInterestFormatted,
    tone,
    subject,
    emailBody,
    whatsappText,
    mailtoUrl: `mailto:${encodeURIComponent(receivable.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(emailBody)}`,
    whatsappUrl: `https://wa.me/${cleanPhone}?text=${encodeURIComponent(whatsappText)}`,
    ...(receivable.lastRemindedAt ? { lastRemindedAt: receivable.lastRemindedAt } : {}),
  };
}

/**
 * Generates RFC-4180 compliant CA Purchase Register CSV reflecting live Keep/Reverse ITC decisions.
 */
export function renderPurchaseRegisterCsv(
  invoices: readonly InvoiceRecord[],
  itcDecisions: Record<string, ItcDecision> = {},
): string {
  const esc = (v: unknown): string => {
    const s = String(v ?? '').replace(/\r?\n/g, ' ');
    return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const header = [
    'Invoice Date',
    'Invoice Number',
    'Supplier Name',
    'Supplier GSTIN',
    'Document Family',
    'Owner Status',
    'Risk Verdict',
    'Taxable Subtotal',
    'GST Tax Total',
    'Grand Total',
    'GSTR-3B ITC Decision',
    'Eligible ITC',
    'Blocked ITC',
  ].join(',');

  const rows = invoices
    .filter((i) => i.status !== 'VOIDED')
    .map((inv) => {
      const taxBig = extractTaxPaiseBig(inv);
      const exp = resolveInvoiceExposure(inv);
      const defaultEligible =
        inv.status !== 'REJECTED' &&
        inv.docFamily === 'gst_tax_invoice' &&
        inv.verdict.tier === 'LOW' &&
        BigInt(exp.blockedItcPaise) === 0n;
      const decision: ItcDecision =
        inv.status === 'REJECTED' || inv.docFamily !== 'gst_tax_invoice'
          ? 'REVERSE'
          : (itcDecisions[inv.id] ?? (defaultEligible ? 'KEEP' : 'REVERSE'));
      const eligibleStr = decision === 'KEEP' ? formatPaiseINR(taxBig) : '₹0';
      const blockedStr = decision === 'REVERSE' && inv.docFamily === 'gst_tax_invoice' ? formatPaiseINR(taxBig) : '₹0';

      return [
        inv.invoiceDate,
        inv.invoiceNumberRaw,
        inv.supplierName,
        inv.supplierGstin || 'UNREGISTERED',
        inv.docFamily,
        inv.status,
        inv.verdict.tier,
        inv.extracted?.subtotalTaxableValue || inv.grandTotalFormatted,
        formatPaiseINR(taxBig),
        inv.grandTotalFormatted,
        inv.docFamily === 'gst_tax_invoice' ? decision : 'N/A',
        eligibleStr,
        blockedStr,
      ]
        .map(esc)
        .join(',');
    });

  return [header, ...rows].join('\n');
}

function buildCustomEmailDraft(args: {
  partyName: string;
  toEmail: string;
  subject: string;
  body: string;
  phone?: string;
  invoiceNumber?: string;
  amountFormatted?: string;
  dueDate?: string;
  daysOverdue?: number;
  msmeInterestFormatted?: string;
  receivableId?: string;
  tone?: ReminderTone;
}): PaymentReminderDraft {
  const cleanPhone = (args.phone ?? '').replace(/[^0-9]/g, '');
  const waText = `${args.subject}\n\n${args.body}`;
  return {
    receivableId: args.receivableId || 'custom',
    partyName: args.partyName,
    contactName: args.partyName,
    toEmail: args.toEmail,
    phone: args.phone ?? '',
    invoiceNumber: args.invoiceNumber || 'GENERAL',
    dueDate: args.dueDate || 'N/A',
    daysOverdue: args.daysOverdue ?? 0,
    amountFormatted: args.amountFormatted || '—',
    msmeInterestFormatted: args.msmeInterestFormatted || '₹0',
    tone: args.tone ?? 'friendly',
    subject: args.subject,
    emailBody: args.body,
    whatsappText: waText,
    mailtoUrl: `mailto:${encodeURIComponent(args.toEmail)}?subject=${encodeURIComponent(args.subject)}&body=${encodeURIComponent(args.body)}`,
    whatsappUrl: cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(waText)}`
      : `https://wa.me/?text=${encodeURIComponent(waText)}`,
  };
}

const ADVISOR_AGENT_TOOLS = [
  {
    type: 'function',
    name: 'inspect_payables_bills',
    description:
      'Inspect supplier bills (payables) in the workspace ledger, including pending approvals, risk verdicts, GSTIN mismatch flags, duplicate invoice proofs, and ITC exposure.',
    parameters: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['ALL', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED'],
          description: 'Optional status filter for supplier bills.',
        },
        riskTier: {
          type: 'string',
          enum: ['ALL', 'HIGH', 'MEDIUM', 'LOW'],
          description: 'Optional risk tier filter.',
        },
        supplierQuery: {
          type: 'string',
          description: 'Optional supplier name substring or invoice number filter.',
        },
      },
    },
  },
  {
    type: 'function',
    name: 'get_receivables_and_dues',
    description:
      'Look up customer receivables (sales invoices owed TO the business), emails, phone numbers, overdue days, MSMED Act s.16 accrued interest, and trapped output GST.',
    parameters: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['ALL', 'OVERDUE', 'UNPAID', 'PAID'],
          description: 'Optional payment status filter.',
        },
        partyQuery: {
          type: 'string',
          description: 'Optional customer name or invoice number substring filter.',
        },
      },
    },
  },
  {
    type: 'function',
    name: 'get_gst_filings_and_itc',
    description:
      'Check GSTR-1 and GSTR-3B return filing statuses, due dates, ARN codes, claimable vs blocked ITC breakdown, and Net GST Payable.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'get_cash_forecast_and_insights',
    description:
      'Retrieve current opening cash balance, runway weeks, monthly burn, 13-week cash forecast lowest point, spend categories, and pay-first priority queue.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'get_bank_alerts_status',
    description:
      'Check Gmail SPF/DKIM verified HDFC/ICICI bank debit and credit alerts, UTR references, and matched pending confirmations.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'draft_email_card',
    description:
      'Open the interactive Email & Action Preview Card (with 5-second delayed-undo Send FuseButton, Mail, WhatsApp, Copy) docked above the typing bar. Call this WHENEVER the owner wants to draft, prepare, send, or open ANY email/reminder/follow-up — whether it is an overdue payment reminder OR a custom email (like asking for advance before the next deal, supplier follow-up, or CA email). Never dump a raw plain-text email draft without calling this tool.',
    parameters: {
      type: 'object',
      properties: {
        partyName: { type: 'string', description: 'Recipient company or person name.' },
        toEmail: { type: 'string', description: 'Recipient email address from workspace records or user.' },
        receivableId: {
          type: 'string',
          description: 'Optional receivable record ID if this relates to an open customer invoice.',
        },
        tone: {
          type: 'string',
          enum: ['friendly', 'firm', 'final'],
          description: 'Tone for payment reminders.',
        },
        subject: {
          type: 'string',
          description: 'Email subject line (required for custom emails like advance requests).',
        },
        body: {
          type: 'string',
          description: 'Email body text (required for custom emails; omit to use verified invoice reminder template).',
        },
      },
      required: ['partyName', 'toEmail'],
    },
  },
  {
    type: 'function',
    name: 'present_question_card',
    description:
      'Present 1 to 4 interactive numbered choice cards (minimum 1, maximum 4) docked above the typing bar with pagination, inline custom reply box, and Skip button. Reason over the chat context first — do NOT always default to 3 questions; pass 1 question if a single decision suffices, or 2–4 only when distinct context-relevant decisions genuinely need input. Keep each option prompt concise (under 140 characters). Call this whenever the owner asks "any questions for me?", asks to put items/options in a card menu, or when a request is ambiguous across multiple parties, bills, or choices.',
    parameters: {
      type: 'object',
      properties: {
        questions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              question: { type: 'string', description: 'Clear single question for the owner.' },
              options: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string', description: 'Short clickable option label.' },
                    prompt: {
                      type: 'string',
                      description: 'Exact follow-up instruction to send when this option is clicked.',
                    },
                  },
                  required: ['label', 'prompt'],
                },
              },
            },
            required: ['question', 'options'],
          },
        },
      },
      required: ['questions'],
    },
  },
  {
    type: 'function',
    name: 'save_business_memory_rule',
    description:
      'Persist a standing preference, workflow instruction, or business rule into Firestore Business Memory so ALL future and fresh chats follow it automatically (e.g., "whenever I ask for mail drafts always open the interactive card", "hold bills above ₹50k").',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Clear concise rule or standing preference to save.' },
        category: {
          type: 'string',
          enum: ['rule', 'udyam', 'ca', 'vendor', 'general'],
          description: 'Category for Business Memory.',
        },
      },
      required: ['text'],
    },
  },
];

/**
 * Answers natural-language Hinglish/English queries using a genuine Gemini 4 Interactions
 * function-calling agent loop (zero keyword regex intent routing in live mode).
 */
export async function askWorkspaceAdvisor(input: {
  question: string;
  workspaceId?: string;
  invoices: readonly InvoiceRecord[];
  receivables?: readonly ReceivableRecord[];
  filings?: readonly GstFilingRecord[];
  brainFacts?: readonly BrainFact[];
  itcDecisions?: Record<string, ItcDecision>;
  pastChats?: readonly ChatSessionRecord[];
  bankAlerts?: readonly BankAlertRecord[];
  conversationHistory?: readonly StoredChatMessage[];
  activeInvoiceId?: string;
  onStep?: (step: AdvisorStepEvent) => void;
}): Promise<AdvisorAnswer> {
  const emitStep = (label: string, detail?: string) => {
    input.onStep?.({ label, ...(detail ? { detail } : {}) });
  };
  const question = input.question.trim();
  const receivables = input.receivables ?? [];
  const filings = input.filings ?? [];
  const brainFacts = input.brainFacts ?? [];
  const itcDecisions = input.itcDecisions ?? {};
  const pastChats = input.pastChats ?? [];
  const bankAlerts = input.bankAlerts ?? [];
  const workspaceId = input.workspaceId ?? 'demo-smb-01';
  const models = getModels();

  logCall('askWorkspaceAdvisor', {
    invoiceCount: input.invoices.length,
    receivablesCount: receivables.length,
    filingsCount: filings.length,
    brainCount: brainFacts.length,
    bankAlertsCount: bankAlerts.length,
  });

  const nonVoid = input.invoices.filter((i) => i.status !== 'VOIDED');
  const summary = buildWorkspaceFinancialSummary(
    input.invoices,
    receivables,
    filings,
    brainFacts,
    itcDecisions,
    pastChats,
  );
  const tree = buildWorkspaceTreeIndex(
    nonVoid,
    receivables,
    filings,
    brainFacts,
    pastChats,
  );
  const walkedNodes: WorkspaceTreeNode[] = walkTreeForQuery(tree, question, input.activeInvoiceId, 10);
  emitStep(
    'Opening workspace ledger context',
    `${tree.totalNodes} indexed nodes across 5 branches`,
  );

  const citations: AdvisorCitation[] = walkedNodes.slice(0, 5).map((n) => ({
    invoiceId: n.id,
    branch: n.branch,
    treePath: n.path,
    invoiceNumber: n.refNumber,
    supplierName: n.partyName,
    invoiceDate: n.dateLabel,
    status: n.status,
    verdictTier: n.riskOrDueTag.startsWith('HIGH') || n.status === 'OVERDUE'
      ? 'HIGH'
      : n.status === 'DUE_SOON' || n.riskOrDueTag.startsWith('MEDIUM')
        ? 'MEDIUM'
        : 'LOW',
    grandTotalFormatted: n.amountFormatted,
    reason: n.riskOrDueTag,
  }));

  const defaultFigures: AdvisorFigure[] = [
    { label: 'Pending Bills', value: `${summary.pendingCount} (${summary.pendingPayablesFormatted})` },
    { label: 'Saved by Munim', value: summary.savedByMunimFormatted },
    { label: 'Claimable ITC', value: summary.eligibleItcFormatted },
    { label: 'Overdue Dues', value: summary.receivablesSummary.overdueTotalFormatted },
  ];

  const defaultAskNext = [
    `Is my Nov/Dec GST filed?`,
    `Who hasn't paid their bills yet?`,
    `Show spend insights & cash runway`,
  ];

  const fallbackAnswer =
    nonVoid.length === 0
      ? 'Abhi ledger mein koi supplier bill nahi hai, par Receivables aur GST Filings indexed hain. Ek bill scan ya seed karke check kijiye.'
      : `Checked ${tree.totalNodes} nodes across Payables, Receivables, GST Filings & Brain: ${summary.pendingCount} bills pending (${summary.pendingPayablesFormatted}), ${summary.eligibleItcFormatted} ITC safe hai, aur ${summary.receivablesSummary.overdueTotalFormatted} customer dues overdue hain.`;

  const env = getEnv();
  // Offline / unit-test deterministic guard only (live mode always uses the Gemini 4 tool-calling agent loop)
  if (env.nodeEnv === 'test' || !env.geminiApiKey || env.geminiApiKey.includes('your_gemini')) {
    const qLower = question.toLowerCase();
    let testDraft: PaymentReminderDraft | undefined;
    if (env.nodeEnv === 'test' && (qLower.includes('remind') || qLower.includes('reminder'))) {
      const targetRec =
        receivables.find((r) =>
          r.partyName
            .toLowerCase()
            .split(/\s+/)
            .some((t) => t.length >= 4 && qLower.includes(t)),
        ) ?? receivables.find((r) => r.status === 'OVERDUE');
      if (targetRec) {
        const testTone: ReminderTone = qLower.includes('final')
          ? 'final'
          : qLower.includes('firm')
            ? 'firm'
            : 'friendly';
        testDraft = await buildReminderDraftForReceivable(targetRec, testTone);
      }
    }
    return {
      question,
      answer: fallbackAnswer,
      citations,
      figures: defaultFigures,
      askNext: defaultAskNext,
      searchedBillCount: nonVoid.length,
      totalWorkspaceBills: nonVoid.length,
      treeNodesWalked: tree.totalNodes,
      ...(testDraft ? { reminderDraft: testDraft } : {}),
      modelUsed: models.fast,
      source: 'deterministic_fallback',
      toolUsed: testDraft ? 'draft_email_card' : 'ask_document_advisor',
    };
  }

  const recentConversation = (input.conversationHistory ?? [])
    .slice(-10)
    .map((m) => ({
      role: m.role,
      text: m.text.slice(0, 360),
      ...(m.toolUsed ? { toolUsed: m.toolUsed } : {}),
      ...(m.reminderDraft
        ? {
            draftCardShown: {
              partyName: m.reminderDraft.partyName,
              toEmail: m.reminderDraft.toEmail,
              invoiceNumber: m.reminderDraft.invoiceNumber,
            },
          }
        : {}),
    }));

  const workspaceDirectory = {
    activeInvoiceId: input.activeInvoiceId ?? null,
    standingRulesAndPreferences: brainFacts.map((b) => `[${b.category.toUpperCase()}] ${b.text}`),
    receivableContacts: receivables.map((r) => ({
      id: r.id,
      partyName: r.partyName,
      email: r.email,
      invoiceNumber: r.invoiceNumber,
      amount: r.amountFormatted,
      status: r.status,
      daysOverdue: r.daysOverdue,
    })),
    pendingBillSummary: nonVoid
      .filter((i) => i.status === 'PENDING_APPROVAL')
      .map((i) => ({
        id: i.id,
        supplierName: i.supplierName,
        invoiceNumber: i.invoiceNumberRaw,
        amount: i.grandTotalFormatted,
        riskTier: i.verdict.tier,
      })),
    recentConversation,
    pastChatSummaries: pastChats
      .filter((c) => c.summaryNote)
      .slice(0, 6)
      .map((c) => ({ title: c.title, summary: c.summaryNote })),
  };

  const systemInstruction = `You are Munim, the owner's trusted voice-first Indian SMB financial & GST co-pilot.
You operate as a real tool-calling agent over the workspace ledger.

CRITICAL OPERATING RULES:
1. NEVER guess figures, emails, GSTINs, ARN codes, or statuses. Call your read tools (\`inspect_payables_bills\`, \`get_receivables_and_dues\`, \`get_gst_filings_and_itc\`, \`get_cash_forecast_and_insights\`, \`get_bank_alerts_status\`) to verify exact facts before answering.
2. Follow all \`standingRulesAndPreferences\` loaded from Business Memory (these persist across fresh chats).
3. Use \`recentConversation\` carefully to resolve references like "draft one for Bharat Paints", "open the card instead", or "switch to firm tone".
4. Whenever the owner asks to draft, prepare, write, send, or open ANY email/reminder/follow-up (whether an overdue reminder OR a custom email like requesting an advance), ALWAYS call \`draft_email_card\`. Never paste a plain-text email draft into your reply without opening the interactive card! (If you do not have an email on file for a party, politely tell them and offer \`present_question_card\` to pick a known contact or provide the email.)
5. Whenever the owner asks "any questions for me?", asks for choices/reviews in a card menu, or when a request is ambiguous across multiple bills/customers/options, ALWAYS call \`present_question_card\` with **1 to 4** concise, context-relevant questions (minimum 1, maximum 4 — do NOT always generate 3 questions; reason about how many decisions are genuinely needed right now). Keep each option's \`prompt\` concise (under 140 characters).
6. Whenever the owner states a standing workflow preference or rule (e.g., "whenever I ask for mail drafts open the card", "always include GSTIN", "hold bills above ₹50k"), ALWAYS call \`save_business_memory_rule\` so fresh future chats remember it permanently.
7. Keep your final reply crisp, warm, complete (2-4 sentences, never cut off), matching the owner's language (natural Hinglish when Hindi/Hinglish is used, clean Indian English otherwise). When \`draft_email_card\` was called, confirm the preview card is ready right above the typing bar with a 5-second undo buffer (never claim it was sent automatically).`;

  const chosenModels = [models.fast, models.secondaryFallback];
  const ai = getV1Client();

  for (const modelChoice of chosenModels) {
    const startedAt = Date.now();
    let reminderDraft: PaymentReminderDraft | undefined;
    let savedBrainFact: BrainFact | undefined;
    let clarifyingQuestions: ClarifyingQuestion[] | undefined;
    let activeFigures: AdvisorFigure[] = defaultFigures;
    let activeAskNext: string[] = defaultAskNext;
    const toolsCalled: string[] = [];
    const corpus: string[] = [
      JSON.stringify(summary),
      JSON.stringify(receivables),
      JSON.stringify(filings),
      JSON.stringify(brainFacts),
      JSON.stringify(bankAlerts),
      JSON.stringify(pastChats.map((c) => ({ title: c.title, summaryNote: c.summaryNote }))),
      JSON.stringify(recentConversation),
      ...nonVoid.map((inv) => JSON.stringify(inv)),
    ];

    const executeTool = async (name: string, rawArgs: Record<string, unknown>) => {
      toolsCalled.push(name);
      if (name === 'inspect_payables_bills') {
        const statusFilter = typeof rawArgs.status === 'string' ? rawArgs.status : 'ALL';
        const tierFilter = typeof rawArgs.riskTier === 'string' ? rawArgs.riskTier : 'ALL';
        const q = typeof rawArgs.supplierQuery === 'string' ? rawArgs.supplierQuery.toLowerCase() : '';
        emitStep('Inspecting supplier bills & checks', q ? `Filtering "${q}"` : `${nonVoid.length} bills`);
        const rows = nonVoid.filter((inv) => {
          if (statusFilter !== 'ALL' && inv.status !== statusFilter) return false;
          if (tierFilter !== 'ALL' && inv.verdict.tier !== tierFilter) return false;
          if (
            q &&
            !`${inv.supplierName} ${inv.invoiceNumberRaw} ${inv.supplierGstin}`.toLowerCase().includes(q)
          ) {
            return false;
          }
          return true;
        });
        return {
          totalMatched: rows.length,
          summary: {
            pendingCount: summary.pendingCount,
            pendingPayables: summary.pendingPayablesFormatted,
            pendingHold: summary.pendingHoldFormatted,
            savedByMunim: summary.savedByMunimFormatted,
            eligibleItc: summary.eligibleItcFormatted,
          },
          bills: rows.slice(0, 12).map((i) => ({
            id: i.id,
            supplierName: i.supplierName,
            supplierGstin: i.supplierGstin,
            invoiceNumber: i.invoiceNumberRaw,
            invoiceDate: i.invoiceDate,
            amount: i.grandTotalFormatted,
            status: i.status,
            riskTier: i.verdict.tier,
            score: i.verdict.score,
            failedChecks: i.checks.filter((c) => !c.pass).map((c) => ({ check: c.check, detail: c.detail })),
          })),
        };
      }

      if (name === 'get_receivables_and_dues') {
        const statusFilter = typeof rawArgs.status === 'string' ? rawArgs.status : 'ALL';
        const q = typeof rawArgs.partyQuery === 'string' ? rawArgs.partyQuery.toLowerCase() : '';
        emitStep('Scanning customer receivables & MSME interest', `${summary.receivablesSummary.overdueCount} overdue`);
        const rows = summary.receivablesSummary.items.filter((r) => {
          if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
          if (q && !`${r.partyName} ${r.invoiceNumber} ${r.email}`.toLowerCase().includes(q)) return false;
          return true;
        });
        activeFigures = [
          { label: 'Overdue Parties', value: `${summary.receivablesSummary.overdueCount}` },
          { label: 'Overdue Dues', value: summary.receivablesSummary.overdueTotalFormatted },
          { label: 'MSME s.16 Interest', value: summary.receivablesSummary.totalMsmeInterestFormatted },
          { label: 'Trapped Output GST', value: summary.receivablesSummary.totalTrappedGstFormatted },
        ];
        activeAskNext = [
          `Draft reminder card for ${summary.receivablesSummary.items.find((r) => r.status === 'OVERDUE')?.partyName.split(' ')[0] ?? 'Bharat Paints'}`,
          `How much GST is trapped in unpaid sales?`,
          `Is my Nov GST filed?`,
        ];
        return {
          totals: {
            overdueCount: summary.receivablesSummary.overdueCount,
            overdueTotal: summary.receivablesSummary.overdueTotalFormatted,
            unpaidTotal: summary.receivablesSummary.unpaidTotalFormatted,
            collectedTotal: summary.receivablesSummary.collectedTotalFormatted,
            totalMsmeInterest: summary.receivablesSummary.totalMsmeInterestFormatted,
            totalTrappedGst: summary.receivablesSummary.totalTrappedGstFormatted,
          },
          parties: rows.map((r) => ({
            id: r.id,
            partyName: r.partyName,
            contactName: r.contactName,
            email: r.email,
            phone: r.phone,
            invoiceNumber: r.invoiceNumber,
            dueDate: r.dueDate,
            daysOverdue: r.daysOverdue,
            status: r.status,
            amount: r.amountFormatted,
            msmeInterest: r.statutory.statutoryInterestFormatted,
            trappedGst: r.statutory.trappedGstFormatted,
          })),
        };
      }

      if (name === 'get_gst_filings_and_itc') {
        emitStep('Checking GST filings & ITC eligibility', `${filings.length} return periods`);
        activeFigures = [
          { label: 'Nov GSTR-1', value: summary.gstFilingsSummary.gstr1Status },
          { label: 'Nov GSTR-3B', value: summary.gstFilingsSummary.gstr3bStatus },
          { label: 'Claimable ITC', value: summary.gstFilingsSummary.eligibleItcFormatted },
          { label: 'Net GST Payable', value: summary.gstFilingsSummary.netGstPayableFormatted },
        ];
        return summary.gstFilingsSummary;
      }

      if (name === 'get_cash_forecast_and_insights') {
        emitStep('Computing 13-week cash forecast & spend', 'BigInt integer paise');
        activeFigures = [
          { label: 'Cash Balance', value: summary.insights.openingCashFormatted },
          { label: 'Runway', value: `${summary.insights.runwayWeeks} weeks` },
          { label: 'Monthly Burn', value: summary.insights.monthlyBurnFormatted },
          {
            label: 'Lowest Forecast',
            value: `${summary.insights.lowestForecastWeek.label} (${summary.insights.lowestForecastWeek.balanceFormatted})`,
          },
        ];
        return summary.insights;
      }

      if (name === 'get_bank_alerts_status') {
        emitStep('Checking SPF/DKIM verified bank alerts', `${bankAlerts.length} alerts`);
        return {
          totalAlerts: bankAlerts.length,
          alerts: bankAlerts.slice(0, 12).map((a) => ({
            id: a.id,
            bankName: a.bankName,
            last4: a.last4,
            side: a.side,
            counterparty: a.counterparty,
            amount: a.amountFormatted,
            utr: a.referenceUtr,
            status: a.status,
            matchedReceivableNumber: a.matchedReceivableNumber,
            matchedInvoiceNumber: a.matchedInvoiceNumber,
          })),
        };
      }

      if (name === 'draft_email_card') {
        const partyName = String(rawArgs.partyName ?? '').trim() || 'Recipient';
        const toEmail = String(rawArgs.toEmail ?? '').trim();
        const reqRecId = typeof rawArgs.receivableId === 'string' ? rawArgs.receivableId.trim() : '';
        const reqTone: ReminderTone =
          rawArgs.tone === 'final' ? 'final' : rawArgs.tone === 'firm' ? 'firm' : 'friendly';
        const customSubject = typeof rawArgs.subject === 'string' ? rawArgs.subject.trim() : '';
        const customBody = typeof rawArgs.body === 'string' ? rawArgs.body.trim() : '';

        emitStep('Preparing interactive Email Preview Card', `${partyName} (${toEmail || 'email'})`);

        const matchedRec =
          (reqRecId ? receivables.find((r) => r.id === reqRecId) : undefined) ??
          receivables.find((r) => r.email.toLowerCase() === toEmail.toLowerCase()) ??
          receivables.find((r) =>
            r.partyName.toLowerCase().includes(partyName.toLowerCase().split(/\s+/)[0] || '__'),
          );

        if (matchedRec && !customBody) {
          reminderDraft = await buildReminderDraftForReceivable(matchedRec, reqTone);
          if (customSubject) {
            reminderDraft = {
              ...reminderDraft,
              subject: customSubject,
              mailtoUrl: `mailto:${encodeURIComponent(reminderDraft.toEmail)}?subject=${encodeURIComponent(customSubject)}&body=${encodeURIComponent(reminderDraft.emailBody)}`,
            };
          }
        } else {
          reminderDraft = buildCustomEmailDraft({
            partyName,
            toEmail: toEmail || matchedRec?.email || '',
            subject:
              customSubject ||
              (matchedRec
                ? `Payment & Order Follow-Up: ${matchedRec.invoiceNumber}`
                : `Business Follow-Up — ${partyName}`),
            body:
              customBody ||
              `Namaste ${partyName} Team,\n\nHope you are doing well. Reaching out regarding our upcoming deal / account settlement.\n\nWarm regards,\nAccounts Team · Munim`,
            phone: matchedRec?.phone,
            invoiceNumber: matchedRec?.invoiceNumber,
            amountFormatted: matchedRec?.amountFormatted,
            dueDate: matchedRec?.dueDate,
            daysOverdue: matchedRec?.daysOverdue,
            receivableId: matchedRec?.id,
            tone: reqTone,
          });
        }
        activeAskNext = [
          `Switch email tone to Final MSME notice`,
          `Who else has unpaid bills right now?`,
          `Check Net GSTR-3B payable`,
        ];
        corpus.push(JSON.stringify(reminderDraft));
        return {
          ok: true,
          cardOpened: true,
          partyName: reminderDraft.partyName,
          toEmail: reminderDraft.toEmail,
          subject: reminderDraft.subject,
          note: 'Interactive review & 5-second undo Send card is now docked above the typing bar. Tell the owner concisely that the draft card is ready for review.',
        };
      }

      if (name === 'present_question_card') {
        const rawQs = Array.isArray(rawArgs.questions) ? rawArgs.questions : [];
        const parsedQs: ClarifyingQuestion[] = [];
        rawQs.forEach((qItem, idx) => {
          const obj = (qItem ?? {}) as Record<string, unknown>;
          const qText = String(obj.question ?? '').trim();
          const optsRaw = Array.isArray(obj.options) ? obj.options : [];
          const opts = optsRaw
            .map((o) => {
              const oo = (o ?? {}) as Record<string, unknown>;
              return {
                label: String(oo.label ?? '').trim(),
                prompt: String(oo.prompt ?? oo.label ?? '').trim(),
              };
            })
            .filter((o) => o.label.length > 0)
            .slice(0, 4);
          if (qText && opts.length > 0 && parsedQs.length < 4) {
            parsedQs.push({
              question: qText,
              stepLabel: `${idx + 1} of ${rawQs.length}`,
              options: opts,
            });
          }
        });

        if (parsedQs.length > 0) {
          emitStep('Opening interactive choice card', `${parsedQs.length} question${parsedQs.length === 1 ? '' : 's'}`);
          clarifyingQuestions = parsedQs;
          return {
            ok: true,
            cardOpened: true,
            questionCount: parsedQs.length,
            note: 'The interactive numbered question card is now docked above the typing bar. Keep your text reply short and friendly.',
          };
        }
        return { ok: false, error: 'No valid questions provided.' };
      }

      if (name === 'save_business_memory_rule') {
        const ruleText = String(rawArgs.text ?? '').trim();
        const cat =
          rawArgs.category === 'udyam' ||
          rawArgs.category === 'ca' ||
          rawArgs.category === 'vendor' ||
          rawArgs.category === 'general'
            ? rawArgs.category
            : 'rule';
        if (ruleText.length >= 3) {
          emitStep('Saving standing rule to Business Memory', cat.toUpperCase());
          savedBrainFact = await addWorkspaceBrainFact({
            workspaceId,
            text: ruleText,
            category: cat,
          });
          corpus.push(savedBrainFact.text);
          return {
            ok: true,
            saved: true,
            ruleId: savedBrainFact.id,
            text: savedBrainFact.text,
            category: savedBrainFact.category,
          };
        }
        return { ok: false, error: 'Rule text too short.' };
      }

      return { ok: false, error: `Unknown tool: ${name}` };
    };

    try {
      emitStep(`Consulting Munim Agent (${modelChoice})`, 'Reasoning & tool selection');
      let interaction = await withTimeout(
        ai.interactions.create({
          model: modelChoice,
          system_instruction: systemInstruction,
          input: `Owner message: "${question}"\n\nWorkspace Directory & Context:\n${JSON.stringify(workspaceDirectory)}`,
          tools: ADVISOR_AGENT_TOOLS as never,
          generation_config: {
            thinking_level: 'minimal',
            max_output_tokens: 1400,
          },
          store: true,
        }),
        TIMEOUTS_MS.explain,
        'advisor.agent.turn0',
      );

      for (let round = 0; round < 4; round += 1) {
        const steps = ((interaction as { steps?: Array<Record<string, unknown>> }).steps ?? []);
        const fnCalls = steps.filter((st) => st.type === 'function_call');
        if (fnCalls.length === 0) break;

        const fnResults: Array<{
          type: 'function_result';
          call_id: string;
          name: string;
          result: string;
        }> = [];
        for (const fc of fnCalls) {
          const fcId = String(fc.id ?? `call_${round}`);
          const fcName = String(fc.name ?? '');
          const fcArgs = (fc.arguments ?? {}) as Record<string, unknown>;
          const toolOut = await executeTool(fcName, fcArgs);
          const serialized = JSON.stringify(toolOut);
          corpus.push(serialized);
          fnResults.push({
            type: 'function_result',
            call_id: fcId,
            name: fcName,
            result: serialized,
          });
        }

        interaction = await withTimeout(
          ai.interactions.create({
            model: modelChoice,
            previous_interaction_id: interaction.id,
            system_instruction: systemInstruction,
            tools: ADVISOR_AGENT_TOOLS as never,
            input: fnResults as never,
            generation_config: {
              thinking_level: 'minimal',
              max_output_tokens: 1400,
            },
            store: true,
          }),
          TIMEOUTS_MS.explain,
          `advisor.agent.turn${round + 1}`,
        );
      }

      const candidate = (interaction.output_text ?? '').trim();
      emitStep('Verifying rupees & GSTINs via Numeral Guard', 'Deterministic citation check');
      const guard = verifyExplanationNumerals(candidate, corpus);

      const finalAnswerText =
        candidate && guard.ok
          ? candidate
          : candidate && (reminderDraft || clarifyingQuestions || savedBrainFact)
            ? candidate
            : fallbackAnswer;

      logGenAI({
        operation: 'advisor',
        model: modelChoice,
        apiVersion: 'v1',
        prompt: question,
        output: {
          answerLen: finalAnswerText.length,
          toolsCalled,
          hasDraft: Boolean(reminderDraft),
          hasQuestions: Boolean(clarifyingQuestions?.length),
          hasSavedRule: Boolean(savedBrainFact),
          guardOk: guard.ok,
        },
        durationMs: Date.now() - startedAt,
        status: guard.ok ? 'ok' : 'fallback',
      });

      const primaryTool =
        reminderDraft
          ? 'draft_email_card'
          : clarifyingQuestions?.length
            ? 'present_question_card'
            : savedBrainFact
              ? 'save_business_memory_rule'
              : toolsCalled[0] || 'ask_document_advisor';

      return {
        question,
        answer: finalAnswerText,
        citations,
        figures: activeFigures,
        askNext: activeAskNext,
        searchedBillCount: nonVoid.length,
        totalWorkspaceBills: nonVoid.length,
        treeNodesWalked: tree.totalNodes,
        ...(reminderDraft ? { reminderDraft } : {}),
        ...(savedBrainFact ? { savedBrainFact } : {}),
        ...(clarifyingQuestions?.length
          ? {
              clarifyingQuestion: clarifyingQuestions[0],
              clarifyingQuestions,
            }
          : {}),
        modelUsed: modelChoice,
        source: guard.ok ? 'gemini_grounded' : 'deterministic_fallback',
        toolUsed: primaryTool,
      };
    } catch (err) {
      logGenAI({
        operation: 'advisor',
        model: modelChoice,
        apiVersion: 'v1',
        prompt: question,
        durationMs: Date.now() - startedAt,
        status: 'fallback',
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    question,
    answer: fallbackAnswer,
    citations,
    figures: defaultFigures,
    askNext: defaultAskNext,
    searchedBillCount: nonVoid.length,
    totalWorkspaceBills: nonVoid.length,
    treeNodesWalked: tree.totalNodes,
    modelUsed: chosenModels[0]!,
    source: 'deterministic_fallback',
    toolUsed: 'ask_document_advisor',
  };
}
