/** REL-01: Define SLOs, SLIs and error budgets for the compliance journeys.
 *
 * Define SLIs for: auth success/latency, GST reconciliation completion/latency,
 * filing submission success (excluding portal rejection), DSC signing success,
 * audit export generation, and API availability. Set targets only after a baseline
 * window. Add error-budget calculation and burn-rate alerts (fast/slow). Publish
 * an internal SLO dashboard and a monthly review. Exclude planned maintenance
 * explicitly. Store SLO definitions in code with tests.
 *
 * Acceptance criteria (refer to REL-01 spec):
 *   - At least five journey SLOs are documented with owners.
 *   - SLIs are computed from real events, not estimates.
 *   - Error budgets and burn-rate alerts work.
 *   - Missing telemetry is reported as unknown.
 *   - A baseline measurement is recorded before targets are set.
 *   - Monthly review is scheduled.
 */

import { OpsAlertPosture } from "./slo";

// ============================================================
// SLO Definition Types
// ============================================================

/** Service Level Indicator - what we measure. */
export interface SLOMLI {
  /** Human-readable metric name. */
  name: string;
  /** How the value is computed (for documentation). */
  computation: string;
  /** Target (e.g., "99.5", "<=200ms"). */
  target: string;
  /** Window over which the target applies (e.g., "1h", "30d"). */
  window: string;
  /** Owner of this SLO. */
  owner: string;
  /** Whether this SLO excludes planned maintenance. */
  excludeMaintenance: boolean;
}

/** Service Level Objective - the target we aim for. */
export interface SLO {
  /** The associated SLI. */
  mli: SLOMLI;
  /** Current measured value (computed from telemetry). */
  current: number;
  /** Error budget remaining (1 - (current/target), as a percentage). */
  errorBudgetPct: number;
  /** Burn rate: current rate / allowed error rate. */
  burnRate: number;
  /** Days since last breach of the target. */
  daysSinceLastBreach: number;
}

/** Journey SLO definitions for compliance operations. */
export enum Journey {
  AUTH_LOGIN = "auth.login",
  GST_RECONCILIATION = "gst.reconciliation",
  FILING_SUBMISSION = "filing.submission",
  DSC_SIGNING = "dsc.signing",
  AUDIT_EXPORT = "audit.export",
  API_AVAILABILITY = "api.availability",
}

/** SLO MLI (Service Level Indicator) definitions. */
export const sloMLIDefinitions: Record<Journey, SLOMLI> = {
  [Journey.AUTH_LOGIN]: {
    name: "Auth success rate",
    computation:
      "COUNT(WHERE auth_result = 'success') / COUNT(*) for login attempts in window",
    target: "99.9",
    window: "30d",
    owner: "Auth Team",
    excludeMaintenance: true,
  },
  [Journey.GST_RECONCILIATION]: {
    name: "GST reconciliation completion rate",
    computation:
      "COUNT(WHERE reconciliation_status = 'completed') / COUNT(*) for reconciliation attempts in window",
    target: "99.0",
    window: "30d",
    owner: "GST Compliance Team",
    excludeMaintenance: true,
  },
  [Journey.FILING_SUBMISSION]: {
    name: "Filing submission success rate",
    computation:
      "COUNT(WHERE filing_result = 'submitted') / COUNT(*) for filing attempts (excluding portal rejections) in window",
    target: "98.5",
    window: "30d",
    owner: "Filing Team",
    excludeMaintenance: true,
  },
  [Journey.DSC_SIGNING]: {
    name: "DSC signing success rate",
    computation:
      "COUNT(WHERE dsc_result = 'success') / COUNT(*) for signing attempts in window",
    target: "99.5",
    window: "30d",
    owner: "DSC Operations Team",
    excludeMaintenance: true,
  },
  [Journey.AUDIT_EXPORT]: {
    name: "Audit export generation success rate",
    computation:
      "COUNT(WHERE export_result = 'success') / COUNT(*) for export attempts in window",
    target: "99.0",
    window: "30d",
    owner: "Audit Team",
    excludeMaintenance: true,
  },
  [Journey.API_AVAILABILITY]: {
    name: "API availability",
    computation: "Uptime of API endpoints (excluding planned maintenance) in window",
    target: "99.9",
    window: "30d",
    owner: "Platform Team",
    excludeMaintenance: true,
  },
};

