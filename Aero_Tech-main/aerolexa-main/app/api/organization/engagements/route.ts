import { ApiError, requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { listEngagements, createEngagement } from "@/lib/server/organization";
import type { EngagementSummary } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const ctx = await requireAuth();
    const engagements = await listEngagements(ctx);
    return ok({ engagements });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireAuth();
    const body = await readJsonBody<{
      name: string;
      code?: string | null;
      clientId?: string | null;
      gstin?: string | null;
      description?: string | null;
      status?: "DRAFT" | "ACTIVE" | "PAUSED" | "UNDER_REVIEW" | "COMPLETED" | "ARCHIVED";
      startDate?: string | null;
      dueDate?: string | null;
      assignedManagerId?: string | null;
      assignedReviewerId?: string | null;
      financialYear?: string | null;
    }>(request);

    // Validate required fields
    if (!body.name) {
      throw new ApiError(400, "VALIDATION", "Engagement name is required.");
    }

    const engagement = await createEngagement(ctx, body);
    return ok({ engagement }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}