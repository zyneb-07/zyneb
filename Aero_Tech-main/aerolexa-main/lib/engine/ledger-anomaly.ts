/**
 * Ledger anomaly engine — voucher-level checks a CA would run before signing
 * off a trial balance. This is NOT the metric/log anomaly detector in
 * lib/ai/anomaly-detection.ts; it reads accounting vouchers.
 *
 * Every finding is evidence-based:
 *   - the rule that fired,
 *   - the voucher ids and the amounts,
 *   - the rupee impact (0 when the check is a review trigger with no measured
 *     loss — a round-sum journal is not automatically a loss),
 *   - the observations behind the finding.
 *
 * Rules implemented:
 *   duplicate-payment      same party + same amount, paid more than once inside
 *                          a short window (the classic double payment).
 *   backdated-entry        posted to the ledger more than `backdatingDays`
 *                          after the voucher date.
 *   round-sum-journal      a manual journal at or above a large threshold and
 *                          an exact round figure (documentation check).
 *   period-end-clustering  a month where most vouchers land in the last few
 *                          days (cut-off / window-dressing signal).
 *   after-hours-posting    a voucher posted at a weekend or outside business
 *                          hours (segregation-of-duties signal).
 *   duplicate-invoice      the same party + invoice number posted twice.
 *   classification-
 *   inconsistency          the same party booked to different ledger accounts.
 *   unexpected-movement    an account's monthly total moves beyond the share and
 *                          amount thresholds against the previous month.
 *
 * Money is in MINOR UNITS (paise) as integers.
 */

import { INR } from "./india-tax";

export class LedgerAnomalyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LedgerAnomalyError";
  }
}

export interface LedgerVoucher {
  id: string;
  /** Voucher date, yyyy-mm-dd. */
  date: string;
  /** When the entry was posted to the ledger, ISO timestamp. Optional. */
  postedAt?: string;
  /** payment | receipt | journal | sales | purchase | contra | other */
  voucherType: string;
  party?: string;
  narration?: string;
  /** Invoice / bill number, when the voucher carries one. */
  invoiceNumber?: string;
  /** Ledger account debited on the voucher. */
  debitAccount?: string;
  /** Ledger account credited on the voucher. */
  creditAccount?: string;
  /** Absolute value in paise. */
  amountMinor: number;
}

export type LedgerAnomalyRule =
  | "duplicate-payment"
  | "duplicate-invoice"
  | "classification-inconsistency"
  | "unexpected-movement"
  | "backdated-entry"
  | "round-sum-journal"
  | "period-end-clustering"
  | "after-hours-posting";

export type LedgerAnomalySeverity = "critical" | "warning" | "info";

export interface LedgerAnomalyFinding {
  id: string;
  rule: LedgerAnomalyRule;
  severity: LedgerAnomalySeverity;
  title: string;
  detail: string;
  voucherIds: string[];
  /** Measured amount at risk, in paise. Zero for pure review triggers. */
  impactMinor: number;
  evidence: string[];
}

export interface LedgerAnomalyReport {
  findings: LedgerAnomalyFinding[];
  counts: Record<LedgerAnomalyRule, number>;
  totalImpactMinor: number;
  vouchersScanned: number;
  methodology: string[];
}

export interface LedgerAnomalyThresholds {
  /** Days inside which two equal payments to one party are a duplicate. */
  duplicateWindowDays?: number;
  /** Payments below this amount are ignored for duplicate detection. */
  duplicateMinAmountMinor?: number;
  /** A manual journal at or above this amount is checked for a round figure. */
  largeJournalMinor?: number;
  /** A "round" journal is an exact multiple of this amount. */
  roundMultipleMinor?: number;
  /** How many days at the end of a month count as period end. */
  periodEndDays?: number;
  /** Share of a month's vouchers that must fall at period end to flag it. */
  periodEndShare?: number;
  /** A month needs at least this many vouchers before clustering is judged. */
  periodMinVouchers?: number;
  /** Posting date later than the voucher date by more than this is backdated. */
  backdatingDays?: number;
  /** Business hours in UTC, [start, end). */
  businessStartHour?: number;
  businessEndHour?: number;
  /** An account movement must change by at least this share of the prior month. */
  movementChangeShare?: number;
  /** An account movement must change by at least this amount to be flagged. */
  movementMinAmountMinor?: number;
}

