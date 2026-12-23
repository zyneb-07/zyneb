/**
 * POST /api/mobile/invoice-capture
 *
 * Accepts OCR text extracted on the mobile device and creates a draft GST
 * invoice in the workspace's register. A photo without text is accepted ONLY
 * when server OCR is enabled (OCR_ENABLED=true, with a configured provider).
 * By default it is rejected with a 422, and a client's invoice image is never
 * sent to a third party without an explicit opt-in.
 */

import { z } from "zod";

import { requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { captureMobileInvoice } from "@/lib/server/mobile-capture";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  ocrText: z.string().optional(),
  imageBase64: z.string().optional(),
  mimeType: z.string().optional(),
  bookId: z.string().optional(),
  placeOfSupply: z.string().optional(),
  invoiceType: z.string().optional(),
  supplyType: z.string().optional(),
  period: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const ctx = await requireAuth();
    const body = await readJsonBody<unknown>(request);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return toErrorResponse(parsed.error);
    }

    const result = await captureMobileInvoice(ctx, parsed.data);
    return ok(result, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
