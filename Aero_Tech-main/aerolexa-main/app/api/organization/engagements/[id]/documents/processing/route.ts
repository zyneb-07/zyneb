import { requireAuth } from "@/lib/auth/guard";
import { ok, toErrorResponse } from "@/lib/server/api";
import { documentProcessingOverview } from "@/lib/server/document-jobs";
import { requireEngagementRole } from "@/lib/server/engagement";

export const dynamic = "force-dynamic";

/**
 * GET /api/organization/engagements/:id/documents/processing
 *
 * Background processing state: per-document status, the retry counter, the
 * last error, and the job that produced it. This is the panel an operator uses
 * to see what extraction is still queued and what failed.
 */
export async function GET(_request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  try {
    const ctx = await requireAuth();
    const { engagement } = await requireEngagementRole(ctx, id, "ASSISTANT");
    return ok(await documentProcessingOverview(engagement));
  } catch (err) {
    return toErrorResponse(err);
  }
}