const DEFAULTS: Required<LedgerAnomalyThresholds> = {
  duplicateWindowDays: 7,
  duplicateMinAmountMinor: INR(1000),
  largeJournalMinor: INR(500000),
  roundMultipleMinor: INR(10000),
  periodEndDays: 3,
  periodEndShare: 0.5,
  periodMinVouchers: 5,
  backdatingDays: 7,
  businessStartHour: 9,
  businessEndHour: 19,
  movementChangeShare: 0.5,
  movementMinAmountMinor: INR(500000),
};

const SEVERITY_RANK: Record<LedgerAnomalySeverity, number> = { critical: 0, warning: 1, info: 2 };

const DAY_MS = 86_400_000;

function parseDay(value: string | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function daysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / DAY_MS);
}

function normaliseParty(party: string | undefined): string {
  const text = (party ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return text || "(no party)";
}

function money(minor: number): string {
  return `₹${(minor / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function lastDayOfMonth(period: string): number {
  const [year, month] = period.split("-").map(Number);
  return new Date(Date.UTC(year!, month!, 0)).getUTCDate();
}

function clustersOf(sorted: LedgerVoucher[], windowDays: number): LedgerVoucher[][] {
  const clusters: LedgerVoucher[][] = [];
  let current: LedgerVoucher[] = [];
  for (const voucher of sorted) {
    const previous = current[current.length - 1];
    if (!previous) {
      current = [voucher];
      continue;
    }
    const gap = daysBetween(parseDay(previous.date)!, parseDay(voucher.date)!);
    if (gap <= windowDays) {
      current.push(voucher);
    } else {
      if (current.length > 1) clusters.push(current);
      current = [voucher];
    }
  }
  if (current.length > 1) clusters.push(current);
  return clusters;
}

/**
 * Scan vouchers for the five ledger signals. Pure and deterministic; pass the
 * same rows and the same thresholds and you get the same findings.
 */
export function detectLedgerAnomalies(input: {
  vouchers: LedgerVoucher[];
  thresholds?: LedgerAnomalyThresholds;
}): LedgerAnomalyReport {
  const config = { ...DEFAULTS, ...(input.thresholds ?? {}) };
  if (config.duplicateWindowDays < 0) throw new LedgerAnomalyError("duplicateWindowDays cannot be negative.");
  if (config.periodEndDays < 1) throw new LedgerAnomalyError("periodEndDays must be at least 1.");
  if (config.periodEndShare <= 0 || config.periodEndShare > 1) {
    throw new LedgerAnomalyError("periodEndShare must be greater than 0 and at most 1.");
  }
  if (config.businessEndHour <= config.businessStartHour) {
    throw new LedgerAnomalyError("businessEndHour must be after businessStartHour.");
  }
  if (config.movementChangeShare <= 0) {
    throw new LedgerAnomalyError("movementChangeShare must be greater than 0.");
  }

  const findings: LedgerAnomalyFinding[] = [];
  const valid = input.vouchers.filter((voucher) => parseDay(voucher.date) !== null);

  // ---------------------------------------------------------- duplicates
  const paymentGroups = new Map<string, LedgerVoucher[]>();
  for (const voucher of valid) {
    if (voucher.voucherType !== "payment") continue;
    if (Math.abs(voucher.amountMinor) < config.duplicateMinAmountMinor) continue;
    const key = `${normaliseParty(voucher.party)}|${Math.abs(voucher.amountMinor)}`;
    const group = paymentGroups.get(key) ?? [];
    group.push(voucher);
    paymentGroups.set(key, group);
  }

  for (const [key, group] of paymentGroups) {
    if (group.length < 2) continue;
    const [party, amountText] = key.split("|");
    const amount = Number(amountText);
    const sorted = [...group].sort((a, b) => a.date.localeCompare(b.date));
    for (const cluster of clustersOf(sorted, config.duplicateWindowDays)) {
      const impactMinor = cluster.slice(1).reduce((sum, voucher) => sum + Math.abs(voucher.amountMinor), 0);
      findings.push({
        id: `duplicate-payment:${cluster.map((voucher) => voucher.id).join(":")}`,
        rule: "duplicate-payment",
        severity: Math.abs(amount) >= config.largeJournalMinor ? "critical" : "warning",
        title: `Possible duplicate payment to ${cluster[0]!.party?.trim() || "an unnamed party"}`,
        detail: `${cluster.length} payments of ${money(amount)} to the same party within ${config.duplicateWindowDays} days. ${money(impactMinor)} beyond the first payment is at risk.`,
        voucherIds: cluster.map((voucher) => voucher.id),
        impactMinor,
        evidence: cluster.map((voucher) => `${voucher.id} · ${voucher.date} · ${money(Math.abs(voucher.amountMinor))}`),
      });
    }
  }

  // ---------------------------------------------------- duplicate invoices
  const invoiceGroups = new Map<string, LedgerVoucher[]>();
  for (const voucher of valid) {
    if (voucher.voucherType !== "sales" && voucher.voucherType !== "purchase") continue;
    const invoice = normaliseParty(voucher.invoiceNumber);
    if (!invoice) continue;
    const key = `${normaliseParty(voucher.party)}|${invoice}`;
    const group = invoiceGroups.get(key) ?? [];
    group.push(voucher);
    invoiceGroups.set(key, group);
  }
  for (const group of invoiceGroups.values()) {
    if (group.length < 2) continue;
    const amount = Math.abs(group[0]!.amountMinor);
    const impactMinor = group.slice(1).reduce((sum, voucher) => sum + Math.abs(voucher.amountMinor), 0);
    findings.push({
      id: `duplicate-invoice:${group.map((voucher) => voucher.id).join(":")}`,
      rule: "duplicate-invoice",
      severity: amount >= config.largeJournalMinor ? "critical" : "warning",
      title: `Invoice ${group[0]!.invoiceNumber} appears ${group.length} times`,
      detail: `${group.length} ${group[0]!.voucherType} vouchers carry the same party and invoice number. ${money(impactMinor)} is a possible double booking.`,
      voucherIds: group.map((voucher) => voucher.id),
      impactMinor,
      evidence: group.map(
        (voucher) =>
          `${voucher.id} · ${voucher.date} · ${voucher.invoiceNumber} · ${money(Math.abs(voucher.amountMinor))}`,
      ),
    });
  }

  // ------------------------------------------------- classification mismatch
  const partyAccounts = new Map<
    string,
    { party: string; accounts: Map<string, number>; vouchers: number; totalMinor: number }
  >();
  for (const voucher of valid) {
    if (voucher.voucherType !== "payment" && voucher.voucherType !== "journal") continue;
    const account = (voucher.debitAccount ?? "").trim();
    if (!account || !voucher.party) continue;
    const key = normaliseParty(voucher.party);
    const row = partyAccounts.get(key) ?? {
      party: voucher.party.trim(),
      accounts: new Map(),
      vouchers: 0,
      totalMinor: 0,
    };
    row.accounts.set(account, (row.accounts.get(account) ?? 0) + Math.abs(voucher.amountMinor));
    row.vouchers += 1;
    row.totalMinor += Math.abs(voucher.amountMinor);
    partyAccounts.set(key, row);
  }
  for (const row of partyAccounts.values()) {
    if (row.accounts.size < 2 || row.vouchers < 3) continue;
    const accounts = [...row.accounts.entries()].sort((a, b) => b[1] - a[1]);
    const largest = accounts[0]![1];
    const impactMinor = row.totalMinor - largest;
    findings.push({
      id: `classification-inconsistency:${normaliseParty(row.party)}`,
      rule: "classification-inconsistency",
      severity: "warning",
      title: `${row.party} is booked to ${accounts.length} different ledger accounts`,
      detail: `The same party is posted to ${accounts.map(([account]) => account).join(", ")}. ${money(impactMinor)} sits outside the main account; check the classification.`,
      voucherIds: [],
      impactMinor,
      evidence: accounts.map(([account, amount]) => `${account}: ${money(amount)}`),
    });
  }

  // --------------------------------------------------- unexpected movements
  const accountPeriods = new Map<string, Map<string, number>>();
  for (const voucher of valid) {
    const amount = Math.abs(voucher.amountMinor);
    const period = voucher.date.slice(0, 7);
    for (const account of [voucher.debitAccount, voucher.creditAccount]) {
      const name = (account ?? "").trim();
      if (!name) continue;
      const periods = accountPeriods.get(name) ?? new Map<string, number>();
      periods.set(period, (periods.get(period) ?? 0) + amount);
      accountPeriods.set(name, periods);
    }
  }
  for (const [account, periods] of accountPeriods) {
    const ordered = [...periods.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    for (let index = 1; index < ordered.length; index += 1) {
      const [priorPeriod, priorAmount] = ordered[index - 1]!;
      const [period, amount] = ordered[index]!;
      const change = amount - priorAmount;
      const share = priorAmount === 0 ? 1 : Math.abs(change) / priorAmount;
      if (Math.abs(change) < config.movementMinAmountMinor || share < config.movementChangeShare) continue;
      findings.push({
        id: `unexpected-movement:${account}:${period}`,
        rule: "unexpected-movement",
        severity: share >= 2 ? "critical" : "warning",
        title: `${account} moved ${Math.round(share * 100)}% from ${priorPeriod} to ${period}`,
        detail: `Posted value changed from ${money(priorAmount)} to ${money(amount)}. Check the supporting entries before accepting the movement.`,
        voucherIds: [],
        impactMinor: Math.abs(change),
        evidence: [`${priorPeriod}: ${money(priorAmount)}`, `${period}: ${money(amount)}`],
      });
    }
  }

  // ---------------------------------------------------------- backdating
  for (const voucher of valid) {
    if (!voucher.postedAt) continue;
    const voucherDay = parseDay(voucher.date)!;
    const postedDay = parseDay(voucher.postedAt.slice(0, 10));
    if (!postedDay) continue;
    const late = daysBetween(voucherDay, postedDay);
    if (late <= config.backdatingDays) continue;
    findings.push({
      id: `backdated-entry:${voucher.id}`,
      rule: "backdated-entry",
      severity: "warning",
      title: `Voucher ${voucher.id} posted ${late} days after its date`,
      detail: `The voucher is dated ${voucher.date} but reached the ledger on ${voucher.postedAt.slice(0, 10)}. Check the approval trail for a late posting.`,
      voucherIds: [voucher.id],
      impactMinor: Math.abs(voucher.amountMinor),
      evidence: [
        `Voucher date ${voucher.date}`,
        `Posted ${voucher.postedAt}`,
        `Amount ${money(Math.abs(voucher.amountMinor))}`,
      ],
    });
  }

  // ------------------------------------------------------ round journals
  for (const voucher of valid) {
    if (voucher.voucherType !== "journal") continue;
    const amount = Math.abs(voucher.amountMinor);
    if (amount < config.largeJournalMinor) continue;
    if (config.roundMultipleMinor <= 0 || amount % config.roundMultipleMinor !== 0) continue;
    findings.push({
      id: `round-sum-journal:${voucher.id}`,
      rule: "round-sum-journal",
      severity: "warning",
      title: `Large round-sum journal ${voucher.id}`,
      detail: `A manual journal of exactly ${money(amount)} is a documentation check, not a measured loss. Attach the working that supports it.`,
      voucherIds: [voucher.id],
      impactMinor: 0,
      evidence: [
        `Amount ${money(amount)} is an exact multiple of ${money(config.roundMultipleMinor)}`,
        voucher.narration ? `Narration: ${voucher.narration}` : "No narration recorded",
      ],
    });
  }

  // ------------------------------------------------- period-end clustering
  const byPeriod = new Map<string, LedgerVoucher[]>();
  for (const voucher of valid) {
    const period = voucher.date.slice(0, 7);
    const group = byPeriod.get(period) ?? [];
    group.push(voucher);
    byPeriod.set(period, group);
  }
  for (const [period, group] of byPeriod) {
    if (group.length < config.periodMinVouchers) continue;
    const lastDay = lastDayOfMonth(period);
    const clustered = group.filter((voucher) => Number(voucher.date.slice(8, 10)) > lastDay - config.periodEndDays);
    const share = clustered.length / group.length;
    if (clustered.length < 3 || share < config.periodEndShare) continue;
    const impactMinor = clustered.reduce((sum, voucher) => sum + Math.abs(voucher.amountMinor), 0);
    findings.push({
      id: `period-end-clustering:${period}`,
      rule: "period-end-clustering",
      severity: share >= 0.75 ? "critical" : "warning",
      title: `${Math.round(share * 100)}% of ${period} vouchers land in the last ${config.periodEndDays} days`,
      detail: `${clustered.length} of ${group.length} vouchers (${money(impactMinor)}) are dated in the last ${config.periodEndDays} days of the month. Check cut-off and the period lock.`,
      voucherIds: clustered.map((voucher) => voucher.id),
      impactMinor,
      evidence: [
        `Period ${period}: ${clustered.length}/${group.length} vouchers near month end`,
        `Value of clustered vouchers ${money(impactMinor)}`,
      ],
    });
  }

  // --------------------------------------------------- after-hours posting
  const afterHours = valid.filter((voucher) => {
    if (!voucher.postedAt) return false;
    const posted = new Date(voucher.postedAt);
    if (Number.isNaN(posted.getTime())) return false;
    const day = posted.getUTCDay();
    const hour = posted.getUTCHours();
    return day === 0 || day === 6 || hour < config.businessStartHour || hour >= config.businessEndHour;
  });
  if (afterHours.length > 0) {
    const impactMinor = afterHours.reduce((sum, voucher) => sum + Math.abs(voucher.amountMinor), 0);
    findings.push({
      id: "after-hours-posting",
      rule: "after-hours-posting",
      severity: "info",
      title: `${afterHours.length} vouchers posted outside business hours`,
      detail: `Posting at a weekend or outside ${config.businessStartHour}:00–${config.businessEndHour}:00 UTC is a review trigger, not proof of a problem.`,
      voucherIds: afterHours.map((voucher) => voucher.id),
      impactMinor,
      evidence: afterHours.slice(0, 10).map((voucher) => `${voucher.id} · posted ${voucher.postedAt}`),
    });
  }

  findings.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.impactMinor - a.impactMinor);

  const counts: Record<LedgerAnomalyRule, number> = {
    "duplicate-payment": 0,
    "duplicate-invoice": 0,
    "classification-inconsistency": 0,
    "unexpected-movement": 0,
    "backdated-entry": 0,
    "round-sum-journal": 0,
    "period-end-clustering": 0,
    "after-hours-posting": 0,
  };
  for (const finding of findings) counts[finding.rule] += 1;

  return {
    findings,
    counts,
    totalImpactMinor: findings.reduce((sum, finding) => sum + finding.impactMinor, 0),
    vouchersScanned: valid.length,
    methodology: [
      "Duplicate payments compare the normalised party name and the absolute amount; only payments inside the duplicate window are grouped.",
      "The impact of a duplicate group is every payment after the first; the first payment is treated as genuine.",
      "Backdating compares the posting date with the voucher date and allows the configured grace period.",
      "A round-sum journal is a documentation check; its impact is reported as zero because no loss is measured.",
      "Period-end clustering flags a month only when at least three vouchers and the configured share fall in the last days.",
      "After-hours posting is informational: it never claims misconduct on its own.",
      "Duplicate invoices match on normalised party name + invoice number; the first booking is treated as genuine.",
      "Classification inconsistency flags a party posted to more than one debit account in the period.",
      "Unexpected movements compare consecutive months for the same account; both the share and the absolute amount must cross the threshold.",
    ],
  };
}
