/**
 * POST /api/e-invoicing/generate
 *
 * Generates an internal e-invoice reference for a stored GST invoice and
 * persists it. The reference is a SHA-256 hash, not a GSTN-issued IRN, and no
 * request is sent to the IRP — the response says so.
 */

import { ApiError, requireAuth } from "@/lib/auth/guard";
import { eInvoiceCapability } from "@/lib/compliance/capability";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { issueEInvoice } from "@/lib/server/e-invoicing";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const ctx = await requireAuth();
    const body = await readJsonBody<{ invoiceId?: string }>(request);
    if (!body.invoiceId) {
      throw new ApiError(400, "VALIDATION", "invoiceId is required.");
    }
    const result = await issueEInvoice(ctx, body.invoiceId);
    return ok(result, {
      status: result.alreadyGenerated ? 200 : 201,
      capability: eInvoiceCapability(result.referenceKind ?? "internal-sha256-reference"),
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
