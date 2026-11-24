/**
 * GET /api/e-invoicing/status/[irn]
 *
 * Returns the stored e-invoice status for an IRN in the caller's workspace.
 * The reference kind is always reported, so a reader can tell an internal
 * SHA-256 reference from a GSTN-issued IRN.
 */

import { ApiError, requireAuth } from "@/lib/auth/guard";
import { eInvoiceCapability } from "@/lib/compliance/capability";
import { prisma } from "@/lib/db";
import { ok, toErrorResponse } from "@/lib/server/api";
import { resolveEInvoiceStatus } from "@/lib/server/e-invoicing";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, props: { params: Promise<{ irn: string }> }) {
  const { irn } = await props.params;
  try {
    const ctx = await requireAuth();
    const invoice = await prisma.gstInvoice.findFirst({
      where: { irn, book: { workspaceId: ctx.workspace.id } },
    });
    if (!invoice) {
      throw new ApiError(404, "NOT_FOUND", "No invoice carries that IRN in this workspace.");
    }
    const status = resolveEInvoiceStatus(invoice);
    return ok(
      { status },
      {
        capability: eInvoiceCapability(
          invoice.ackNumber ? "irp-acknowledgement" : "internal-sha256-reference",
        ),
      },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
