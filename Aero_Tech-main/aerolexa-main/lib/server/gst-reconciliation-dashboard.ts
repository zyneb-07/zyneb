/**
 * GST reconciliation dashboard model.
 *
 * Turns GST register rows into the numbers the dashboard shows: matched /
 * partially matched / unmatched invoices, the GST demand implied by unmatched
 * claims, ITC credit utilisation, and a confidence score. All money values stay
 * in minor units (paise) so the UI formats them; no rounding happens here.
 *
 * The confidence score is deliberately explained rather than magic:
 *   60% — share of invoices matched to 2A/2B (partial counts half)
 *   20% — share of invoices carrying an IRN (e-invoice reference)
 *   20% — share of invoices with no recorded mismatch reason
 */

export interface ReconciliationInvoiceInput {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  period: string;
  supplierGstin?: string | null;
  recipientGstin?: string | null;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount: number;
  matched2a2b: boolean;
  itcEligibility: string;
  mismatchReason?: string | null;
  irn?: string | null;
}

export type InvoiceMatchState = "matched" | "partially-matched" | "unmatched";

export interface ReconciliationInvoice extends ReconciliationInvoiceInput {
  gstin: string;
  totalTax: number;
  totalAmount: number;
  state: InvoiceMatchState;
}

export interface ReconciliationSummary {
  totalInvoices: number;
  matchedCount: number;
  partiallyMatchedCount: number;
  unmatchedCount: number;
  taxableValue: number;
  totalGstLiability: number;
  totalGstCredit: number;
  netLiability: number;
  reconciliationAccuracy: number;
  confidenceScore: number;
  pendingDscSignOff: number;
}

export interface GstDemandSummary {
  unmatchedInvoices: number;
  unmatchedTax: number;
  mismatchReasons: string[];
}

export interface CreditUtilizationSummary {
  eligibleTax: number;
  matchedTax: number;
  utilizationPercent: number;
  blockedTax: number;
}

export interface ReconciliationDashboard {
  invoices: ReconciliationInvoice[];
  summary: ReconciliationSummary;
  demand: GstDemandSummary;
  creditUtilization: CreditUtilizationSummary;
}

function totalTaxFor(row: ReconciliationInvoiceInput): number {
  return row.cgstAmount + row.sgstAmount + row.igstAmount + row.cessAmount;
}

function stateFor(row: ReconciliationInvoiceInput): InvoiceMatchState {
  if (row.matched2a2b) return row.mismatchReason ? "partially-matched" : "matched";
  return "unmatched";
}

function percent(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 1000) / 10;
}

export function buildReconciliationDashboard(
  rows: readonly ReconciliationInvoiceInput[],
): ReconciliationDashboard {
  const invoices: ReconciliationInvoice[] = rows.map((row) => {
    const totalTax = totalTaxFor(row);
    return {
      ...row,
      gstin: row.supplierGstin ?? row.recipientGstin ?? "",
      totalTax,
      totalAmount: row.taxableValue + totalTax,
      state: stateFor(row),
    };
  });

  const total = invoices.length;
  const matched = invoices.filter((invoice) => invoice.state === "matched");
  const partial = invoices.filter((invoice) => invoice.state === "partially-matched");
  const unmatched = invoices.filter((invoice) => invoice.state === "unmatched");

  const totalGstLiability = invoices.reduce((sum, invoice) => sum + invoice.totalTax, 0);
  const eligible = invoices.filter((invoice) => invoice.itcEligibility === "eligible");
  const totalGstCredit = eligible.reduce((sum, invoice) => sum + invoice.totalTax, 0);

  const withIrn = invoices.filter((invoice) => Boolean(invoice.irn)).length;
  const clean = invoices.filter((invoice) => !invoice.mismatchReason).length;

  const matchRate = total > 0 ? (matched.length + partial.length * 0.5) / total : 0;
  const irnRate = total > 0 ? withIrn / total : 0;
  const cleanRate = total > 0 ? clean / total : 0;
  const confidenceScore = Math.round(matchRate * 60 + irnRate * 20 + cleanRate * 20);

  const demandInvoices = invoices.filter(
    (invoice) => invoice.state !== "matched" && invoice.totalTax > 0,
  );
  const mismatchReasons = [
    ...new Set(
      invoices
        .map((invoice) => invoice.mismatchReason)
        .filter((reason): reason is string => typeof reason === "string" && reason.length > 0),
    ),
  ];

  const matchedCredit = eligible
    .filter((invoice) => invoice.matched2a2b)
    .reduce((sum, invoice) => sum + invoice.totalTax, 0);
  const blockedTax = invoices
    .filter((invoice) => invoice.itcEligibility === "blocked" || invoice.itcEligibility === "ineligible")
    .reduce((sum, invoice) => sum + invoice.totalTax, 0);

  return {
    invoices,
    summary: {
      totalInvoices: total,
      matchedCount: matched.length,
      partiallyMatchedCount: partial.length,
      unmatchedCount: unmatched.length,
      taxableValue: invoices.reduce((sum, invoice) => sum + invoice.taxableValue, 0),
      totalGstLiability,
      totalGstCredit,
      netLiability: totalGstLiability - totalGstCredit,
      reconciliationAccuracy: percent(matched.length + partial.length * 0.5, total),
      confidenceScore,
      pendingDscSignOff: total - withIrn,
    },
    demand: {
      unmatchedInvoices: demandInvoices.length,
      unmatchedTax: demandInvoices.reduce((sum, invoice) => sum + invoice.totalTax, 0),
      mismatchReasons,
    },
    creditUtilization: {
      eligibleTax: totalGstCredit,
      matchedTax: matchedCredit,
      utilizationPercent: percent(matchedCredit, totalGstCredit),
      blockedTax,
    },
  };
}
