import { ApiError, requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import {
  addEngagementMember,
  removeEngagementMember,
  updateEngagementMemberRole,
  listEngagementMembers,
} from "@/lib/server/organization";

export const dynamic = "force-dynamic";

export async function POST(request: Request, props: { params: Promise<{ engagementId: string }> }) {
  try {
    const params = await props.params;
    const body = await readJsonBody<{
      userId: string;
      practiceRole?: "PARTNER" | "MANAGER" | "REVIEWER" | "SENIOR" | "ASSISTANT" | "AUDITOR";
    }>(request);

    if (!body.userId) {
      throw new ApiError(400, "VALIDATION", "userId is required.");
    }

    const result = await addEngagementMember(
      await requireAuth(),
      params.engagementId,
      body.userId,
      body.practiceRole?.toUpperCase() as any,
    );
    return ok(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(request: Request, props: { params: Promise<{ engagementId: string }> }) {
  try {
    const params = await props.params;
    const userId = new URL(request.url).searchParams.get("userId");
    if (!userId) throw new ApiError(400, "VALIDATION", "userId query parameter is required.");
    const result = await removeEngagementMember(await requireAuth(), params.engagementId, userId);
    return ok(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request, props: { params: Promise<{ engagementId: string }> }) {
  try {
    const params = await props.params;
    const body = await readJsonBody<{
      userId?: string;
      practiceRole?: "PARTNER" | "MANAGER" | "REVIEWER" | "SENIOR" | "ASSISTANT" | "AUDITOR";
    }>(request);

    if (!body.userId || !body.practiceRole) {
      throw new ApiError(400, "VALIDATION", "userId and practiceRole are required.");
    }

    const result = await updateEngagementMemberRole(
      await requireAuth(),
      params.engagementId,
      body.userId,
      body.practiceRole.toUpperCase() as "PARTNER" | "MANAGER" | "REVIEWER" | "SENIOR" | "ASSISTANT" | "AUDITOR",
    );
    return ok(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function GET(request: Request, props: { params: Promise<{ engagementId: string }> }) {
  try {
    const params = await props.params;
    const result = await listEngagementMembers(
      await requireAuth(),
      params.engagementId,
    );
    return ok(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}