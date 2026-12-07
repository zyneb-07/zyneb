import { ApiError, requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import {
  approveReview,
  archiveReview,
  getReviewDetail,
  reassignReviewer,
  rejectReview,
  reopenReview,
  requestChanges,
  resubmitReview,
  startReview,
  submitReview,
  withdrawReview,
} from "@/lib/server/reviews";

export const dynamic = "force-dynamic";

type Action =
  | "submit"
  | "start"
  | "request-changes"
  | "approve"
  | "reject"
  | "withdraw"
  | "resubmit"
  | "archive"
  | "reopen"
  | "reassign";

/** Review detail: artifact context, comments, ledger history, permissions. */
export async function GET(_request: Request, props: { params: Promise<{ id: string; reviewId: string }> }) {
  const { id, reviewId } = await props.params;
  try {
    const ctx = await requireAuth();
    return ok(await getReviewDetail(ctx, id, reviewId));
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** Advance a review through its validated lifecycle. */
export async function PATCH(request: Request, props: { params: Promise<{ id: string; reviewId: string }> }) {
  const { id, reviewId } = await props.params;
  try {
    const ctx = await requireAuth();
    const body = await readJsonBody<{
      action?: Action;
      note?: string | null;
      reason?: string | null;
      reviewerId?: string;
      assignedReviewerId?: string | null;
      dueDate?: string | null;
      reviewInstructions?: string | null;
    }>(request);

    const action = body.action;
    if (!action) throw new ApiError(400, "VALIDATION", "action is required.");

    switch (action) {
      case "submit":
        return ok({
          review: await submitReview(ctx, id, reviewId, {
            reviewInstructions: body.reviewInstructions ?? undefined,
            assignedReviewerId: body.assignedReviewerId ?? undefined,
            dueDate: body.dueDate ?? undefined,
          }),
        });
      case "start":
        return ok({ review: await startReview(ctx, id, reviewId) });
      case "request-changes":
        return ok({ review: await requestChanges(ctx, id, reviewId, body.reason ?? body.note ?? "") });
      case "approve":
        return ok({ review: await approveReview(ctx, id, reviewId, body.note ?? null) });
      case "reject":
        return ok({ review: await rejectReview(ctx, id, reviewId, body.reason ?? body.note ?? "") });
      case "withdraw":
        return ok({ review: await withdrawReview(ctx, id, reviewId, body.reason ?? null) });
      case "resubmit":
        return ok({
          review: await resubmitReview(ctx, id, reviewId, {
            note: body.note ?? null,
            assignedReviewerId: body.assignedReviewerId ?? undefined,
          }),
        });
      case "archive":
        return ok({ review: await archiveReview(ctx, id, reviewId) });
      case "reopen":
        return ok({ review: await reopenReview(ctx, id, reviewId, body.reason ?? body.note ?? "") });
      case "reassign": {
        if (!body.reviewerId) throw new ApiError(400, "VALIDATION", "reviewerId is required to reassign.");
        return ok({
          review: await reassignReviewer(ctx, id, reviewId, body.reviewerId, body.reason ?? body.note ?? ""),
        });
      }
      default:
        throw new ApiError(400, "VALIDATION", `Unknown action “${String(action)}”.`);
    }
  } catch (err) {
    return toErrorResponse(err);
  }
}
