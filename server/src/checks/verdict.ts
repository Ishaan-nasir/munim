/**
 * Feature: Deterministic Weighted Risk Verdict Scorer (`checks/verdict.ts`)
 * Use Cases:
 * - Combines all pure-code CheckResult items, document-kind decoys (e.g. Purchase Orders),
 *   and triage tampering signals into a reproducible `LOW` / `MEDIUM` / `HIGH` verdict.
 */
import { logCall } from '../config/logger.js';
import { RISK_WEIGHTS } from '../config/models.js';
import type {
  CheckResult,
  DocumentFamily,
  RiskVerdict,
  TriageResult,
} from '../schemas/invoice.js';

/**
 * Computes deterministic `LOW` / `MEDIUM` / `HIGH` risk tier and 0..100 score from verified checks.
 */
export function computeRiskVerdict(
  checks: readonly CheckResult[],
  triage: TriageResult,
  docFamily: DocumentFamily,
): RiskVerdict {
  logCall('computeRiskVerdict', {
    checkCount: checks.length,
    docFamily,
    injectionProb: triage.injectionOrTamperProb,
  });

  let score = 0;
  let failedHighCount = 0;
  let failedMediumCount = 0;
  const failedLabels: string[] = [];

  for (const c of checks) {
    if (c.pass) continue;
    failedLabels.push(c.check);
    if (c.severity === 'HIGH') {
      score += RISK_WEIGHTS.HIGH;
      failedHighCount += 1;
    } else if (c.severity === 'MEDIUM') {
      score += RISK_WEIGHTS.MEDIUM;
      failedMediumCount += 1;
    } else {
      score += RISK_WEIGHTS.LOW;
    }
  }

  if (docFamily === 'purchase_order') {
    score = Math.max(score, RISK_WEIGHTS.verdictHighThreshold);
  }
  if (triage.injectionOrTamperProb >= 0.7) {
    score = Math.max(score + 20, RISK_WEIGHTS.verdictMediumThreshold);
  }

  score = Math.min(100, score);

  const tier =
    failedHighCount > 0 || score >= RISK_WEIGHTS.verdictHighThreshold
      ? 'HIGH'
      : failedMediumCount > 0 || score >= RISK_WEIGHTS.verdictMediumThreshold
        ? 'MEDIUM'
        : 'LOW';

  const summary =
    tier === 'HIGH'
      ? `Do not pay without resolving ${failedHighCount || failedLabels.length} high-risk flag(s): ${failedLabels.join(', ')}.`
      : tier === 'MEDIUM'
        ? `Check before paying: ${failedLabels.join(', ') || 'caution signal raised'}.`
        : 'All deterministic checks passed.';

  return {
    tier,
    score,
    failedHighCount,
    failedMediumCount,
    summary,
  };
}
