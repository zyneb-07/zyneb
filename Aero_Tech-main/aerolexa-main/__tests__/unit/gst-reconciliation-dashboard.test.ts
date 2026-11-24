import {
  buildReconciliationDashboard,
  type ReconciliationInvoiceInput,
} from "@/lib/server/gst-reconciliation-dashboard";

const rows: ReconciliationInvoiceInput[] = [
  {
    id: "inv_1",
    invoiceNumber: "INV-001",
    invoiceDate: "2026-04-01",
    period: "2026-04",
    supplierGstin: "27ABCDE1234F1Z5",
    recipientGstin: "27ABCDE1234F1Z5",
    taxableValue: 100000,
    cgstAmount: 9000,
    sgstAmount: 9000,
    igstAmount: 0,
    cessAmount: 0,
    matched2a2b: true,
    itcEligibility: "eligible",
    mismatchReason: null,
    irn: "IRN-REF-1",
  },
  {
    id: "inv_2",
    invoiceNumber: "INV-002",
    invoiceDate: "2026-04-02",
    period: "2026-04",
    supplierGstin: "27ABCDE1234F1Z5",
    recipientGstin: "27ABCDE1234F1Z5",
    taxableValue: 50000,
    cgstAmount: 4500,
    sgstAmount: 4500,
    igstAmount: 0,
    cessAmount: 0,
    matched2a2b: true,
    itcEligibility: "eligible",
    mismatchReason: null,
    irn: null,
  },
  {
    id: "inv_3",
    invoiceNumber: "INV-003",
    invoiceDate: "2026-04-03",
    period: "2026-04",
    supplierGstin: "29ABCDE1234F1Z5",
    recipientGstin: "29ABCDE1234F1Z5",
    taxableValue: 20000,
    cgstAmount: 0,
    sgstAmount: 0,
    igstAmount: 3600,
    cessAmount: 0,
    matched2a2b: false,
    itcEligibility: "eligible",
    mismatchReason: "Rate mismatch on 2A/2B",
    irn: null,
  },
  {
    id: "inv_4",
    invoiceNumber: "INV-004",
    invoiceDate: "2026-04-04",
    period: "2026-04",
    supplierGstin: "27ABCDE1234F1Z5",
    recipientGstin: "27ABCDE1234F1Z5",
    taxableValue: 10000,
    cgstAmount: 900,
    sgstAmount: 900,
    igstAmount: 0,
    cessAmount: 0,
    matched2a2b: false,
    itcEligibility: "blocked",
    mismatchReason: null,
    irn: null,
  },
];

describe("buildReconciliationDashboard", () => {
  it("counts match states and totals the register", () => {
    const { summary } = buildReconciliationDashboard(rows);

    expect(summary).toMatchObject({
      totalInvoices: 4,
      matchedCount: 2,
      partiallyMatchedCount: 0,
      unmatchedCount: 2,
      taxableValue: 180000,
      totalGstLiability: 32400,
      totalGstCredit: 30600,
      netLiability: 1800,
      reconciliationAccuracy: 50,
      confidenceScore: 50,
      pendingDscSignOff: 3,
    });
  });

  it("surfaces the GST demand from unmatched invoices", () => {
    const { demand } = buildReconciliationDashboard(rows);

    expect(demand.unmatchedInvoices).toBe(2);
    expect(demand.unmatchedTax).toBe(5400);
    expect(demand.mismatchReasons).toEqual(["Rate mismatch on 2A/2B"]);
  });

  it("computes credit utilisation and blocked tax", () => {
    const { creditUtilization } = buildReconciliationDashboard(rows);

    expect(creditUtilization.eligibleTax).toBe(30600);
    expect(creditUtilization.matchedTax).toBe(27000);
    expect(creditUtilization.utilizationPercent).toBe(88.2);
    expect(creditUtilization.blockedTax).toBe(1800);
  });

  it("returns a zeroed dashboard for an empty register", () => {
    const result = buildReconciliationDashboard([]);

    expect(result.invoices).toEqual([]);
    expect(result.summary.totalInvoices).toBe(0);
    expect(result.summary.confidenceScore).toBe(0);
    expect(result.demand.unmatchedTax).toBe(0);
    expect(result.creditUtilization.utilizationPercent).toBe(0);
  });
});
