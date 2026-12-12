/**
 * Financial statement verification — oracle tests. Amounts are paise.
 */

import { StatementVerificationError, verifyFinancialStatements } from "@/lib/engine/statement-verification";
import { INR } from "@/lib/engine/india-tax";

const balancedTb = [
  {
    accountCode: "1000",
    accountName: "Cash and bank",
    accountType: "asset" as const,
    debitMinor: INR(100000),
    creditMinor: 0,
    mapped: true,
  },
  {
    accountCode: "3000",
    accountName: "Share capital",
    accountType: "equity" as const,
    debitMinor: 0,
    creditMinor: INR(100000),
    mapped: true,
  },
];

const validInput = () =>
  ({
    trialBalance: balancedTb,
    balanceSheet: {
      assetsMinor: INR(100000),
      liabilitiesMinor: 0,
      equityMinor: INR(100000),
      cashAndBankMinor: INR(100000),
      retainedEarningsMinor: 0,
      priorRetainedEarningsMinor: 0,
      dividendsMinor: 0,
    },
    profitAndLoss: { revenueMinor: 0, expensesMinor: 0, netProfitMinor: 0 },
    cashFlow: {
      operatingMinor: 0,
      investingMinor: 0,
      financingMinor: 0,
      openingCashMinor: INR(100000),
      closingCashMinor: INR(100000),
    },
  }) as Parameters<typeof verifyFinancialStatements>[0];

describe("verifyFinancialStatements — a clean set", () => {
  it("passes every supplied check", () => {
    const result = verifyFinancialStatements(validInput());
    expect(result.verified).toBe(true);
    expect(result.failed).toBe(0);
    expect(result.passed).toBe(8);
    expect(result.skipped).toBe(0);
    for (const check of result.checks) expect(check.status).toBe("pass");
    expect(result.totalDifferenceMinor).toBe(0);
  });

  it("skips absent sections instead of guessing", () => {
    const result = verifyFinancialStatements({ trialBalance: balancedTb });
    expect(result.checks.filter((row) => row.status === "skip").length).toBe(5);
    expect(result.verified).toBe(true);
    expect(result.skipped).toBe(5);
  });
});

describe("verifyFinancialStatements — failures", () => {
  it("reports the exact trial-balance difference", () => {
    const result = verifyFinancialStatements({
      trialBalance: [
        { ...balancedTb[0]!, debitMinor: INR(100) },
        { ...balancedTb[1]!, creditMinor: INR(90) },
      ],
    });
    const check = result.checks.find((row) => row.id === "tb-balanced")!;
    expect(check.status).toBe("fail");
    expect(check.differenceMinor).toBe(INR(10));
  });

  it("fails an unmapped account and an abnormal balance", () => {
    const result = verifyFinancialStatements({
      trialBalance: [
        {
          accountCode: "1000",
          accountType: "asset",
          debitMinor: 0,
          creditMinor: INR(50),
          mapped: false,
        },
        {
          accountCode: "3000",
          accountType: "equity",
          debitMinor: INR(50),
          creditMinor: 0,
          mapped: true,
        },
      ],
    });
    expect(result.checks.find((row) => row.id === "tb-mapped")!.status).toBe("fail");
    const abnormal = result.checks.find((row) => row.id === "tb-abnormal-balance")!;
    expect(abnormal.status).toBe("fail");
    expect(abnormal.evidence).toEqual(expect.arrayContaining(["1000", "3000"]));
  });

  it("catches each statement identity separately", () => {
    const input = validInput();
    input.balanceSheet = { ...input.balanceSheet!, assetsMinor: INR(100005) };
    input.profitAndLoss = { revenueMinor: INR(1000), expensesMinor: INR(900), netProfitMinor: INR(93) };
    input.balanceSheet = {
      ...input.balanceSheet!,
      retainedEarningsMinor: INR(10),
      priorRetainedEarningsMinor: INR(1),
    };
    input.cashFlow = {
      operatingMinor: INR(1000),
      investingMinor: 0,
      financingMinor: 0,
      openingCashMinor: INR(1000),
      closingCashMinor: INR(2500),
    };

    const result = verifyFinancialStatements(input);
    const failed = new Map(result.checks.filter((row) => row.status === "fail").map((row) => [row.id, row]));

    expect(failed.get("bs-balanced")!.differenceMinor).toBe(INR(5));
    // 1,000 − 900 − 93 = 7.
    expect(failed.get("pl-net-profit")!.differenceMinor).toBe(INR(7));
    // Expected RE 1 + 93 = 94 vs reported 10 → −84.
    expect(failed.get("re-roll-forward")!.differenceMinor).toBe(-INR(84));
    // 1,000 − (2,500 − 1,000) = −500.
    expect(failed.get("cf-net-change")!.differenceMinor).toBe(-INR(500));
    // 2,500 vs balance-sheet cash 100,000 → 97,500 difference.
    expect(failed.get("cf-cash-tie")!.differenceMinor).toBe(-INR(97500));
    expect(result.verified).toBe(false);
  });

  it("stops on a non-numeric balance", () => {
    expect(() =>
      verifyFinancialStatements({
        trialBalance: [
          {
            accountCode: "1000",
            accountType: "asset",
            debitMinor: Number.NaN,
            creditMinor: 0,
          },
        ],
      }),
    ).toThrow(StatementVerificationError);
  });
});
