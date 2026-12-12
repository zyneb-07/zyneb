import { z } from "zod";

import { requireAuth } from "@/lib/auth/guard";
import {
  buildDocumentChecklist,
  classifyDocument,
  CLIENT_DOCUMENT_KINDS,
  type ClientDocumentKind,
} from "@/lib/engine/document-checklist";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";

export const dynamic = "force-dynamic";

const kinds = z.enum(CLIENT_DOCUMENT_KINDS as unknown as [ClientDocumentKind, ...ClientDocumentKind[]]);

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be yyyy-mm-dd");

const body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("classify"),
    fileName: z.string().trim().min(1).max(500),
    mimeType: z.string().trim().max(200).optional(),
    text: z.string().max(20_000).optional(),
  }),
  z.object({
    action: z.literal("checklist"),
    required: z.array(kinds).min(1).max(50),
    received: z
      .array(z.object({ kind: kinds, fileName: z.string().trim().max(500).optional(), receivedOn: date }))
      .max(5_000),
    dueDate: date,
    asOf: date,
  }),
]);

/** POST /api/ca/document-checklist — classify a file or build the client checklist. */
export async function POST(request: Request) {
  try {
    await requireAuth();
    const parsed = body.parse(await readJsonBody<unknown>(request));
    if (parsed.action === "classify") {
      return ok({
        classification: classifyDocument({
          fileName: parsed.fileName,
          mimeType: parsed.mimeType,
          text: parsed.text,
        }),
      });
    }
    return ok({
      checklist: buildDocumentChecklist({
        required: parsed.required,
        received: parsed.received,
        dueDate: parsed.dueDate,
        asOf: parsed.asOf,
      }),
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
