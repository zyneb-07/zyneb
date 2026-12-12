/**
 * Firm profitability — what the practice earned, what the work cost, and what
 * the difference is, per client and per member.
 *
 * The rules that keep this honest:
 *   - Revenue is the invoice SUBTOTAL (GST is collected for the government, not
 *     income for the firm). A void invoice is not revenue.
 *   - Cost needs a cost rate per hour. When a member has no rate, their minutes
 *     are reported as UNPRICED instead of being guessed at zero cost. The firm
 *     therefore sees coverage, not a flattering margin.
 *   - Realisation is revenue ÷ the standard value of billable time. A client
 *     billed below the standard rate shows a realisation below 100%.
 *   - Utilisation is billable minutes ÷ all recorded minutes. Both numbers are
 *     recorded time, never a timesheet estimate.
 *
 * Money is in MINOR UNITS (paise).
 */

export class ProfitabilityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProfitabilityError";
  }
}

export interface ProfitabilityEntry {
  engagementId: string;
  engagementName: string;
  userId: string;
  userName: string;
  /** yyyy-mm-dd */
  workDate: string;
  minutes: number;
  billable: boolean;
  /** The rate the work was valued at when it was recorded. */
  standardRatePerHourMinor: number;
  /** The member's cost to the firm, per hour. Zero means "not priced". */
  costRatePerHourMinor: number;
  invoiceId: string | null;
}

export interface ProfitabilityInvoice {
  id: string;
  engagementId: string;
  /** yyyy-mm-dd */
  issuedOn: string;
  /** Revenue excluding GST, in paise. */
  subtotalMinor: number;
  /** issued | paid | void */
  status: string;
}

export interface MemberProfitability {
  userId: string;
  userName: string;
  minutes: number;
  billableMinutes: number;
  standardValueMinor: number;
  costMinor: number;
  /** Minutes with a known cost rate. The rest are unpriced. */
  pricedMinutes: number;
  unpricedMinutes: number;
  utilisationPct: number | null;
}

export interface ClientProfitability {
  engagementId: string;
  engagementName: string;
  revenueMinor: number;
  collectedMinor: number;
  standardValueMinor: number;
  costMinor: number;
  marginMinor: number;
  marginPct: number | null;
  realisationPct: number | null;
  effectiveRatePerHourMinor: number | null;
  billableMinutes: number;
  totalMinutes: number;
  unpricedMinutes: number;
}

