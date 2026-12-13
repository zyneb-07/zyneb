import { ApiError, requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { listDocumentVersions, restoreDocumentVersion } from "@/lib/server/document-versions";

export const dynamic = "force-dynamic";

/** Immutable version history, newest first. */
export async function GET(_request: Request, props: { params: Promise<{ id: string; documentId: string }> }) {
  const { id, documentId } = await props.params;
  try {
    const ctx = await requireAuth();
    return ok(await listDocumentVersions(ctx, id, documentId));
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** Restore an old version. This appends a new revision; history is unchanged. */
export async function POST(request: Request, props: { params: Promise<{ id: string; documentId: string }> }) {
  const { id, documentId } = await props.params;
  try {
    const ctx = await requireAuth();
    const body = await readJsonBody<{ versionId?: string }>(request);
    if (!body.versionId) throw new ApiError(400, "VALIDATION", "versionId is required.");
    return ok(await restoreDocumentVersion(ctx, id, documentId, body.versionId));
  } catch (err) {
    return toErrorResponse(err);
  }
}
