/**
 * GST reconciliation dashboard API.
 *
 * GET /api/gst/reconciliation[?bookId=…][&period=yyyy-mm]
 *
 * Thin transport adapter over the canonical reconciliation service. The
 * dashboard fields stay backward compatible; `canonical` is the single result
 * shape consumers can compare and audit.
 */

import { requireAuth } from "@/lib/auth/guard";
import { reconciliationCapability } from "@/lib/compliance/capability";
import { ok, toErrorResponse } from "@/lib/server/api";
import { loadGstReconciliation } from "@/lib/server/gst-reconciliation-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const ctx = await requireAuth();
    const url = new URL(request.url);
    const requestedBookId = url.searchParams.get("bookId");
    const period = url.searchParams.get("period");

    const { book, dashboard, canonical } = await loadGstReconciliation(ctx, {
      bookId: requestedBookId,
      period,
    });

    return ok(
      {
        book: book ? { id: book.id, name: book.name } : null,
        period: canonical.period,
        generatedAt: new Date().toISOString(),
        ...dashboard,
        canonical,
      },
      { capability: reconciliationCapability() },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