export interface FirmProfitability {
  from: string;
  to: string;
  totals: {
    revenueMinor: number;
    collectedMinor: number;
    standardValueMinor: number;
    costMinor: number;
    marginMinor: number;
    marginPct: number | null;
    realisationPct: number | null;
    billableMinutes: number;
    totalMinutes: number;
    unpricedMinutes: number;
    utilisationPct: number | null;
  };
  clients: ClientProfitability[];
  members: MemberProfitability[];
  methodology: string[];
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function pct(part: number, whole: number): number | null {
  if (whole <= 0) return null;
  return round1((part / whole) * 100);
}

function emptyClient(engagementId: string, engagementName: string): ClientProfitability {
  return {
    engagementId,
    engagementName,
    revenueMinor: 0,
    collectedMinor: 0,
    standardValueMinor: 0,
    costMinor: 0,
    marginMinor: 0,
    marginPct: null,
    realisationPct: null,
    effectiveRatePerHourMinor: null,
    billableMinutes: 0,
    totalMinutes: 0,
    unpricedMinutes: 0,
  };
}

function assertDate(value: string, field: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`))) {
    throw new ProfitabilityError(`${field} must be a yyyy-mm-dd date.`);
  }
}

/**
 * Summarise practice profitability for one period. Pure: the caller supplies
 * the rows and the cost rates, nothing is read from a clock or a database.
 */
export function summariseFirmProfitability(input: {
  from: string;
  to: string;
  entries: ProfitabilityEntry[];
  invoices: ProfitabilityInvoice[];
}): FirmProfitability {
  const { from, to } = input;
  assertDate(from, "from");
  assertDate(to, "to");
  if (from > to) throw new ProfitabilityError("from must not be later than to.");

  const entries = input.entries.filter((entry) => entry.workDate >= from && entry.workDate <= to);
  const invoices = input.invoices.filter(
    (invoice) => invoice.issuedOn >= from && invoice.issuedOn <= to && invoice.status !== "void",
  );

  const clients = new Map<string, ClientProfitability>();
  const members = new Map<string, MemberProfitability>();

  const clientFor = (engagementId: string, engagementName: string): ClientProfitability => {
    let row = clients.get(engagementId);
    if (!row) {
      row = emptyClient(engagementId, engagementName || engagementId);
      clients.set(engagementId, row);
    } else if (!row.engagementName && engagementName) {
      row.engagementName = engagementName;
    }
    return row;
  };

  for (const entry of entries) {
    const minutes = Math.max(0, Math.trunc(entry.minutes));
    const billableMinutes = entry.billable ? minutes : 0;
    const standardValue = entry.billable ? Math.round((minutes * Math.max(0, entry.standardRatePerHourMinor)) / 60) : 0;
    const priced = entry.costRatePerHourMinor > 0;
    const cost = priced ? Math.round((minutes * entry.costRatePerHourMinor) / 60) : 0;

    const client = clientFor(entry.engagementId, entry.engagementName);
    client.totalMinutes += minutes;
    client.billableMinutes += billableMinutes;
    client.standardValueMinor += standardValue;
    client.costMinor += cost;
    if (!priced && minutes > 0) client.unpricedMinutes += minutes;

    const memberKey = entry.userId || "(unassigned)";
    let member = members.get(memberKey);
    if (!member) {
      member = {
        userId: memberKey,
        userName: entry.userName || "Unassigned",
        minutes: 0,
        billableMinutes: 0,
        standardValueMinor: 0,
        costMinor: 0,
        pricedMinutes: 0,
        unpricedMinutes: 0,
        utilisationPct: null,
      };
      members.set(memberKey, member);
    }
    member.minutes += minutes;
    member.billableMinutes += billableMinutes;
    member.standardValueMinor += standardValue;
    member.costMinor += cost;
    if (priced) member.pricedMinutes += minutes;
    else if (minutes > 0) member.unpricedMinutes += minutes;
  }

  for (const invoice of invoices) {
    const client = clientFor(invoice.engagementId, "");
    client.revenueMinor += Math.max(0, invoice.subtotalMinor);
    if (invoice.status === "paid") client.collectedMinor += Math.max(0, invoice.subtotalMinor);
  }

  for (const client of clients.values()) {
    client.marginMinor = client.revenueMinor - client.costMinor;
    client.marginPct = pct(client.marginMinor, client.revenueMinor);
    client.realisationPct = pct(client.revenueMinor, client.standardValueMinor);
    client.effectiveRatePerHourMinor =
      client.billableMinutes > 0 ? Math.round(client.revenueMinor / (client.billableMinutes / 60)) : null;
  }

  for (const member of members.values()) {
    member.utilisationPct = pct(member.billableMinutes, member.minutes);
  }

  const clientRows = [...clients.values()].sort(
    (a, b) => b.revenueMinor - a.revenueMinor || a.engagementName.localeCompare(b.engagementName),
  );
  const memberRows = [...members.values()].sort(
    (a, b) => b.costMinor - a.costMinor || a.userName.localeCompare(b.userName),
  );

  const revenueMinor = clientRows.reduce((sum, row) => sum + row.revenueMinor, 0);
  const collectedMinor = clientRows.reduce((sum, row) => sum + row.collectedMinor, 0);
  const standardValueMinor = clientRows.reduce((sum, row) => sum + row.standardValueMinor, 0);
  const costMinor = clientRows.reduce((sum, row) => sum + row.costMinor, 0);
  const billableMinutes = clientRows.reduce((sum, row) => sum + row.billableMinutes, 0);
  const totalMinutes = clientRows.reduce((sum, row) => sum + row.totalMinutes, 0);
  const unpricedMinutes = clientRows.reduce((sum, row) => sum + row.unpricedMinutes, 0);
  const marginMinor = revenueMinor - costMinor;

  return {
    from,
    to,
    totals: {
      revenueMinor,
      collectedMinor,
      standardValueMinor,
      costMinor,
      marginMinor,
      marginPct: pct(marginMinor, revenueMinor),
      realisationPct: pct(revenueMinor, standardValueMinor),
      billableMinutes,
      totalMinutes,
      unpricedMinutes,
      utilisationPct: pct(billableMinutes, totalMinutes),
    },
    clients: clientRows,
    members: memberRows,
    methodology: [
      "Revenue is the invoice subtotal; GST is excluded because it is not the firm's income.",
      "A void invoice is excluded from revenue and collection.",
      "Cost is recorded minutes multiplied by the member's cost rate; minutes without a rate are reported as unpriced, not as free.",
      "Realisation is revenue divided by the standard value of billable time.",
      "Utilisation is billable minutes divided by all recorded minutes.",
      "Collection follows the invoice date because a payment carries its own date in the invoice row; only paid invoices count as collected.",
    ],
  };
}
