import { ApiError, requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { createReviewRequest, listEngagementReviews } from "@/lib/server/reviews";
import type { ReviewArtifactType } from "@/lib/server/reviews";

export const dynamic = "force-dynamic";

/** Review queue for one engagement (server-side filters + pagination). */
export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  try {
    const ctx = await requireAuth();
    const url = new URL(request.url);
    const num = (key: string) => {
      const raw = url.searchParams.get(key);
      if (raw === null || raw === "") return undefined;
      const n = Number(raw);
      return Number.isFinite(n) ? n : undefined;
    };
    return ok(
      await listEngagementReviews(ctx, id, {
        status: url.searchParams.get("status") ?? undefined,
        artifactType: url.searchParams.get("artifactType") ?? undefined,
        assignedReviewerId: url.searchParams.get("assignedReviewerId") ?? undefined,
        submittedById: url.searchParams.get("submittedById") ?? undefined,
        overdueOnly: url.searchParams.get("overdue") === "true",
        limit: num("limit"),
        offset: num("offset"),
      }),
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** Create a review request for eligible engagement work. */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  try {
    const ctx = await requireAuth();
    const body = await readJsonBody<{
      artifactType?: ReviewArtifactType;
      artifactId?: string;
      clientId?: string | null;
      dueDate?: string | null;
      priority?: "HIGH" | "MEDIUM" | "LOW" | null;
      reviewInstructions?: string | null;
      assignedReviewerId?: string | null;
      submit?: boolean;
    }>(request);

    if (!body.artifactType) throw new ApiError(400, "VALIDATION", "artifactType is required.");
    if (!body.artifactId) throw new ApiError(400, "VALIDATION", "artifactId is required.");

    const review = await createReviewRequest(ctx, id, {
      artifactType: body.artifactType,
      artifactId: body.artifactId,
      clientId: body.clientId ?? null,
      dueDate: body.dueDate ?? null,
      priority: body.priority ?? null,
      reviewInstructions: body.reviewInstructions ?? null,
      assignedReviewerId: body.assignedReviewerId ?? null,
      submit: body.submit === true,
    });
    return ok({ review }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
