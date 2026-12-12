/**
 * Firm profitability — oracle tests.
 *
 * One worked period. Amounts are paise; every expected figure is computed by
 * hand in the comment beside it.
 */

import {
  ProfitabilityError,
  summariseFirmProfitability,
  type ProfitabilityEntry,
  type ProfitabilityInvoice,
} from "@/lib/engine/firm-profitability";
import { INR } from "@/lib/engine/india-tax";

const entry = (
  engagementId: string,
  engagementName: string,
  userId: string,
  userName: string,
  minutes: number,
  billable: boolean,
  standardRate: number,
  costRate: number,
): ProfitabilityEntry => ({
  engagementId,
  engagementName,
  userId,
  userName,
  workDate: "2025-04-10",
  minutes,
  billable,
  standardRatePerHourMinor: standardRate,
  costRatePerHourMinor: costRate,
  invoiceId: billable ? "I1" : null,
});

const invoice = (
  id: string,
  engagementId: string,
  issuedOn: string,
  subtotal: number,
  status: string,
): ProfitabilityInvoice => ({ id, engagementId, issuedOn, subtotalMinor: subtotal, status });

const PERIOD = { from: "2025-04-01", to: "2025-04-30" };

describe("summariseFirmProfitability — one worked month", () => {
  const report = summariseFirmProfitability({
    ...PERIOD,
    entries: [
      // C1: 10 h at ₹2,000 standard, ₹800 cost → value 20,000, cost 8,000.
      entry("C1", "Alpha", "U1", "Asha", 600, true, INR(2000), INR(800)),
      // C1: 5 h non-billable at ₹1,000 cost → cost 5,000, no standard value.
      entry("C1", "Alpha", "U2", "Bharat", 300, false, INR(2000), INR(1000)),
      // C2: 2 h at ₹3,000 standard, ₹800 cost → value 6,000, cost 1,600.
      entry("C2", "Beta", "U1", "Asha", 120, true, INR(3000), INR(800)),
    ],
    invoices: [
      invoice("I1", "C1", "2025-04-10", INR(18000), "paid"),
      invoice("I2", "C1", "2025-04-20", INR(4000), "issued"),
      invoice("I3", "C2", "2025-04-15", INR(5000), "issued"),
      // Void: never revenue.
      invoice("I4", "C2", "2025-04-15", INR(9000), "void"),
      // Outside the period.
      invoice("I5", "C1", "2025-05-01", INR(9999), "issued"),
    ],
  });

  it("totals revenue, cost and margin", () => {
    // Revenue = 18,000 + 4,000 + 5,000 = 27,000.
    expect(report.totals.revenueMinor).toBe(INR(27000));
    // Collected = the paid invoice only.
    expect(report.totals.collectedMinor).toBe(INR(18000));
    // Standard value = 20,000 + 6,000 = 26,000.
    expect(report.totals.standardValueMinor).toBe(INR(26000));
    // Cost = 8,000 + 5,000 + 1,600 = 14,600.
    expect(report.totals.costMinor).toBe(INR(14600));
    // Margin = 27,000 − 14,600 = 12,400.
    expect(report.totals.marginMinor).toBe(INR(12400));
    // 12,400 / 27,000 = 45.9%.
    expect(report.totals.marginPct).toBe(45.9);
    // 27,000 / 26,000 = 103.8%.
    expect(report.totals.realisationPct).toBe(103.8);
  });

  it("reports utilisation from recorded time only", () => {
    // Billable 600 + 120 = 720 min; all time 600 + 300 + 120 = 1,020 min.
    expect(report.totals.billableMinutes).toBe(720);
    expect(report.totals.totalMinutes).toBe(1020);
    // 720 / 1,020 = 70.6%.
    expect(report.totals.utilisationPct).toBe(70.6);
  });

  it("splits the month by client", () => {
    const alpha = report.clients.find((row) => row.engagementId === "C1")!;
    expect(alpha.revenueMinor).toBe(INR(22000));
    expect(alpha.collectedMinor).toBe(INR(18000));
    expect(alpha.standardValueMinor).toBe(INR(20000));
    expect(alpha.costMinor).toBe(INR(13000));
    expect(alpha.marginMinor).toBe(INR(9000));
    // 9,000 / 22,000 = 40.9%.
    expect(alpha.marginPct).toBe(40.9);
    // 22,000 / 20,000 = 110%.
    expect(alpha.realisationPct).toBe(110);
    // 22,000 over 10 billable hours = ₹2,200/h.
    expect(alpha.effectiveRatePerHourMinor).toBe(INR(2200));

    const beta = report.clients.find((row) => row.engagementId === "C2")!;
    expect(beta.revenueMinor).toBe(INR(5000));
    expect(beta.marginMinor).toBe(INR(3400));
    // 5,000 / 6,000 = 83.3%.
    expect(beta.realisationPct).toBe(83.3);
    // 5,000 over 2 billable hours = ₹2,500/h.
    expect(beta.effectiveRatePerHourMinor).toBe(INR(2500));
  });

  it("splits the month by member", () => {
    const asha = report.members.find((row) => row.userId === "U1")!;
    expect(asha.minutes).toBe(720);
    expect(asha.billableMinutes).toBe(720);
    expect(asha.costMinor).toBe(INR(9600));
    expect(asha.utilisationPct).toBe(100);

    const bharat = report.members.find((row) => row.userId === "U2")!;
    expect(bharat.minutes).toBe(300);
    expect(bharat.billableMinutes).toBe(0);
    expect(bharat.costMinor).toBe(INR(5000));
    expect(bharat.utilisationPct).toBe(0);
  });

  it("states its method instead of hiding assumptions", () => {
    expect(report.methodology.some((line) => line.includes("GST"))).toBe(true);
    expect(report.methodology.some((line) => line.includes("unpriced"))).toBe(true);
  });
});

describe("summariseFirmProfitability — missing cost data", () => {
  it("reports unpriced minutes instead of assuming zero cost", () => {
    const report = summariseFirmProfitability({
      ...PERIOD,
      entries: [
        {
          ...entry("C1", "Alpha", "U3", "Chetan", 60, true, INR(2000), 0),
        },
      ],
      invoices: [invoice("I1", "C1", "2025-04-10", INR(2000), "issued")],
    });
    expect(report.totals.costMinor).toBe(0);
    expect(report.totals.unpricedMinutes).toBe(60);
    const row = report.clients[0]!;
    expect(row.marginMinor).toBe(INR(2000));
    expect(row.unpricedMinutes).toBe(60);
  });

  it("returns null percentages when there is no revenue or time", () => {
    const report = summariseFirmProfitability({ ...PERIOD, entries: [], invoices: [] });
    expect(report.totals.marginPct).toBeNull();
    expect(report.totals.realisationPct).toBeNull();
    expect(report.totals.utilisationPct).toBeNull();
    expect(report.clients).toHaveLength(0);
  });
});

describe("summariseFirmProfitability — contract", () => {
  it("rejects a reversed period", () => {
    expect(() =>
      summariseFirmProfitability({
        from: "2025-04-30",
        to: "2025-04-01",
        entries: [],
        invoices: [],
      }),
    ).toThrow(ProfitabilityError);
  });

  it("rejects a malformed date", () => {
    expect(() =>
      summariseFirmProfitability({ from: "01-04-2025", to: "2025-04-30", entries: [], invoices: [] }),
    ).toThrow(/yyyy-mm-dd/);
  });
});