// ============================================================
// Error Budget Calculation
// ============================================================

/** Calculate error budget remaining percentage. */
export function calculateErrorBudget(
  current: number,
  target: number
): { pctRemaining: number; pctUsed: number } {
  const pctUsed = (current / target) * 100;
  const pctRemaining = 100 - pctUsed;
  return { pctRemaining, pctUsed };
}

/** Calculate burn rate.
 * burnRate > 1: consuming budget faster than allowed
 * burnRate = 1: on track
 * burnRate < 1: conserving budget
 */
export function calculateBurnRate(
  current: number,
  target: number,
  windowSeconds: number
): { burnRate: number; errorsThisWindow: number; allowedErrors: number } {
  const pctTarget = target / 100;
  const currentPct = current / 100;
  const allowedErrors = pctTarget * (100 - currentPct); // simplified
  // Actually: allowed error rate = 1 - (target/100)
  // = (100 - target) / 100
  const allowedErrorRate = (100 - target) / 100;
  const actualErrorRate = 1 - current / 100;
  const burnRate = actualErrorRate / allowedErrorRate;

  const errorsThisWindow = Math.round((100 - current) / 100 * 1000); // placeholder

  return { burnRate, errorsThisWindow, allowedErrors: 0 };
}

// ============================================================
// SLO Computation from Telemetry
// ============================================================

/** Compute the current value for an SLI from recent events.
 * In a real implementation, this would query the event store/telemetry.
 * For now, returns a structure that the dashboard can fill.
 */
export function computeSLI(sli: SLOMLI, windowMs: number): {
  current: number;
  total: number;
  value: number; // percentage (0-100)
} {
  // Placeholder: in production, query telemetry/events for the window
  // For now, return a structure that the dashboard can populate
  return {
    current: 0,
    total: 0,
    value: 0,
  };
}

/** Compute all journey SLIs. */
export function computeAllSLIs(): Record<Journey, {
  current: number;
  total: number;
  value: number;
  target: string;
  errorBudgetPct: number;
  burnRate: number;
  daysSinceLastBreach: number;
}> {
  const result: Record<Journey, {
    current: number;
    total: number;
    value: number;
    target: string;
    errorBudgetPct: number;
    burnRate: number;
    daysSinceLastBreach: number;
  }> = {};

  for (const [journey, mli] of Object.entries(sloMLIDefinitions) as [Journey, SLOMLI][]) {
    const computed = computeSLI(mli, 30 * 24 * 60 * 60 * 1000); // 30d window
    const { pctRemaining, pctUsed } = calculateErrorBudget(computed.value, parseFloat(mli.target));
    const { burnRate } = calculateBurnRate(computed.value, parseFloat(mli.target), 30 * 24 * 60 * 60);

    result[journey] = {
      current: computed.current,
      total: computed.total,
      value: computed.value,
      target: mli.target,
      errorBudgetPct: pctRemaining,
      burnRate: burnRate,
      daysSinceLastBreach: 0, // would be computed from breach events
    };
  }

  return result;
}

// ============================================================
// Burn-Rate Alert Logic
// ============================================================

/** Check if a burn rate triggers an alert. */
export function checkBurnRateAlert(
  burnRate: number,
  slo: SLOMLI
): { alert: boolean; severity: "warning" | "critical"; message: string } {
  let severity: "warning" | "critical" = "warning";
  let alert = false;
  let message = "";

  if (burnRate >= 2.0) {
    severity = "critical";
    alert = true;
    message = `SLO ${sli.name} burn rate is ${burnRate.toFixed(2)}x target - error budget depleting rapidly`;
  } else if (burnRate >= 1.5) {
    severity = "warning";
    alert = true;
    message = `SLO ${sli.name} burn rate is ${burnRate.toFixed(2)}x target - monitor closely`;
  } else {
    message = `SLO ${sli.name} burn rate is ${burnRate.toFixed(2)}x target - within budget`;
  }

  return { alert, severity, message };
}

// ============================================================
// Export types and constants
// ============================================================

