import { ok, toErrorResponse } from "@/lib/server/api";
import { chunkSessionStatus } from "@/lib/server/document-chunks";

export const dynamic = "force-dynamic";

/** GET progress for one chunked upload, so a client can resume. */
export async function GET(
  _request: Request,
  props: { params: Promise<{ token: string; sessionId: string }> },
) {
  const { token, sessionId } = await props.params;
  try {
    return ok({ progress: await chunkSessionStatus(token, sessionId) });
  } catch (err) {
    return toErrorResponse(err);
  }
}
