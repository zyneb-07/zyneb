/**
 * Financial statement verification — the arithmetic checks a reviewer runs
 * before accepting a set of statements.
 *
 * The engine does not read a database or a statute. The caller supplies the
 * trial balance and the statement totals; the engine proves (or disproves) the
 * identities that must hold:
 *
 *   trial balance      total debits = total credits
 *   trial balance      every account is mapped; no account sits on its
 *                      abnormal side
 *   balance sheet      assets = liabilities + equity
 *   profit and loss    revenue − expenses = net profit
 *   retained earnings  prior retained earnings + net profit − dividends =
 *                      closing retained earnings
 *   cash flow          operating + investing + financing = closing − opening cash
 *   cross-statement    cash-flow closing cash = balance-sheet cash and bank
 *
 * Money is in MINOR UNITS (paise). A tolerance absorbs rounding only.
 */

export class StatementVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StatementVerificationError";
  }
}

export type AccountType = "asset" | "liability" | "equity" | "income" | "expense";

export interface TrialBalanceCheckLine {
  accountCode: string;
  accountName?: string;
  accountType: AccountType;
  debitMinor: number;
  creditMinor: number;
  /** false when the chart of accounts has no statement group for it. */
  mapped?: boolean;
}

export interface BalanceSheetCheck {
  assetsMinor: number;
  liabilitiesMinor: number;
  equityMinor: number;
  cashAndBankMinor: number;
  retainedEarningsMinor: number;
  priorRetainedEarningsMinor: number;
  /** Dividends or other distributions paid in the period. */
  dividendsMinor?: number;
}

export interface ProfitAndLossCheck {
  revenueMinor: number;
  expensesMinor: number;
  netProfitMinor: number;
}

export interface CashFlowCheck {
  operatingMinor: number;
  investingMinor: number;
  financingMinor: number;
  openingCashMinor: number;
  closingCashMinor: number;
}

export interface VerificationCheck {
  id: string;
  area: "trial-balance" | "balance-sheet" | "profit-and-loss" | "cash-flow" | "cross-statement";
  label: string;
  status: "pass" | "fail" | "skip";
  differenceMinor: number;
  detail: string;
  evidence: string[];
}

export interface StatementVerificationResult {
  checks: VerificationCheck[];
  passed: number;
  failed: number;
  skipped: number;
  verified: boolean;
  totalDifferenceMinor: number;
  warnings: string[];
  methodology: string[];
}

