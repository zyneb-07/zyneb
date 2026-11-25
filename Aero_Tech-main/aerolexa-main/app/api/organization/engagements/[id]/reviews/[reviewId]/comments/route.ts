import { ApiError, requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { addReviewComment } from "@/lib/server/reviews";
import type { ReviewCommentCategory, ReviewCommentSeverity } from "@/lib/server/reviews";

export const dynamic = "force-dynamic";

/** Add a reviewer comment / correction request. */
export async function POST(request: Request, props: { params: Promise<{ id: string; reviewId: string }> }) {
  const { id, reviewId } = await props.params;
  try {
    const ctx = await requireAuth();
    const body = await readJsonBody<{
      text?: string;
      category?: ReviewCommentCategory;
      severity?: ReviewCommentSeverity | null;
      artifactReference?: string | null;
      sectionReference?: string | null;
    }>(request);

    if (!body.text) throw new ApiError(400, "VALIDATION", "text is required.");

    const comment = await addReviewComment(ctx, id, reviewId, {
      text: body.text,
      category: body.category,
      severity: body.severity ?? null,
      artifactReference: body.artifactReference ?? null,
      sectionReference: body.sectionReference ?? null,
    });
    return ok({ comment }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
