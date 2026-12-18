/**
 * Feature: Vectorless Hierarchical 4-Branch Workspace Tree Index (`advisor/tree-index.ts`)
 * Use Cases:
 * - Implements Clyve Stage 0b insight ("Vectorless hierarchical retrieval over structured trees
 *   beats flat vector chunking on Indian financial ledgers while blocking untrusted docTitle
 *   prompt injection per Law 8").
 * - Indexes 4 structured branches: `Payables`, `Receivables`, `GST Filings`, and `Company Brain`
 *   from verified Firestore records so Gemini 4 and Engine X-Ray traverse exact paths.
 */
import { logCall } from '../config/logger.js';
import type { InvoiceRecord } from '../schemas/invoice.js';
import type {
  BrainFact,
  ChatSessionRecord,
  GstFilingRecord,
  ReceivableRecord,
} from '../store/workspace-data.js';

export type TreeBranchKind =
  | 'payables'
  | 'receivables'
  | 'gst_filings'
  | 'company_brain'
  | 'past_chats';

export interface WorkspaceTreeNode {
  id: string;
  branch: TreeBranchKind;
  path: string;
  partyName: string;
  refNumber: string;
  dateLabel: string;
  amountFormatted: string;
  status: string;
  riskOrDueTag: string;
  searchableText: string;
}

export interface WorkspaceTreeIndex {
  mode: 'vectorless_hierarchical_tree';
  totalNodes: number;
  branchCounts: {
    payables: number;
    receivables: number;
    gstFilings: number;
    companyBrain: number;
    pastChats: number;
  };
  partiesIndexed: number;
  nodes: WorkspaceTreeNode[];
}

/**
 * Builds the 4-branch vectorless hierarchical index across Payables, Receivables, GST Filings, and Company Brain.
 */
export function buildWorkspaceTreeIndex(
  invoices: readonly InvoiceRecord[],
  receivables: readonly ReceivableRecord[],
  filings: readonly GstFilingRecord[],
  brainFacts: readonly BrainFact[] = [],
  pastChats: readonly ChatSessionRecord[] = [],
): WorkspaceTreeIndex {
  const nonVoid = invoices.filter((i) => i.status !== 'VOIDED');
  logCall('buildWorkspaceTreeIndex', {
    payables: nonVoid.length,
    receivables: receivables.length,
    gstFilings: filings.length,
    companyBrain: brainFacts.length,
    pastChats: pastChats.length,
  });

  const nodes: WorkspaceTreeNode[] = [];
  const partySet = new Set<string>();

  for (const inv of nonVoid) {
    const supplier = inv.supplierName || 'Unknown Supplier';
    partySet.add(`p:${supplier.toLowerCase()}`);
    const failed = inv.checks
      .filter((c) => !c.pass)
      .map((c) => c.check)
      .join(', ');
    nodes.push({
      id: inv.id,
      branch: 'payables',
      path: `Payables › ${supplier} › #${inv.invoiceNumberRaw}`,
      partyName: supplier,
      refNumber: inv.invoiceNumberRaw,
      dateLabel: inv.invoiceDate,
      amountFormatted: inv.grandTotalFormatted,
      status: inv.status,
      riskOrDueTag: failed ? `${inv.verdict.tier} (${failed})` : `${inv.status} · ${inv.verdict.tier}`,
      searchableText: `${supplier} ${inv.supplierGstin} ${inv.invoiceNumberRaw} ${inv.status} ${inv.verdict.tier} ${failed} payable purchase supplier bill`.toLowerCase(),
    });
  }

  for (const rec of receivables) {
    partySet.add(`r:${rec.partyName.toLowerCase()}`);
    const tag =
      rec.status === 'OVERDUE'
        ? `OVERDUE (${rec.daysOverdue}d)`
        : rec.status === 'UNPAID'
          ? `DUE ${rec.dueDate}`
          : 'PAID';
    nodes.push({
      id: rec.id,
      branch: 'receivables',
      path: `Receivables › ${rec.partyName} › #${rec.invoiceNumber}`,
      partyName: rec.partyName,
      refNumber: rec.invoiceNumber,
      dateLabel: rec.dueDate,
      amountFormatted: rec.amountFormatted,
      status: rec.status,
      riskOrDueTag: tag,
      searchableText: `${rec.partyName} ${rec.contactName} ${rec.email} ${rec.invoiceNumber} ${rec.status} receivable unpaid overdue reminder payment collection msme`.toLowerCase(),
    });
  }

  for (const fil of filings) {
    nodes.push({
      id: fil.id,
      branch: 'gst_filings',
      path: `GST Filings › ${fil.periodLabel} › ${fil.returnType}`,
      partyName: `${fil.returnType} (${fil.periodLabel})`,
      refNumber: fil.arn || fil.dueDate,
      dateLabel: fil.filedAt || fil.dueDate,
      amountFormatted: fil.outputTaxFormatted,
      status: fil.status,
      riskOrDueTag: fil.status === 'FILED' ? `FILED ARN ${fil.arn}` : `${fil.status} (due ${fil.dueDate})`,
      searchableText: `${fil.returnType} ${fil.periodLabel} ${fil.status} ${fil.arn ?? ''} gst filing return gstr1 gstr3b itc tax`.toLowerCase(),
    });
  }

  for (const fact of brainFacts) {
    nodes.push({
      id: fact.id,
      branch: 'company_brain',
      path: `Company Brain › ${fact.category.toUpperCase()} › ${fact.text.slice(0, 42)}`,
      partyName: `Rule (${fact.category})`,
      refNumber: fact.id,
      dateLabel: fact.createdAt.slice(0, 10),
      amountFormatted: 'Rule',
      status: 'ACTIVE',
      riskOrDueTag: fact.category,
      searchableText: `${fact.category} ${fact.text} brain memory policy udyam ceiling ca rule`.toLowerCase(),
    });
  }

  for (const chat of pastChats) {
    if (!chat.summaryNote && chat.messages.length === 0) continue;
    nodes.push({
      id: chat.id,
      branch: 'past_chats',
      path: `Past Chats › ${chat.title}`,
      partyName: chat.title,
      refNumber: `${chat.messages.length} msgs`,
      dateLabel: chat.updatedAt.slice(0, 10),
      amountFormatted: chat.starred ? 'Starred' : 'Recent',
      status: chat.starred ? 'STARRED' : 'SAVED',
      riskOrDueTag: (chat.summaryNote || chat.messages[chat.messages.length - 1]?.text || '').slice(0, 72),
      searchableText: `${chat.title} ${chat.summaryNote} ${chat.messages.map((m) => m.text).join(' ')} past chat previous earlier conversation pichli baat`.toLowerCase(),
    });
  }

  return {
    mode: 'vectorless_hierarchical_tree',
    totalNodes: nodes.length,
    branchCounts: {
      payables: nonVoid.length,
      receivables: receivables.length,
      gstFilings: filings.length,
      companyBrain: brainFacts.length,
      pastChats: pastChats.filter((c) => c.summaryNote || c.messages.length > 0).length,
    },
    partiesIndexed: partySet.size,
    nodes,
  };
}