function money(minor: number): string {
  return `₹${(minor / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function check(input: {
  id: string;
  area: VerificationCheck["area"];
  label: string;
  differenceMinor: number;
  tolerance: number;
  evidence?: string[];
  detail?: string;
}): VerificationCheck {
  const difference = Math.trunc(input.differenceMinor);
  const pass = Math.abs(difference) <= input.tolerance;
  return {
    id: input.id,
    area: input.area,
    label: input.label,
    status: pass ? "pass" : "fail",
    differenceMinor: difference,
    detail:
      input.detail ??
      (pass ? "The identity holds within the rounding tolerance." : `The identity fails by ${money(difference)}.`),
    evidence: input.evidence ?? [],
  };
}

function skip(id: string, area: VerificationCheck["area"], label: string): VerificationCheck {
  return {
    id,
    area,
    label,
    status: "skip",
    differenceMinor: 0,
    detail: "Not supplied, so this check was skipped.",
    evidence: [],
  };
}

/**
 * Run every check the supplied data supports. A missing section is skipped,
 * never guessed. `verified` is true only when at least one check ran and none
 * failed.
 */
export function verifyFinancialStatements(input: {
  trialBalance?: TrialBalanceCheckLine[];
  balanceSheet?: BalanceSheetCheck;
  profitAndLoss?: ProfitAndLossCheck;
  cashFlow?: CashFlowCheck;
  toleranceMinor?: number;
}): StatementVerificationResult {
  const tolerance = Math.max(0, Math.trunc(input.toleranceMinor ?? 0));
  const checks: VerificationCheck[] = [];

  // ------------------------------------------------------------ trial balance
  if (input.trialBalance && input.trialBalance.length > 0) {
    let debit = 0;
    let credit = 0;
    const unmapped: string[] = [];
    const abnormal: string[] = [];

    for (const line of input.trialBalance) {
      if (!Number.isFinite(line.debitMinor) || !Number.isFinite(line.creditMinor)) {
        throw new StatementVerificationError(`Account ${line.accountCode} has a non-numeric balance.`);
      }
      debit += line.debitMinor;
      credit += line.creditMinor;
      if (line.mapped === false) unmapped.push(line.accountCode);

      const net = line.debitMinor - line.creditMinor;
      const debitNormal = line.accountType === "asset" || line.accountType === "expense";
      if (debitNormal && net < -tolerance) abnormal.push(line.accountCode);
      if (!debitNormal && net > tolerance) abnormal.push(line.accountCode);
    }

    checks.push(
      check({
        id: "tb-balanced",
        area: "trial-balance",
        label: "Trial balance debits equal credits",
        differenceMinor: debit - credit,
        tolerance,
        evidence: [`Total debits ${money(debit)}`, `Total credits ${money(credit)}`],
      }),
    );

    checks.push({
      id: "tb-mapped",
      area: "trial-balance",
      label: "Every account maps to a statement group",
      status: unmapped.length === 0 ? "pass" : "fail",
      differenceMinor: 0,
      detail:
        unmapped.length === 0
          ? "All accounts are mapped."
          : `${unmapped.length} account(s) are unmapped and block statement finalisation.`,
      evidence: unmapped.slice(0, 20),
    });

    checks.push({
      id: "tb-abnormal-balance",
      area: "trial-balance",
      label: "No account sits on its abnormal side",
      status: abnormal.length === 0 ? "pass" : "fail",
      differenceMinor: 0,
      detail:
        abnormal.length === 0
          ? "Every account carries its normal balance side."
          : `${abnormal.length} account(s) carry an abnormal balance; check for a misposting or a contra balance.`,
      evidence: abnormal.slice(0, 20),
    });
  } else {
    checks.push(skip("tb-balanced", "trial-balance", "Trial balance debits equal credits"));
  }

  // ------------------------------------------------------------ balance sheet
  if (input.balanceSheet) {
    const bs = input.balanceSheet;
    checks.push(
      check({
        id: "bs-balanced",
        area: "balance-sheet",
        label: "Assets equal liabilities plus equity",
        differenceMinor: bs.assetsMinor - (bs.liabilitiesMinor + bs.equityMinor),
        tolerance,
        evidence: [
          `Assets ${money(bs.assetsMinor)}`,
          `Liabilities ${money(bs.liabilitiesMinor)}`,
          `Equity ${money(bs.equityMinor)}`,
        ],
      }),
    );
  } else {
    checks.push(skip("bs-balanced", "balance-sheet", "Assets equal liabilities plus equity"));
  }

  // ----------------------------------------------------------- profit and loss
  if (input.profitAndLoss) {
    const pl = input.profitAndLoss;
    checks.push(
      check({
        id: "pl-net-profit",
        area: "profit-and-loss",
        label: "Revenue minus expenses equals net profit",
        differenceMinor: pl.revenueMinor - pl.expensesMinor - pl.netProfitMinor,
        tolerance,
        evidence: [
          `Revenue ${money(pl.revenueMinor)}`,
          `Expenses ${money(pl.expensesMinor)}`,
          `Net profit ${money(pl.netProfitMinor)}`,
        ],
      }),
    );
  } else {
    checks.push(skip("pl-net-profit", "profit-and-loss", "Revenue minus expenses equals net profit"));
  }

  // ------------------------------------------------------ retained earnings
  if (input.balanceSheet && input.profitAndLoss) {
    const bs = input.balanceSheet;
    const pl = input.profitAndLoss;
    const expected = bs.priorRetainedEarningsMinor + pl.netProfitMinor - Math.max(0, bs.dividendsMinor ?? 0);
    checks.push(
      check({
        id: "re-roll-forward",
        area: "cross-statement",
        label: "Retained earnings roll forward from the profit",
        differenceMinor: bs.retainedEarningsMinor - expected,
        tolerance,
        evidence: [
          `Prior retained earnings ${money(bs.priorRetainedEarningsMinor)}`,
          `Net profit ${money(pl.netProfitMinor)}`,
          `Dividends ${money(Math.max(0, bs.dividendsMinor ?? 0))}`,
          `Closing retained earnings ${money(bs.retainedEarningsMinor)}`,
        ],
      }),
    );
  } else {
    checks.push(skip("re-roll-forward", "cross-statement", "Retained earnings roll forward from the profit"));
  }

  // ---------------------------------------------------------------- cash flow
  if (input.cashFlow) {
    const cf = input.cashFlow;
    checks.push(
      check({
        id: "cf-net-change",
        area: "cash-flow",
        label: "Operating, investing and financing cash equals the change in cash",
        differenceMinor:
          cf.operatingMinor + cf.investingMinor + cf.financingMinor - (cf.closingCashMinor - cf.openingCashMinor),
        tolerance,
        evidence: [
          `Operating ${money(cf.operatingMinor)}`,
          `Investing ${money(cf.investingMinor)}`,
          `Financing ${money(cf.financingMinor)}`,
          `Opening cash ${money(cf.openingCashMinor)}`,
          `Closing cash ${money(cf.closingCashMinor)}`,
        ],
      }),
    );

    if (input.balanceSheet) {
      checks.push(
        check({
          id: "cf-cash-tie",
          area: "cross-statement",
          label: "Cash-flow closing cash equals balance-sheet cash and bank",
          differenceMinor: cf.closingCashMinor - input.balanceSheet.cashAndBankMinor,
          tolerance,
          evidence: [
            `Cash-flow closing cash ${money(cf.closingCashMinor)}`,
            `Balance-sheet cash and bank ${money(input.balanceSheet.cashAndBankMinor)}`,
          ],
        }),
      );
    } else {
      checks.push(skip("cf-cash-tie", "cross-statement", "Cash-flow closing cash equals balance-sheet cash"));
    }
  } else {
    checks.push(
      skip("cf-net-change", "cash-flow", "Operating, investing and financing cash equals the change in cash"),
    );
    checks.push(skip("cf-cash-tie", "cross-statement", "Cash-flow closing cash equals balance-sheet cash"));
  }

  const passed = checks.filter((row) => row.status === "pass").length;
  const failed = checks.filter((row) => row.status === "fail").length;
  const skipped = checks.filter((row) => row.status === "skip").length;

  return {
    checks,
    passed,
    failed,
    skipped,
    verified: failed === 0 && passed > 0,
    totalDifferenceMinor: checks.reduce((sum, row) => sum + row.differenceMinor, 0),
    warnings: checks.filter((row) => row.status === "fail").map((row) => `${row.label}: ${row.detail}`),
    methodology: [
      "Trial balance: total debits must equal total credits; mapping and abnormal balances are checked separately.",
      "Balance sheet: assets must equal liabilities plus equity.",
      "Profit and loss: revenue minus expenses must equal the reported net profit.",
      "Retained earnings: prior balance plus net profit minus dividends must equal the closing balance.",
      "Cash flow: operating plus investing plus financing must equal the change in cash, and closing cash must agree with the balance sheet.",
      `Tolerance ${money(tolerance)} absorbs rounding only; every difference is shown in paise.`,
    ],
  };
}
