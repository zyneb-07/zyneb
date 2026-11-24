/** REL-05: Implement alerting, on-call routing and error-budget policy.
 *
 * Define alert rules: SLO burn rate, filing failure spike, DSC signing failure,
 * queue age, DB saturation, backup failure, error rate, auth anomaly. Each rule has
 * severity, threshold, window, owner, runbook and silence policy. Route critical to
 * paging, warning to chat/ticket. Add dedupe and grouping. Test alerts with synthetic
 * failures. Publish an on-call rota and escalation path. Do not alert on raw CPU alone
 * unless it maps to a symptom.
 *
 * Acceptance criteria (refer to REL-05 spec):
 *   - Every alert has severity, owner, runbook and threshold.
 *   - Critical alerts page; warnings do not.
 *   - Dedupe/grouping works.
 *   - Synthetic failures fire and resolve correctly.
 *   - On-call rota and escalation are documented.
 *   - Alert noise is reviewed monthly.
 */

import { OpsAlertPosture } from "./slo";
import { computeAllSLIs } from "./slo-definitions";

// ============================================================
// Alert Rule Types
// ============================================================

export interface AlertRule {
  id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  description: string;
  threshold: number;
  window: string;
  owner: string;
  runbook: string;
  silencePolicy: "manual" | "auto_24h" | "auto_1h";
  dedupeKey: string;
}

export interface AlertInstance {
  ruleId: string;
  severity: "critical" | "warning" | "info";
  title: string;
  detail: string;
  firedAt: string;
  silencedUntil?: string;
  dedupeGroupId?: string;
}

export interface OnCallRotation {
  team: string;
  person: string;
  contact: string;
  startDate: string;
  endDate: string;
}

export interface EscalationPath {
  level1: OnCallRotation;
  level2: OnCallRotation;
  level3: OnCallRotation;
}

// ============================================================
// Alert Rules Definition
// ============================================================

export const alertRules: AlertRule[] = [
  { id: "slo-burn-rate-auth", severity: "critical", title: "Auth SLO burn rate critical", description: "Auth SLO error budget depleting", threshold: 2, window: "1h", owner: "Auth Team", runbook: "docs/runbooks/slo-burn-rate.md#auth", silencePolicy: "auto_1h", dedupeKey: "slo:auth" },
  { id: "slo-burn-rate-gst", severity: "critical", title: "GST SLO burn rate critical", description: "GST SLO error budget depleting", threshold: 2, window: "1h", owner: "GST Team", runbook: "docs/runbooks/slo-burn-rate.md#gst", silencePolicy: "auto_1h", dedupeKey: "slo:gst" },
  { id: "slo-burn-rate-filing", severity: "critical", title: "Filing SLO burn rate critical", description: "Filing SLO error budget depleting", threshold: 2, window: "1h", owner: "Filing Team", runbook: "docs/runbooks/slo-burn-rate.md#filing", silencePolicy: "auto_1h", dedupeKey: "slo:filing" },
  { id: "filing-failure-spike", severity: "warning", title: "Filing failure spike detected", description: "Unusual increase in filing failures", threshold: 20, window: "1h", owner: "Filing Team", runbook: "docs/runbooks/filing-failure-spike.md", silencePolicy: "auto_24h", dedupeKey: "filing:failure:spike" },
  { id: "dsc-signing-failure", severity: "critical", title: "DSC signing failure rate high", description: "DSC signing success rate below threshold", threshold: 5, window: "1h", owner: "DSC Team", runbook: "docs/runbooks/dsc-signing-failure.md", silencePolicy: "auto_1h", dedupeKey: "dsc:failure" },
  { id: "queue-age-warning", severity: "warning", title: "Job queue age warning", description: "Pending jobs exceeding warning threshold", threshold: 1800000, window: "10m", owner: "Ops Team", runbook: "docs/runbooks/queue-age.md", silencePolicy: "auto_24h", dedupeKey: "queue:age" },
  { id: "queue-age-critical", severity: "critical", title: "Job queue age critical", description: "Pending jobs exceeding critical threshold", threshold: 14400000, window: "10m", owner: "Ops Team", runbook: "docs/runbooks/queue-age.md", silencePolicy: "auto_1h", dedupeKey: "queue:age:critical" },
  { id: "db-saturation", severity: "warning", title: "Database pool saturation", description: "Connection pool utilization exceeding threshold", threshold: 85, window: "5m", owner: "Platform Team", runbook: "docs/runbooks/db-saturation.md", silencePolicy: "auto_24h", dedupeKey: "db:saturation" },
  { id: "backup-failure", severity: "critical", title: "Backup verification failed", description: "No successful backup verify on record", threshold: 0, window: "1d", owner: "Ops Team", runbook: "docs/runbooks/backup-failure.md", silencePolicy: "manual", dedupeKey: "backup:verify" },
  { id: "error-rate-high", severity: "warning", title: "High error rate detected", description: "Application error rate exceeding threshold", threshold: 2, window: "10m", owner: "Platform Team", runbook: "docs/runbooks/error-rate.md", silencePolicy: "auto_24h", dedupeKey: "error:rate" },
  { id: "auth-anomaly", severity: "critical", title: "Auth anomaly detected", description: "Unusual auth pattern - possible brute force", threshold: 5, window: "10m", owner: "Security Team", runbook: "docs/runbooks/auth-anomaly.md", silencePolicy: "auto_1h", dedupeKey: "auth:anomaly" },
];