/**
 * Traverses the 4-branch vectorless hierarchical index deterministically for a query.
 */
export function walkTreeForQuery(
  tree: WorkspaceTreeIndex,
  question: string,
  activeInvoiceId?: string,
  limit = 10,
): WorkspaceTreeNode[] {
  const qLower = question.toLowerCase();
  const wantsGst = /\b(gst|gstr|filing|filed|file hua|return|arn|itc|tax|bharna)\b/.test(qLower);
  const wantsRec = /\b(paid|unpaid|overdue|receivable|customer|party|kisne|reminder|mail|email|whatsapp|collection|baki|msme|interest)\b/.test(
    qLower,
  );
  const wantsPay = /\b(bill|invoice|supplier|vendor|pay karun|duplicate|gstin|fraud|risk|hold|reject|saved|bachaya|pay first)\b/.test(
    qLower,
  );
  const wantsBrain = /\b(brain|rule|policy|udyam|ceiling|ca|remember|yaad)\b/.test(qLower);
  const wantsPastChat = /\b(previous|earlier|last chat|past chat|pichli|baat hui|discussed|chat)\b/.test(
    qLower,
  );

  const tokens = qLower.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);

  return [...tree.nodes]
    .map((node) => {
      let score = 0;
      if (activeInvoiceId && node.id === activeInvoiceId) score += 25;
      if (wantsGst && node.branch === 'gst_filings') score += 14;
      if (wantsRec && node.branch === 'receivables') score += 14;
      if (wantsPay && node.branch === 'payables') score += 10;
      if (wantsBrain && node.branch === 'company_brain') score += 14;
      if (wantsPastChat && node.branch === 'past_chats') score += 16;

      for (const tok of tokens) {
        if (node.searchableText.includes(tok)) {
          score += 8;
        }
      }

      if (node.status === 'OVERDUE' || node.status === 'DUE_SOON' || node.riskOrDueTag.startsWith('HIGH')) {
        score += 4;
      }
      return { node, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.node);
}
