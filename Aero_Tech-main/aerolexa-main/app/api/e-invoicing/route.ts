/**
 * Legacy e-invoicing endpoint.
 *
 * POST /api/e-invoicing - internal e-invoice reference for a flat invoice body
 * GET  /api/e-invoicing?irn=… - stored status for an IRN
 *
 * The old handler fabricated a random "accepted" status and an acknowledgement
 * number without contacting GSTN. This version returns what is actually true:
 * a deterministic internal SHA-256 reference, `gstnStatus: "not-submitted"`,
 * no acknowledgement, and the reason why.
 *
 * Prefer POST /api/e-invoicing/generate for a stored invoice: it persists the
 * reference on the invoice so reconciliation and status work later.
 */

import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";

import { requireAuth } from "@/lib/auth/guard";
import { eInvoiceCapability } from "@/lib/compliance/capability";
import { prisma } from "@/lib/db";
import { legacyRoute } from "@/lib/server/app-route-adapter";
import {
  buildLegacyEInvoiceReference,
  eInvoiceConfigFromEnv,
  isEInvoicePortalConfigured,
} from "@/lib/server/e-invoicing";


const legacySchema = z.object({
  supplierGstin: z.string().min(1),
  invoiceNumber: z.string().min(1),
  invoiceDate: z.string().min(1),
  totalAmount: z.number().positive(),
  cgstAmount: z.number().default(0),
  sgstAmount: z.number().default(0),
  igstAmount: z.number().default(0),
  hsnCode: z.string().optional(),
  placeOfSupply: z.string().min(1),
  customerGstin: z.string().optional(),
});

async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const ctx = await requireAuth();

    if (req.method === "POST") {
      const parsed = legacySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.format() });
      }

      const config = eInvoiceConfigFromEnv();
      const reference = buildLegacyEInvoiceReference(parsed.data, {
        secret:
          config.evcOrDpin ||
          process.env.EINVOICE_HASH_SECRET ||
          `${parsed.data.supplierGstin}:${parsed.data.invoiceNumber}`,
        portalConfigured: isEInvoicePortalConfigured(config),
      });

      return res.status(200).json({
        success: true,
        data: {
          irn: reference.irn,
          irnTimestamp: reference.irnDate,
          hash: reference.hash,
          qrCodeData: reference.qrPayload,
          acknowledgmentId: null,
          gstnStatus: "not-submitted",
          referenceKind: reference.referenceKind,
          portalSubmitted: reference.portalSubmitted,
          portalConfigured: reference.portalConfigured,
          warnings: reference.warnings,
        },
        meta: { capability: eInvoiceCapability(reference.referenceKind) },
        message:
          "Internal e-invoice reference generated. This is not a GSTN-issued IRN; submit through the portal or an IRP adapter.",
      });
    }

    if (req.method === "GET") {
      const url = new URL(req.url || "http://localhost");
      const irn = url.searchParams.get("irn");
      if (!irn) {
        return res.status(400).json({ error: "irn is required" });
      }

      const invoice = await prisma.gstInvoice.findFirst({
        where: { irn, book: { workspaceId: ctx.workspace.id } },
      });
      if (!invoice) {
        return res.status(404).json({ error: "No invoice carries that IRN in this workspace." });
      }

      const referenceKind = invoice.ackNumber
        ? "irp-acknowledgement"
        : "internal-sha256-reference";
      return res.status(200).json({
        success: true,
        data: {
          irn: invoice.irn,
          irnDate: invoice.irnDate,
          ackNumber: invoice.ackNumber,
          status: invoice.irn ? "generated" : "not-generated",
          referenceKind,
        },
        meta: { capability: eInvoiceCapability(referenceKind) },
      });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err: unknown) {
    console.error("E-invoicing error:", err);
    const status = (err as { status?: number })?.status;
    if (typeof status === "number") {
      return res.status(status).json({ error: (err as Error).message });
    }
    return res.status(500).json({ error: "Internal server error" });
  }
}

export async function GET(request: Request) {
  return legacyRoute(handler, request);
}
export async function POST(request: Request) {
  return legacyRoute(handler, request);
}
