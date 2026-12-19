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
  modelUsed: string;
  source: 'gemini_grounded' | 'deterministic_fallback';
  toolUsed:
    | 'ask_document_advisor'
    | 'get_gst_filing_status'
    | 'get_gst_itc_summary'
    | 'get_unpaid_receivables'
    | 'draft_payment_reminder'
    | 'get_spend_insights'
    | 'remember_business_fact';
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

/**
 * Answers natural-language Hinglish/English queries across the structured 5-branch ledger index.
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
  conversationHistory?: readonly StoredChatMessage[];
  activeInvoiceId?: string;
  onStep?: (step: AdvisorStepEvent) => void;
}): Promise<AdvisorAnswer> {
  const emitStep = (label: string, detail?: string) => {
    input.onStep?.({ label, ...(detail ? { detail } : {}) });
  };
  const question = input.question.trim();
  const qLower = question.toLowerCase();
  const receivables = input.receivables ?? [];
  const filings = input.filings ?? [];
  const brainFacts = input.brainFacts ?? [];
  const itcDecisions = input.itcDecisions ?? {};
  const pastChats = input.pastChats ?? [];
  const workspaceId = input.workspaceId ?? 'demo-smb-01';
  const models = getModels();

  logCall('askWorkspaceAdvisor', {
    invoiceCount: input.invoices.length,
    receivablesCount: receivables.length,
    filingsCount: filings.length,
    brainCount: brainFacts.length,
  });

  // Handle "remember that..." / "yaad rakhna..." voice command directly into Company Brain
  const rememberMatch = /^(?:remember(?: that)?|yaad rakhna(?: ki)?|save rule)\s*[:,-]?\s*(.+)$/i.exec(
    question,
  );
  let savedBrainFact: BrainFact | undefined;
  let effectiveBrainFacts = [...brainFacts];
  if (rememberMatch && rememberMatch[1]!.trim().length >= 4) {
    savedBrainFact = await addWorkspaceBrainFact({
      workspaceId,
      text: rememberMatch[1]!.trim(),
      category: 'rule',
    });
    effectiveBrainFacts = [savedBrainFact, ...effectiveBrainFacts];
  }

  const summary = buildWorkspaceFinancialSummary(
    input.invoices,
    receivables,
    filings,
    effectiveBrainFacts,
    itcDecisions,
    pastChats,
  );
  const nonVoid = input.invoices.filter((i) => i.status !== 'VOIDED');
  const tree = buildWorkspaceTreeIndex(
    nonVoid,
    receivables,
    filings,
    effectiveBrainFacts,
    pastChats,
  );
  const walkedNodes: WorkspaceTreeNode[] = walkTreeForQuery(tree, question, input.activeInvoiceId, 10);
  emitStep(
    'Walking 5-branch workspace ledger',
    `${tree.totalNodes} nodes indexed across Payables, Receivables, GST, Rules & Chats`,
  );

  const wantsReminder =
    /\b(remind|reminder|drop a mail|send mail|email|mail bhej|follow\s?up|followup|whatsapp|msg|notice)\b/.test(
      qLower,
    );
  const wantsGstFiling = /\b(gst filed|gstr|filing|file hua|return|arn|net gst|bharna)\b/.test(qLower);
  const wantsItc = /\b(itc|input tax|reverse|blocked credit|credit)\b/.test(qLower);
  const wantsUnpaidRec =
    /\b(who hasn't paid|hasnt paid|unpaid|overdue|kisne.*pay|receivable|baki|collection|msme|interest)\b/.test(
      qLower,
    );
  const wantsInsights =
    /\b(spend|kharcha|category|forecast|runway|cash|recurring|pay first|priority|paise bache)\b/.test(
      qLower,
    );

  const tone: ReminderTone = /\bfinal\b|\bs\.?16\b|\bmsme\b/.test(qLower)
    ? 'final'
    : /\bfirm\b|\burgent\b|\bsakht\b/.test(qLower)
      ? 'firm'
      : 'friendly';

  // Detect ambiguous asks where asking a crisp clarifying question helps the owner decide first
  const overdueParties = receivables.filter((r) => r.status === 'OVERDUE');
  const namedRecParty = receivables.find((r) =>
    r.partyName
      .toLowerCase()
      .split(/\s+/)
      .some((tok) => tok.length >= 4 && qLower.includes(tok)),
  );
  let clarifyingQuestion: ClarifyingQuestion | undefined;
  if (wantsReminder && !namedRecParty && overdueParties.length >= 2) {
    clarifyingQuestion = {
      question: 'Which overdue customer should I draft the reminder for?',
      stepLabel: '1 of 1',
      options: [
        ...overdueParties.slice(0, 3).map((r) => ({
          label: `${r.partyName} (${r.amountFormatted} · ${r.daysOverdue}d overdue)`,
          prompt: `Draft a ${tone} payment reminder email for ${r.partyName}`,
        })),
        {
          label: 'List all overdue parties first',
          prompt: 'List all overdue receivables with MSME interest and due dates',
        },
      ],
    };
  } else if (
    !wantsReminder &&
    !wantsGstFiling &&
    !wantsItc &&
    !wantsUnpaidRec &&
    !wantsInsights &&
    /\b(check bill|check invoice|supplier bill|help with payment|bill check|kya karun)\b/.test(
      qLower,
    )
  ) {
    const pendingTop = nonVoid.filter((i) => i.status === 'PENDING_APPROVAL').slice(0, 3);
    if (pendingTop.length >= 2) {
      clarifyingQuestion = {
        question: 'Which pending supplier bill would you like me to verify?',
        stepLabel: '1 of 1',
        options: [
          ...pendingTop.map((i) => ({
            label: `${i.supplierName} #${i.invoiceNumberRaw} (${i.grandTotalFormatted})`,
            prompt: `Verify ${i.supplierName} bill #${i.invoiceNumberRaw} (${i.grandTotalFormatted}) and tell me if I should pay or hold.`,
          })),
          {
            label: 'Show all HIGH risk bills',
            prompt: 'Which pending supplier bills have HIGH risk fraud flags?',
          },
        ],
      };
    }
  }

  let matchedReceivable: ReceivableRecord | undefined;
  if (wantsReminder && receivables.length > 0 && !clarifyingQuestion) {
    matchedReceivable =
      namedRecParty ??
      receivables.find((r) => r.status === 'OVERDUE') ??
      receivables.find((r) => r.status !== 'PAID');
  }

  if (wantsReminder) {
    emitStep(
      clarifyingQuestion ? 'Checking overdue customer ambiguity' : 'Drafting supplier / customer reminder email',
      matchedReceivable ? matchedReceivable.partyName : `${overdueParties.length} overdue accounts`,
    );
  } else if (wantsGstFiling || wantsItc) {
    emitStep('Checking GST filings & ITC eligibility', `${filings.length} return periods loaded`);
  } else if (wantsUnpaidRec) {
    emitStep('Scanning overdue receivables & MSME s.16 interest', `${overdueParties.length} overdue parties`);
  } else if (wantsInsights) {
    emitStep('Calculating 13-week cash forecast & spend totals', 'BigInt integer paise');
  } else {
    emitStep('Inspecting supplier bills & deterministic verdicts', `${nonVoid.length} bills scanned`);
  }

  const reminderDraft = matchedReceivable
    ? await buildReminderDraftForReceivable(matchedReceivable, tone)
    : undefined;

  const toolUsed: AdvisorAnswer['toolUsed'] = savedBrainFact
    ? 'remember_business_fact'
    : reminderDraft
      ? 'draft_payment_reminder'
      : wantsGstFiling
        ? 'get_gst_filing_status'
        : wantsItc
          ? 'get_gst_itc_summary'
          : wantsUnpaidRec
            ? 'get_unpaid_receivables'
            : wantsInsights
              ? 'get_spend_insights'
              : 'ask_document_advisor';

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

  const figures: AdvisorFigure[] = wantsUnpaidRec || reminderDraft
    ? [
        { label: 'Overdue Parties', value: `${summary.receivablesSummary.overdueCount}` },
        { label: 'Overdue Dues', value: summary.receivablesSummary.overdueTotalFormatted },
        { label: 'MSME s.16 Interest', value: summary.receivablesSummary.totalMsmeInterestFormatted },
        { label: 'Trapped Output GST', value: summary.receivablesSummary.totalTrappedGstFormatted },
      ]
    : wantsGstFiling || wantsItc
      ? [
          { label: 'Nov GSTR-1', value: summary.gstFilingsSummary.gstr1Status },
          { label: 'Nov GSTR-3B', value: summary.gstFilingsSummary.gstr3bStatus },
          { label: 'Claimable ITC', value: summary.gstFilingsSummary.eligibleItcFormatted },
          { label: 'Net GST Payable', value: summary.gstFilingsSummary.netGstPayableFormatted },
        ]
      : wantsInsights
        ? [
            { label: 'Cash Balance', value: summary.insights.openingCashFormatted },
            { label: 'Runway', value: `${summary.insights.runwayWeeks} weeks` },
            { label: 'Monthly Burn', value: summary.insights.monthlyBurnFormatted },
            { label: 'Lowest Forecast', value: `${summary.insights.lowestForecastWeek.label} (${summary.insights.lowestForecastWeek.balanceFormatted})` },
          ]
        : [
            { label: 'Pending Bills', value: `${summary.pendingCount} (${summary.pendingPayablesFormatted})` },
            { label: 'Saved by Munim', value: summary.savedByMunimFormatted },
            { label: 'Claimable ITC', value: summary.eligibleItcFormatted },
            { label: 'Overdue Dues', value: summary.receivablesSummary.overdueTotalFormatted },
          ];

  const askNext = reminderDraft
    ? [
        `Switch reminder to Final MSME notice`,
        `Who else has unpaid bills right now?`,
        `Check Net GSTR-3B payable`,
      ]
    : wantsGstFiling || wantsItc
      ? [
          `Who hasn't paid their bills yet?`,
          `Show 13-week cash forecast & runway`,
          `Which bills should I pay first?`,
        ]
      : wantsUnpaidRec
        ? [
            `Draft a firm reminder mail for ${receivables.find((r) => r.status === 'OVERDUE')?.partyName.split(' ')[0] ?? 'Sharma Hardware'}`,
            `How much GST is trapped in unpaid sales?`,
            `Is my Nov GST filed?`,
          ]
        : [
            `Is my Nov/Dec GST filed?`,
            `Who hasn't paid their bills yet?`,
            `Show spend insights & cash runway`,
          ];

  const overduePartiesList = receivables
    .filter((r) => r.status === 'OVERDUE' || r.status === 'UNPAID')
    .map((r) => `${r.partyName} (${r.amountFormatted}, ${r.status === 'OVERDUE' ? `${r.daysOverdue}d overdue` : `due ${r.dueDate}`})`)
    .join('; ');

  const fallbackAnswer = savedBrainFact
    ? `Noted and saved to Company Brain: "${savedBrainFact.text}". Main aage har bill check aur advice mein yeh rule apply karunga.`
    : reminderDraft
      ? `${reminderDraft.partyName} ke invoice ${reminderDraft.invoiceNumber} (${reminderDraft.amountFormatted}, ${reminderDraft.daysOverdue} days overdue) ke liye ${tone} reminder email aur WhatsApp draft taiyar hai. Niche preview check karke 1-tap se bhej sakte hain.`
      : wantsGstFiling || wantsItc
        ? `Nov 2026 GSTR-1 FILED ho chuka hai, aur Nov GSTR-3B 2026-12-20 ko due hai (${summary.gstFilingsSummary.gstr3bStatus}). Output GST ${summary.gstFilingsSummary.outputGstFormatted} mein se ${summary.gstFilingsSummary.eligibleItcFormatted} claimable ITC ghatane ke baad Net GST Payable ${summary.gstFilingsSummary.netGstPayableFormatted} hai (${summary.gstFilingsSummary.blockedItcFormatted} ITC high-risk bills ki wajah se hold hai).`
        : wantsUnpaidRec
          ? `Abhi ${summary.receivablesSummary.overdueCount} parties overdue hain (${summary.receivablesSummary.overdueTotalFormatted} overdue, MSME s.16 interest ${summary.receivablesSummary.totalMsmeInterestFormatted}): ${overduePartiesList}. Kisi ko reminder bhejna ho toh bas naam boliye.`
          : wantsInsights
            ? `Cash position ${summary.insights.openingCashFormatted} hai (~${summary.insights.runwayWeeks} weeks runway, monthly burn ${summary.insights.monthlyBurnFormatted}). Sabse zyada kharcha ${summary.insights.spendByCategory[0]?.category ?? 'Supplies'} (${summary.insights.spendByCategory[0]?.amountFormatted ?? '₹0'}) mein hai aur lowest forecast week ${summary.insights.lowestForecastWeek.label} (${summary.insights.lowestForecastWeek.balanceFormatted}) hai.`
            : nonVoid.length === 0
              ? 'Abhi ledger mein koi supplier bill nahi hai, par Receivables aur GST Filings indexed hain. Ek bill scan ya seed karke check kijiye.'
              : `Checked ${tree.totalNodes} nodes across Payables, Receivables, GST Filings & Brain: ${summary.pendingCount} bills pending (${summary.pendingPayablesFormatted}), ${summary.eligibleItcFormatted} ITC safe hai, aur ${summary.receivablesSummary.overdueTotalFormatted} customer dues overdue hain.`;

  const env = getEnv();
  if (savedBrainFact || env.nodeEnv === 'test' || !env.geminiApiKey || env.geminiApiKey.includes('your_gemini')) {
    return {
      question,
      answer: fallbackAnswer,
      citations,
      figures,
      askNext,
      searchedBillCount: nonVoid.length,
      totalWorkspaceBills: nonVoid.length,
      treeNodesWalked: tree.totalNodes,
      ...(reminderDraft ? { reminderDraft } : {}),
      ...(savedBrainFact ? { savedBrainFact } : {}),
      modelUsed: models.fast,
      source: 'deterministic_fallback',
      toolUsed,
    };
  }

  const useDeepReasoning = /compar|history|trend|audit|why|kyun|difference|all suppliers|sab/.test(
    qLower,
  );
  const chosenModels = useDeepReasoning
    ? [models.reasoning, models.fast, models.secondaryFallback]
    : [models.fast, models.secondaryFallback];

  const recentConversation = (input.conversationHistory ?? [])
    .slice(-8)
    .map((m) => ({ role: m.role, text: m.text.slice(0, 260) }));

  const contextPayload = {
    recentConversation,
    treeTraversal: {
      mode: tree.mode,
      totalNodes: tree.totalNodes,
      walkedPaths: walkedNodes.map((n) => ({
        path: n.path,
        amount: n.amountFormatted,
        status: n.status,
        tag: n.riskOrDueTag,
      })),
    },
    workspaceSummary: {
      totalBills: summary.totalBills,
      pendingCount: summary.pendingCount,
      pendingPayables: summary.pendingPayablesFormatted,
      pendingSafe: summary.pendingSafeFormatted,
      pendingHold: summary.pendingHoldFormatted,
      savedByMunim: summary.savedByMunimFormatted,
      eligibleItc: summary.eligibleItcFormatted,
      blockedItc: summary.blockedItcFormatted,
      gstFilings: summary.gstFilingsSummary.filings,
      netGstPayable: summary.gstFilingsSummary.netGstPayableFormatted,
      insights: {
        openingCash: summary.insights.openingCashFormatted,
        runwayWeeks: summary.insights.runwayWeeks,
        monthlyBurn: summary.insights.monthlyBurnFormatted,
        lowestForecastWeek: summary.insights.lowestForecastWeek,
        topSpendCategory: summary.insights.spendByCategory.slice(0, 3),
        payFirstQueue: summary.insights.payFirstQueue.slice(0, 4),
      },
      receivablesSummary: {
        overdueCount: summary.receivablesSummary.overdueCount,
        overdueTotal: summary.receivablesSummary.overdueTotalFormatted,
        totalMsmeInterest: summary.receivablesSummary.totalMsmeInterestFormatted,
        totalTrappedGst: summary.receivablesSummary.totalTrappedGstFormatted,
        parties: enrichedPartiesPayload(summary.receivablesSummary.items),
      },
      brainFacts: effectiveBrainFacts.map((b) => b.text),
      pastChatMemory: pastChats
        .filter((c) => c.summaryNote)
        .slice(0, 6)
        .map((c) => ({ title: c.title, updatedAt: c.updatedAt, summary: c.summaryNote })),
    },
    reminderDraftReady: reminderDraft
      ? {
          partyName: reminderDraft.partyName,
          toEmail: reminderDraft.toEmail,
          tone: reminderDraft.tone,
          invoiceNumber: reminderDraft.invoiceNumber,
          amount: reminderDraft.amountFormatted,
          daysOverdue: reminderDraft.daysOverdue,
        }
      : null,
  };

  const corpus: string[] = [
    JSON.stringify(summary),
    JSON.stringify(receivables),
    JSON.stringify(filings),
    JSON.stringify(effectiveBrainFacts),
    JSON.stringify(pastChats.map((c) => ({ title: c.title, summaryNote: c.summaryNote }))),
    JSON.stringify(recentConversation),
    ...nonVoid.map((inv) => JSON.stringify(inv)),
  ];

  const ai = getV1Client();
  for (const modelChoice of chosenModels) {
    emitStep(`Synthesizing grounded answer (${modelChoice})`, 'Strict workspace JSON context');
    const startedAt = Date.now();
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: modelChoice,
          system_instruction: `You are Munim, the owner's trusted voice-first Indian SMB financial & GST co-pilot grounded in the workspace ledger tree (Payables, Receivables, GST Filings, Company Memory, Past Chats).
RULES:
- Match the owner's language warmly and naturally (conversational Hinglish when Hindi/Hinglish words are used, clear Indian English otherwise).
- Use \`recentConversation\` seamlessly so follow-ups from voice or prior chat turns stay continuous.
- Quote ONLY exact numbers, dates, ARN codes, GSTINs, and invoice numbers present in the JSON below. Never compute new math.
- If a task is ambiguous or targets multiple parties/bills without naming one, politely ask a short clarifying question before acting.
- If a reminderDraftReady object exists, tell the owner the draft email/WhatsApp is ready right below for review & delayed-undo send (never say it was sent automatically).
- Keep answers crisp (2-4 human sentences, no markdown noise).`,
          input: `Owner question: "${question}"\n\nVerified Workspace Records JSON:\n${JSON.stringify(contextPayload)}`,
          generation_config: {
            thinking_level: THINKING_LEVELS.explain,
            temperature: 0.2,
            max_output_tokens: 450,
          },
          store: false,
        }),
        TIMEOUTS_MS.explain,
        'advisor.create',
      );

      const candidate = (interaction.output_text ?? '').trim();
      emitStep('Verifying rupees & GSTINs via Numeral Guard', 'Deterministic citation check');
      const guard = verifyExplanationNumerals(candidate, corpus);
      if (candidate && guard.ok) {
        logGenAI({
          operation: 'advisor',
          model: modelChoice,
          apiVersion: 'v1',
          prompt: question,
          output: { answerLen: candidate.length, citations: citations.length, treeNodes: tree.totalNodes },
          durationMs: Date.now() - startedAt,
          status: 'ok',
        });
        return {
          question,
          answer: candidate,
          citations,
          figures,
          askNext,
          searchedBillCount: nonVoid.length,
          totalWorkspaceBills: nonVoid.length,
          treeNodesWalked: tree.totalNodes,
          ...(reminderDraft ? { reminderDraft } : {}),
          ...(clarifyingQuestion ? { clarifyingQuestion } : {}),
          modelUsed: modelChoice,
          source: 'gemini_grounded',
          toolUsed,
        };
      }

      logGenAI({
        operation: 'advisor',
        model: modelChoice,
        apiVersion: 'v1',
        prompt: question,
        output: { rejectedTokens: guard.offendingTokens },
        durationMs: Date.now() - startedAt,
        status: 'fallback',
      });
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
    figures,
    askNext,
    searchedBillCount: nonVoid.length,
    totalWorkspaceBills: nonVoid.length,
    treeNodesWalked: tree.totalNodes,
    ...(reminderDraft ? { reminderDraft } : {}),
    ...(clarifyingQuestion ? { clarifyingQuestion } : {}),
    modelUsed: chosenModels[0]!,
    source: 'deterministic_fallback',
    toolUsed,
  };
}

function enrichedPartiesPayload(items: readonly EnrichedReceivableRecord[]) {
  return items.map((r) => ({
    partyName: r.partyName,
    invoiceNumber: r.invoiceNumber,
    amount: r.amountFormatted,
    status: r.status,
    dueDate: r.dueDate,
    daysOverdue: r.daysOverdue,
    msmeInterest: r.statutory.statutoryInterestFormatted,
    trappedGst: r.statutory.trappedGstFormatted,
    email: r.email,
  }));
}
