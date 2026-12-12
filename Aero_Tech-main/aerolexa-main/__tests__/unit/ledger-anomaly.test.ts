/**
 * Ledger anomaly engine — oracle tests.
 *
 * Amounts are paise. Each expected figure is hand-computed in the comment next
 * to the assertion.
 */

import { detectLedgerAnomalies, LedgerAnomalyError, type LedgerVoucher } from "@/lib/engine/ledger-anomaly";
import { INR } from "@/lib/engine/india-tax";

const payment = (id: string, date: string, amount: number, party: string, postedAt?: string): LedgerVoucher => ({
  id,
  date,
  voucherType: "payment",
  party,
  amountMinor: amount,
  ...(postedAt ? { postedAt } : {}),
});

describe("detectLedgerAnomalies — duplicate payments", () => {
  it("flags two equal payments to the same party inside the window", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        payment("P1", "2025-04-01", INR(5000), "Acme Traders"),
        payment("P2", "2025-04-03", INR(5000), "Acme Traders"),
        // 17 days later — outside the 7-day window, so it is a single payment.
        payment("P3", "2025-04-20", INR(5000), "Acme Traders"),
      ],
    });

    expect(report.counts["duplicate-payment"]).toBe(1);
    const finding = report.findings.find((row) => row.rule === "duplicate-payment")!;
    expect(finding.voucherIds).toEqual(["P1", "P2"]);
    // Only the second payment is at risk: ₹5,000.
    expect(finding.impactMinor).toBe(INR(5000));
    expect(finding.severity).toBe("warning");
    expect(report.totalImpactMinor).toBe(INR(5000));
  });

  it("raises a large duplicate to critical and sums every repeat", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        payment("P1", "2025-04-01", INR(600000), "Big Vendor"),
        payment("P2", "2025-04-02", INR(600000), "Big Vendor"),
        payment("P3", "2025-04-04", INR(600000), "Big Vendor"),
      ],
    });
    const finding = report.findings.find((row) => row.rule === "duplicate-payment")!;
    expect(finding.severity).toBe("critical");
    // Two repeats beyond the first: 6,00,000 × 2.
    expect(finding.impactMinor).toBe(INR(1200000));
  });

  it("ignores payments below the duplicate floor", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        payment("P1", "2025-04-01", INR(500), "Small Vendor"),
        payment("P2", "2025-04-02", INR(500), "Small Vendor"),
      ],
    });
    expect(report.counts["duplicate-payment"]).toBe(0);
  });

  it("does not group different amounts or different parties", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        payment("P1", "2025-04-01", INR(5000), "Acme"),
        payment("P2", "2025-04-02", INR(5001), "Acme"),
        payment("P3", "2025-04-02", INR(5000), "Beta"),
      ],
    });
    expect(report.counts["duplicate-payment"]).toBe(0);
  });
});

describe("detectLedgerAnomalies — posting discipline", () => {
  it("flags a voucher posted after the grace period", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        {
          id: "J1",
          date: "2025-04-01",
          postedAt: "2025-04-20T10:00:00Z",
          voucherType: "journal",
          amountMinor: INR(1000),
        },
      ],
    });
    const finding = report.findings.find((row) => row.rule === "backdated-entry")!;
    expect(finding).toBeDefined();
    // 19 days late; the voucher amount is the exposure.
    expect(finding.impactMinor).toBe(INR(1000));
    expect(finding.evidence.some((line) => line.includes("2025-04-20"))).toBe(true);
  });

  it("accepts a posting inside the grace period", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        {
          id: "J1",
          date: "2025-04-01",
          postedAt: "2025-04-05T10:00:00Z",
          voucherType: "journal",
          amountMinor: INR(1000),
        },
      ],
    });
    expect(report.counts["backdated-entry"]).toBe(0);
  });

  it("flags a large exact round-sum journal but reports no measured loss", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        {
          id: "J9",
          date: "2025-04-10",
          voucherType: "journal",
          amountMinor: INR(500000),
          narration: "Year-end provisioning",
        },
      ],
    });
    const finding = report.findings.find((row) => row.rule === "round-sum-journal")!;
    expect(finding.impactMinor).toBe(0);
    expect(finding.evidence.some((line) => line.includes("exact multiple"))).toBe(true);
  });

  it("does not flag a non-round large journal", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        {
          id: "J9",
          date: "2025-04-10",
          voucherType: "journal",
          amountMinor: INR(500000) + 1,
        },
      ],
    });
    expect(report.counts["round-sum-journal"]).toBe(0);
  });

  it("reports weekend or out-of-hours posting as informational", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        // 2025-04-05 is a Saturday.
        {
          id: "S1",
          date: "2025-04-05",
          postedAt: "2025-04-05T11:00:00Z",
          voucherType: "sales",
          amountMinor: INR(1000),
        },
        // 22:30 UTC on a weekday.
        {
          id: "S2",
          date: "2025-04-08",
          postedAt: "2025-04-08T22:30:00Z",
          voucherType: "sales",
          amountMinor: INR(2000),
        },
        {
          id: "S3",
          date: "2025-04-09",
          postedAt: "2025-04-09T10:00:00Z",
          voucherType: "sales",
          amountMinor: INR(3000),
        },
      ],
    });
    const finding = report.findings.find((row) => row.rule === "after-hours-posting")!;
    expect(finding.severity).toBe("info");
    expect(finding.voucherIds).toEqual(["S1", "S2"]);
    expect(finding.impactMinor).toBe(INR(3000));
  });
});

