import { requireAuth } from "@/lib/auth/guard";
import { toErrorResponse } from "@/lib/server/api";
import { readDocumentVersionFile } from "@/lib/server/document-versions";

export const dynamic = "force-dynamic";

const INLINE_TYPES = new Set(["application/pdf", "image/png", "image/jpeg"]);

/** Download one historical version. The read is written to the audit trail. */
export async function GET(
  _request: Request,
  props: { params: Promise<{ id: string; documentId: string; versionId: string }> },
) {
  const { id, documentId, versionId } = await props.params;
  try {
    const ctx = await requireAuth();
    const file = await readDocumentVersionFile(ctx, id, documentId, versionId);

    const fallback = file.filename.replace(/[^\w.\- ()]/g, "_").slice(0, 120) || "upload";
    const disposition = `${INLINE_TYPES.has(file.mimeType) ? "inline" : "attachment"}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`;

    return new Response(new Uint8Array(file.bytes), {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(file.bytes.length),
        "Content-Disposition": disposition,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