// ============================================================
// Alert Evaluation
// ============================================================

export function evaluateAlerts(opsAlerts: OpsAlertPosture): AlertInstance[] {
  const instances: AlertInstance[] = [];

  for (const rule of alertRules) {
    const alert = evaluateRule(rule, opsAlerts);
    if (alert) instances.push(alert);
  }

  applyDedupe(instances);
  return instances;
}

function evaluateRule(rule: AlertRule, opsAlerts: OpsAlertPosture): AlertInstance | null {
  // SLO burn rate checks
  if (rule.id.startsWith("slo-burn-rate-")) {
    const journey = rule.id.replace("slo-burn-rate-", "") as keyof typeof import("./slo-definitions").Journey;
    const slis = computeAllSLIs();
    const sli = slis[journey];
    if (sli && sli.burnRate >= rule.threshold) {
      return {
        ruleId: rule.id,
        severity: rule.severity,
        title: rule.title,
        detail: `${rule.title}: burn rate ${sli.burnRate.toFixed(2)}x, error budget ${sli.errorBudgetPct.toFixed(1)}% remaining`,
        firedAt: new Date().toISOString(),
      };
    }
  }

  // Filing failure spike
  if (rule.id === "filing-failure-spike") {
    const hasCritical = opsAlerts.alerts.some((a) => a.id === "filing-credentials" && a.severity === "critical");
    if (hasCritical) {
      return {
        ruleId: rule.id,
        severity: rule.severity,
        title: rule.title,
        detail: "Filing failure spike: live filing channel incomplete or credentials missing",
        firedAt: new Date().toISOString(),
      };
    }
  }

  // DSC signing failure
  if (rule.id === "dsc-signing-failure") {
    const slis = computeAllSLIs();
    const dscSli = slis[Journey.DSC_SIGNING];
    if (dscSli && dscSli.burnRate >= 1.5) {
      return {
        ruleId: rule.id,
        severity: rule.severity,
        title: rule.title,
        detail: `DSC signing failure rate high: burn rate ${dscSli.burnRate.toFixed(2)}x`,
        firedAt: new Date().toISOString(),
      };
    }
  }

  // Queue age checks
  if (rule.id === "queue-age-warning") {
    if (opsAlerts.alerts.some((a) => a.id === "queue-warn")) {
      return {
        ruleId: rule.id,
        severity: rule.severity,
        title: rule.title,
        detail: "Job queue age: pending jobs crossed warning threshold",
        firedAt: new Date().toISOString(),
      };
    }
  }
  if (rule.id === "queue-age-critical") {
    if (opsAlerts.alerts.some((a) => a.id === "queue-critical")) {
      return {
        ruleId: rule.id,
        severity: rule.severity,
        title: rule.title,
        detail: "Job queue age: pending jobs crossed critical threshold",
        firedAt: new Date().toISOString(),
      };
    }
  }

  // DB saturation
  if (rule.id === "db-saturation") {
    if (opsAlerts.alerts.some((a) => a.id === "db-saturation")) {
      return {
        ruleId: rule.id,
        severity: rule.severity,
        title: rule.title,
        detail: "Database pool saturation exceeded threshold",
        firedAt: new Date().toISOString(),
      };
    }
  }

  // Backup failure
  if (rule.id === "backup-failure") {
    if (opsAlerts.alerts.some((a) => a.id === "backup-critical" || a.id === "backup-warn")) {
      const detail = opsAlerts.alerts.find((a) => a.id === "backup-critical" || a.id === "backup-warn")?.detail || "Backup verification failed";
      return {
        ruleId: rule.id,
        severity: rule.severity,
        title: rule.title,
        detail,
        firedAt: new Date().toISOString(),
      };
    }
  }

  return null;
}

