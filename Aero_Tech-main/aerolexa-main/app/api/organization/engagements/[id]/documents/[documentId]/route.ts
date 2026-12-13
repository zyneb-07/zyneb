import { requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { updateDocumentRetention } from "@/lib/server/document-retention";
import { getEngagementDocument } from "@/lib/server/document-versions";

export const dynamic = "force-dynamic";

/** One document: current state, retention posture and full version history. */
export async function GET(_request: Request, props: { params: Promise<{ id: string; documentId: string }> }) {
  const { id, documentId } = await props.params;
  try {
    const ctx = await requireAuth();
    return ok(await getEngagementDocument(ctx, id, documentId));
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** Extend retention or set/release a legal hold (manager or above). */
export async function PATCH(request: Request, props: { params: Promise<{ id: string; documentId: string }> }) {
  const { id, documentId } = await props.params;
  try {
    const ctx = await requireAuth();
    const body = await readJsonBody<{
      legalHold?: boolean;
      retentionUntil?: string | null;
      reason?: string;
    }>(request);
    const document = await updateDocumentRetention(ctx, id, documentId, {
      legalHold: body.legalHold,
      retentionUntil: body.retentionUntil,
      reason: body.reason ?? "",
    });
    return ok(document);
  } catch (err) {
    return toErrorResponse(err);
  }
}
