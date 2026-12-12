import { z } from "zod";

import { requireAuth } from "@/lib/auth/guard";
import { StatementVerificationError, verifyFinancialStatements } from "@/lib/engine/statement-verification";
import { fail, ok, readJsonBody, toErrorResponse } from "@/lib/server/api";

export const dynamic = "force-dynamic";

const money = z.number().int();

const balanceSheet = z.object({
  assetsMinor: money,
  liabilitiesMinor: money,
  equityMinor: money,
  cashAndBankMinor: money,
  retainedEarningsMinor: money,
  priorRetainedEarningsMinor: money,
  dividendsMinor: money.nonnegative().optional(),
});

const body = z.object({
  trialBalance: z
    .array(
      z.object({
        accountCode: z.string().trim().min(1).max(60),
        accountName: z.string().trim().max(200).optional(),
        accountType: z.enum(["asset", "liability", "equity", "income", "expense"]),
        debitMinor: money,
        creditMinor: money,
        mapped: z.boolean().optional(),
      }),
    )
    .max(20_000)
    .optional(),
  balanceSheet: balanceSheet.optional(),
  profitAndLoss: z.object({ revenueMinor: money, expensesMinor: money, netProfitMinor: money }).optional(),
  cashFlow: z
    .object({
      operatingMinor: money,
      investingMinor: money,
      financingMinor: money,
      openingCashMinor: money,
      closingCashMinor: money,
    })
    .optional(),
  toleranceMinor: z.number().int().nonnegative().optional(),
});

/** POST /api/ca/statement-verification — prove the statement identities. */
export async function POST(request: Request) {
  try {
    await requireAuth();
    const parsed = body.parse(await readJsonBody<unknown>(request));
    return ok({ verification: verifyFinancialStatements(parsed) });
  } catch (err) {
    if (err instanceof StatementVerificationError) {
      return fail(400, "STATEMENT_VERIFICATION_INPUT", err.message);
    }
    return toErrorResponse(err);
  }
}
