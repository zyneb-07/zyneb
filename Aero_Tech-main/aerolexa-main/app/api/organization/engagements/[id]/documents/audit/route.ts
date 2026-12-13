import { requireAuth } from "@/lib/auth/guard";
import { ok, toErrorResponse } from "@/lib/server/api";
import { listDocumentAudit } from "@/lib/server/document-audit";

export const dynamic = "force-dynamic";

/** Document-processing audit trail, newest first, with chain verification. */
export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  try {
    const ctx = await requireAuth();
    const params = new URL(request.url).searchParams;
    const limitRaw = Number(params.get("limit") ?? "200");
    const audit = await listDocumentAudit(ctx, id, {
      documentId: params.get("documentId") ?? undefined,
      action: params.get("action") ?? undefined,
      limit: Number.isFinite(limitRaw) ? limitRaw : 200,
    });
    return ok(audit);
  } catch (err) {
    return toErrorResponse(err);
  }
}
