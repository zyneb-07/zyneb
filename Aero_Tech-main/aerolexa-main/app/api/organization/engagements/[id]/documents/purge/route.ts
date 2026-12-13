import { ApiError, requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { purgeExpiredDocuments } from "@/lib/server/document-retention";

export const dynamic = "force-dynamic";

/**
 * POST /api/organization/engagements/:id/documents/purge
 * Body: { reason, dryRun? }. Partner only. Defaults to a dry run.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  try {
    const ctx = await requireAuth();
    const body = await readJsonBody<{ reason?: string; dryRun?: boolean }>(request);
    if (!body.reason) throw new ApiError(400, "VALIDATION", "reason is required for a purge.");
    return ok(
      await purgeExpiredDocuments(ctx, id, {
        reason: body.reason,
        dryRun: body.dryRun !== false,
      }),
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
