import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { completeChunkedUpload } from "@/lib/server/document-chunks";

export const dynamic = "force-dynamic";

/**
 * POST /api/portal/:token/uploads/sessions/:sessionId/complete
 *
 * Assemble the stored chunks and run the normal portal upload path: malware
 * scan, duplicate check, versioning, retention and audit all apply unchanged.
 */
export async function POST(
  request: Request,
  props: { params: Promise<{ token: string; sessionId: string }> },
) {
  const { token, sessionId } = await props.params;
  try {
    const body = await readJsonBody<{ note?: string; requestId?: string }>(request).catch(
      () => ({}) as { note?: string; requestId?: string },
    );
    const upload = await completeChunkedUpload(token, sessionId, {
      note: typeof body.note === "string" ? body.note : null,
      requestId: typeof body.requestId === "string" ? body.requestId : null,
    });
    return ok({ upload }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
