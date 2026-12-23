import { requireAuth } from "@/lib/auth/guard";
import { ok, toErrorResponse } from "@/lib/server/api";
import { retryDocumentProcessing } from "@/lib/server/document-jobs";
import { requireEngagementRole } from "@/lib/server/engagement";

export const dynamic = "force-dynamic";

/**
 * POST /api/organization/engagements/:id/documents/:documentId/reprocess
 *
 * Replay failed text extraction for one document. A dead job is reset in
 * place, the document returns to `pending`, and the action is audited.
 */
export async function POST(
  _request: Request,
  props: { params: Promise<{ id: string; documentId: string }> },
) {
  const { id, documentId } = await props.params;
  try {
    const ctx = await requireAuth();
    const { engagement } = await requireEngagementRole(ctx, id, "ASSISTANT");
    const result = await retryDocumentProcessing(engagement, documentId, ctx.user.id);
    return ok(result, { status: result.queued ? 202 : 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
