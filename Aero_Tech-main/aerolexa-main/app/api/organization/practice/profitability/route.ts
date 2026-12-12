import { z } from "zod";

import { requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { getFirmProfitability, setPracticeCostRates } from "@/lib/server/firm-profitability";

export const dynamic = "force-dynamic";

/** GET — revenue, cost, margin, realisation and utilisation for one period. */
export async function GET(request: Request) {
  try {
    const ctx = await requireAuth();
    const params = new URL(request.url).searchParams;
    const view = await getFirmProfitability(ctx, {
      from: params.get("from") ?? undefined,
      to: params.get("to") ?? undefined,
    });
    return ok(view);
  } catch (err) {
    return toErrorResponse(err);
  }
}

const costRates = z.object({
  costRates: z.record(z.string().min(1), z.number().int().nonnegative()),
});

/** POST — store the firm's cost per hour for each member (ADMIN+). */
export async function POST(request: Request) {
  try {
    const ctx = await requireAuth();
    const body = costRates.parse(await readJsonBody<unknown>(request));
    return ok({ costRates: await setPracticeCostRates(ctx, body.costRates) });
  } catch (err) {
    return toErrorResponse(err);
  }
}
