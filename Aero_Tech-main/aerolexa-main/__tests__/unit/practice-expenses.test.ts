/**
 * Firm expense summary — oracle tests. Amounts are paise.
 */

import { summarisePracticeExpenses, type PracticeExpenseRow } from "@/lib/server/practice-expenses";
import { INR } from "@/lib/engine/india-tax";

const row = (
  category: PracticeExpenseRow["category"],
  expenseDate: string,
  amountMinor: number,
): PracticeExpenseRow => ({
  id: `${category}-${expenseDate}-${amountMinor}`,
  category,
  description: `${category} expense`,
  amountMinor,
  expenseDate,
  paidTo: null,
  reference: null,
  createdAt: `${expenseDate}T00:00:00.000Z`,
});

describe("summarisePracticeExpenses", () => {
  it("totals the period and splits it by category and month", () => {
    const summary = summarisePracticeExpenses(
      [
        row("rent", "2025-04-01", INR(50000)),
        row("rent", "2025-05-01", INR(50000)),
        row("software", "2025-05-10", INR(10000)),
        row("salaries", "2025-05-15", INR(110000)),
        // Outside the period.
        row("travel", "2025-06-01", INR(9000)),
      ],
      { from: "2025-04-01", to: "2025-05-31" },
    );

    // 50,000 + 50,000 + 10,000 + 1,10,000 = 2,20,000.
    expect(summary.totalMinor).toBe(INR(220000));
    expect(summary.count).toBe(4);
    expect(summary.byCategory[0]).toEqual({
      category: "salaries",
      amountMinor: INR(110000),
      sharePct: 50,
    });
    expect(summary.byMonth).toEqual([
      { period: "2025-04", amountMinor: INR(50000) },
      { period: "2025-05", amountMinor: INR(170000) },
    ]);
  });

  it("returns a zero summary for an empty period", () => {
    const summary = summarisePracticeExpenses([], { from: "2025-04-01", to: "2025-04-30" });
    expect(summary.totalMinor).toBe(0);
    expect(summary.byCategory).toHaveLength(0);
    expect(summary.byMonth).toHaveLength(0);
    expect(summary.count).toBe(0);
  });
});
