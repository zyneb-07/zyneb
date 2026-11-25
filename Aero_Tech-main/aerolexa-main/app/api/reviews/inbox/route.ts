import { requireAuth } from "@/lib/auth/guard";
import { ok, toErrorResponse } from "@/lib/server/api";
import { reviewInbox } from "@/lib/server/reviews";

export const dynamic = "force-dynamic";

/** Cross-engagement review inbox for the signed-in user (their firm only). */
export async function GET(request: Request) {
  try {
    const ctx = await requireAuth();
    const url = new URL(request.url);
    const num = (key: string) => {
      const raw = url.searchParams.get(key);
      if (raw === null || raw === "") return undefined;
      const n = Number(raw);
      return Number.isFinite(n) ? n : undefined;
    };
    return ok(await reviewInbox(ctx, { limit: num("limit"), offset: num("offset") }));
  } catch (err) {
    return toErrorResponse(err);
  }
}
