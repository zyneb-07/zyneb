import { ApiError, requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { updateEngagement, archiveEngagement } from "@/lib/server/organization";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  try {
    const params = await props.params;
    try {
      const ctx = await requireAuth();
      const body = await readJsonBody<{
        name?: string;
        code?: string | null;
        gstin?: string | null;
        description?: string | null;
        status?: "DRAFT" | "ACTIVE" | "PAUSED" | "UNDER_REVIEW" | "COMPLETED" | "ARCHIVED";
        dueDate?: string | null;
      }>(request);

      if (Object.keys(body).length === 0) {
        throw new ApiError(400, "VALIDATION", "Nothing to update.");
      }

      const engagement = await updateEngagement(ctx, params.engagementId, body);
      return ok({ engagement });
    } catch (err) {
      return toErrorResponse(err);
    }
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  try {
    const params = await props.params;
    try {
      const ctx = await requireAuth();
      const engagement = await archiveEngagement(ctx, params.engagementId);
      return ok({ engagement });
    } catch (err) {
      return toErrorResponse(err);
    }
  } catch (err) {
    return toErrorResponse(err);
  }
}