describe("detectLedgerAnomalies — period-end clustering", () => {
  const sale = (id: string, date: string): LedgerVoucher => ({
    id,
    date,
    voucherType: "sales",
    amountMinor: INR(100),
  });

  it("flags a month where most vouchers land in the last three days", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        sale("A", "2025-04-05"),
        sale("B", "2025-04-06"),
        sale("C", "2025-04-28"),
        sale("D", "2025-04-29"),
        sale("E", "2025-04-30"),
        sale("F", "2025-04-30"),
      ],
    });
    const finding = report.findings.find((row) => row.rule === "period-end-clustering")!;
    expect(finding).toBeDefined();
    // 4 of 6 vouchers (66.7%) are in the last three days.
    expect(finding.voucherIds).toEqual(["C", "D", "E", "F"]);
    expect(finding.impactMinor).toBe(INR(400));
    expect(finding.severity).toBe("warning");
  });

  it("does not judge a month with too few vouchers", () => {
    const report = detectLedgerAnomalies({
      vouchers: [sale("A", "2025-04-29"), sale("B", "2025-04-30")],
    });
    expect(report.counts["period-end-clustering"]).toBe(0);
  });

  it("does not flag evenly spread postings", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        sale("A", "2025-04-02"),
        sale("B", "2025-04-07"),
        sale("C", "2025-04-12"),
        sale("D", "2025-04-17"),
        sale("E", "2025-04-22"),
        sale("F", "2025-04-27"),
      ],
    });
    expect(report.counts["period-end-clustering"]).toBe(0);
  });
});

describe("detectLedgerAnomalies — contract", () => {
  it("returns a clean report for a clean ledger", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        { id: "S1", date: "2025-04-02", voucherType: "sales", amountMinor: INR(1000) },
        { id: "S2", date: "2025-04-03", voucherType: "payment", party: "Vendor", amountMinor: INR(2000) },
      ],
    });
    expect(report.findings).toHaveLength(0);
    expect(report.totalImpactMinor).toBe(0);
    expect(report.vouchersScanned).toBe(2);
    expect(report.methodology.length).toBeGreaterThanOrEqual(3);
  });

  it("skips vouchers with an invalid date", () => {
    const report = detectLedgerAnomalies({
      vouchers: [{ id: "X", date: "02-04-2025", voucherType: "sales", amountMinor: INR(1000) }],
    });
    expect(report.vouchersScanned).toBe(0);
  });

  it("rejects impossible thresholds", () => {
    expect(() => detectLedgerAnomalies({ vouchers: [], thresholds: { periodEndShare: 0 } })).toThrow(
      LedgerAnomalyError,
    );
    expect(() =>
      detectLedgerAnomalies({ vouchers: [], thresholds: { businessStartHour: 20, businessEndHour: 9 } }),
    ).toThrow(/businessEndHour/);
  });
});

describe("detectLedgerAnomalies — invoices and classification", () => {
  it("flags the same party + invoice number booked twice", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        {
          id: "S1",
          date: "2025-04-01",
          voucherType: "sales",
          party: "Acme",
          invoiceNumber: "INV-9",
          amountMinor: INR(5000),
        },
        {
          id: "S2",
          date: "2025-04-02",
          voucherType: "sales",
          party: "Acme",
          invoiceNumber: "INV-9",
          amountMinor: INR(5000),
        },
      ],
    });
    const finding = report.findings.find((row) => row.rule === "duplicate-invoice")!;
    expect(finding).toBeDefined();
    expect(finding.voucherIds).toEqual(["S1", "S2"]);
    // The second booking is at risk.
    expect(finding.impactMinor).toBe(INR(5000));
  });

  it("flags a party booked to different ledger accounts", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        payment("P1", "2025-04-01", INR(1000), "Acme", undefined),
        payment("P2", "2025-04-02", INR(2000), "Acme", undefined),
        payment("P3", "2025-04-03", INR(3000), "Acme", undefined),
      ].map((voucher, index) => ({
        ...voucher,
        debitAccount: index === 2 ? "Legal fees" : "Rent",
      })),
    });
    const finding = report.findings.find((row) => row.rule === "classification-inconsistency")!;
    expect(finding).toBeDefined();
    // 6,000 total, the largest account holds 3,000 → 3,000 outside it.
    expect(finding.impactMinor).toBe(INR(3000));
    expect(finding.evidence).toEqual(expect.arrayContaining(["Rent: ₹3,000", "Legal fees: ₹3,000"]));
  });

  it("flags a large month-on-month account movement", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        { id: "R1", date: "2025-04-10", voucherType: "payment", debitAccount: "Rent", amountMinor: INR(1000) },
        { id: "R2", date: "2025-05-10", voucherType: "payment", debitAccount: "Rent", amountMinor: INR(4000) },
      ],
      thresholds: { movementMinAmountMinor: INR(1000), movementChangeShare: 0.5 },
    });
    const finding = report.findings.find((row) => row.rule === "unexpected-movement")!;
    expect(finding).toBeDefined();
    expect(finding.impactMinor).toBe(INR(3000));
    // A 300% move is critical.
    expect(finding.severity).toBe("critical");
  });

  it("does not flag a movement below the absolute floor", () => {
    const report = detectLedgerAnomalies({
      vouchers: [
        { id: "R1", date: "2025-04-10", voucherType: "payment", debitAccount: "Rent", amountMinor: INR(100) },
        { id: "R2", date: "2025-05-10", voucherType: "payment", debitAccount: "Rent", amountMinor: INR(400) },
      ],
      thresholds: { movementMinAmountMinor: INR(1000), movementChangeShare: 0.5 },
    });
    expect(report.counts["unexpected-movement"]).toBe(0);
  });
});
