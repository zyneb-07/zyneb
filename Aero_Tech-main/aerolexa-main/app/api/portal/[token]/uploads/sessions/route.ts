import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { startChunkedUpload } from "@/lib/server/document-chunks";

export const dynamic = "force-dynamic";

/**
 * POST /api/portal/:token/uploads/sessions
 *
 * Start a chunked upload for a large file. The response carries the chunk size
 * and count; the client then PUTs each chunk and POSTs `complete`.
 */
export async function POST(request: Request, props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  try {
    const body = await readJsonBody<{ filename?: string; mimeType?: string; sizeBytes?: number }>(request);
    const session = await startChunkedUpload(token, {
      filename: body.filename ?? "",
      mimeType: body.mimeType ?? "application/octet-stream",
      sizeBytes: Number(body.sizeBytes ?? 0),
    });
    return ok({ session }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