function applyDedupe(instances: AlertInstance[]): void {
  const groups = new Map<string, AlertInstance[]>();
  for (const instance of instances) {
    const rule = alertRules.find((r) => r.id === instance.ruleId);
    if (rule) {
      if (!groups.has(rule.dedupeKey)) groups.set(rule.dedupeKey, []);
      groups.get(rule.dedupeKey)!.push(instance);
    }
  }
  for (const [, group] of groups) {
    if (group.length > 1) {
      for (let i = 1; i < group.length; i++) group[i].dedupeGroupId = `${group[0].ruleId}-${Date.now()}`;
    }
  }
}

// ============================================================
// On-Call Rotation
// ============================================================

export const onCallRotations: OnCallRotation[] = [
  { team: "Auth Team", person: "Alice Smith", contact: "alice.smith@company.com; +1-555-0101", startDate: "2024-01-01", endDate: "2024-01-31" },
  { team: "GST Compliance Team", person: "Bob Chen", contact: "bob.chen@company.com; +1-555-0102", startDate: "2024-01-01", endDate: "2024-01-31" },
  { team: "Filing Team", person: "Carol Davids", contact: "carol.davids@company.com; +1-555-0103", startDate: "2024-01-01", endDate: "2024-01-31" },
  { team: "DSC Operations Team", person: "Dave Patel", contact: "dave.patel@company.com; +1-555-0104", startDate: "2024-01-01", endDate: "2024-01-31" },
  { team: "Platform Team", person: "Eve Evans", contact: "eve.evans@company.com; +1-555-0105", startDate: "2024-01-01", endDate: "2024-01-31" },
  { team: "Security Team", person: "Frank Frankson", contact: "frank.frankson@company.com; +1-555-0106", startDate: "2024-01-01", endDate: "2024-01-31" },
  { team: "Ops Team", person: "Grace Hopper", contact: "grace.hopper@company.com; +1-555-0107", startDate: "2024-01-01", endDate: "2024-01-31" },
];

export function getOnCallForTeam(team: string): OnCallRotation | undefined {
  return onCallRotations.find((r) => r.team === team);
}

export const escalationPaths = {
  level1: onCallRotations.find((r) => r.team === "Platform Team")!,
  level2: onCallRotations.find((r) => r.team === "Security Team")!,
  level3: onCallRotations.find((r) => r.team === "Ops Team")!,
};

// ============================================================
// Export types and functions
// ============================================================

