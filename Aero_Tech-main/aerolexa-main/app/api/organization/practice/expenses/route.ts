import { z } from "zod";

import { requireAuth } from "@/lib/auth/guard";
import { EXPENSE_CATEGORIES, listPracticeExpenses, logPracticeExpense } from "@/lib/server/practice-expenses";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";

export const dynamic = "force-dynamic";

const body = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  description: z.string().trim().min(3).max(300),
  amountMinor: z.number().int().positive(),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be yyyy-mm-dd"),
  paidTo: z.string().trim().max(200).nullish(),
  reference: z.string().trim().max(120).nullish(),
});

/** GET — firm expenses and their summary for a period. */
export async function GET(request: Request) {
  try {
    const ctx = await requireAuth();
    const params = new URL(request.url).searchParams;
    return ok(
      await listPracticeExpenses(ctx, {
        from: params.get("from") ?? undefined,
        to: params.get("to") ?? undefined,
      }),
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** POST — record one firm expense. */
export async function POST(request: Request) {
  try {
    const ctx = await requireAuth();
    const parsed = body.parse(await readJsonBody<unknown>(request));
    return ok({ expense: await logPracticeExpense(ctx, parsed) }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
