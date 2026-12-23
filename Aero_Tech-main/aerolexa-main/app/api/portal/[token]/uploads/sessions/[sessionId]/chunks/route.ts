import { ApiError } from "@/lib/auth/guard";
import { ok, toErrorResponse } from "@/lib/server/api";
import { appendChunk } from "@/lib/server/document-chunks";

export const dynamic = "force-dynamic";

/**
 * PUT /api/portal/:token/uploads/sessions/:sessionId/chunks
 *
 * Raw chunk body; zero-based index in the `x-chunk-index` header. Chunks may
 * arrive in any order, and the response is the current progress.
 */
export async function PUT(
  request: Request,
  props: { params: Promise<{ token: string; sessionId: string }> },
) {
  const { token, sessionId } = await props.params;
  try {
    const rawIndex = request.headers.get("x-chunk-index");
    const index = Number(rawIndex);
    if (rawIndex === null || !Number.isInteger(index)) {
      throw new ApiError(400, "VALIDATION", "Send the chunk index in the x-chunk-index header.");
    }
    const bytes = Buffer.from(await request.arrayBuffer());
    return ok({ progress: await appendChunk(token, sessionId, index, bytes) });
  } catch (err) {
    return toErrorResponse(err);
  }
}
