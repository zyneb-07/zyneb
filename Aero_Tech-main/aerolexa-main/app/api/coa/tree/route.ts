import { requireAuth } from "@/lib/auth/guard";
import { toErrorResponse } from "@/lib/server/api";
import { loadCoaTree } from "@/lib/server/coa-hierarchy";

export const dynamic = "force-dynamic";

/**
 * GET /api/coa/tree[?bookId=…]
 *
 * Returns the real chart-of-accounts tree for the caller's organization, or
 * for one book when bookId is supplied. Never returns sample/dummy rows.
 */
export async function GET(request: Request) {
  try {
    const ctx = await requireAuth();
    const bookId = new URL(request.url).searchParams.get("bookId");
    const tree = await loadCoaTree(ctx, { bookId });
    return Response.json(tree);
  } catch (err) {
    return toErrorResponse(err);
  }
}
