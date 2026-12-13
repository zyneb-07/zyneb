import { requireAuth } from "@/lib/auth/guard";
import { ok, toErrorResponse } from "@/lib/server/api";
import { documentRetentionOverview } from "@/lib/server/document-retention";
import { searchEngagementDocuments } from "@/lib/server/document-search";

export const dynamic = "force-dynamic";

/**
 * GET /api/organization/engagements/:id/documents
 *
 * Without `q`: every live document with its retention posture.
 * With `q`: ranked search over filename, note, category and extracted text.
 */
export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  try {
    const ctx = await requireAuth();
    const query = new URL(request.url).searchParams.get("q")?.trim();
    if (query) return ok(await searchEngagementDocuments(ctx, id, query));
    return ok(await documentRetentionOverview(ctx, id));
  } catch (err) {
    return toErrorResponse(err);
  }
}
