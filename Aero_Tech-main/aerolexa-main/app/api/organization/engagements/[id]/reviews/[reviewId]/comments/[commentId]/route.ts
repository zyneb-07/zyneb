import { ApiError, requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { respondToComment, resolveComment } from "@/lib/server/reviews";

export const dynamic = "force-dynamic";

/**
 * Preparer response to a review comment.
 *
 * A reply does NOT resolve the comment — only a reviewer can do that, so an
 * issue cannot be closed merely by the preparer saying it is.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string; reviewId: string; commentId: string }> }) {
  const { id, reviewId, commentId } = await props.params;
  try {
    const ctx = await requireAuth();
    const body = await readJsonBody<{ text?: string }>(request);
    if (!body.text) throw new ApiError(400, "VALIDATION", "text is required.");
    const comment = await respondToComment(ctx, id, reviewId, commentId, body.text);
    return ok({ comment }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** Reviewer marks a correction as addressed. */
export async function PATCH(request: Request, props: { params: Promise<{ id: string; reviewId: string; commentId: string }> }) {
  const { id, reviewId, commentId } = await props.params;
  try {
    const ctx = await requireAuth();
    const body = await readJsonBody<{ note?: string | null }>(request);
    const comment = await resolveComment(ctx, id, reviewId, commentId, body.note ?? null);
    return ok({ comment });
  } catch (err) {
    return toErrorResponse(err);
  }
}
