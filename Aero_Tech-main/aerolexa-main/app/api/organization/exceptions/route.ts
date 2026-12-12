import { z } from "zod";

import { requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import {
  EXCEPTION_SEVERITIES,
  EXCEPTION_SOURCES,
  EXCEPTION_STATUSES,
  listExceptions,
  recordExceptions,
  type ExceptionDraft,
  type ExceptionSource,
  type ExceptionStatus,
} from "@/lib/server/exception-record";

export const dynamic = "force-dynamic";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be yyyy-mm-dd");

const draft = z.object({
  sourceRef: z.string().trim().min(1).max(300),
  title: z.string().trim().min(1).max(300),
  detail: z.string().trim().min(1).max(2000),
  amountMinor: z.number().int().nonnegative().optional(),
  severity: z.enum(EXCEPTION_SEVERITIES).optional(),
  dueDate: date.nullish(),
  evidence: z.array(z.string().trim().max(500)).max(20).optional(),
});

const recordBody = z.object({
  source: z.enum(EXCEPTION_SOURCES),
  engagementId: z.string().trim().min(1).nullish(),
  items: z.array(draft).min(1).max(500),
});

/** GET — the firm's exception queue, with counts and the append-only trail. */
export async function GET(request: Request) {
  try {
    const ctx = await requireAuth();
    const params = new URL(request.url).searchParams;
    const statusParam = params.get("status");
    const sourceParam = params.get("source");
    const status = EXCEPTION_STATUSES.includes(statusParam as ExceptionStatus)
      ? (statusParam as ExceptionStatus)
      : "all";
    const source = EXCEPTION_SOURCES.includes(sourceParam as ExceptionSource)
      ? (sourceParam as ExceptionSource)
      : "all";
    return ok(await listExceptions(ctx, { status, source }));
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * POST — record the exceptions one reconciliation run produced. The engine
 * owns the verdict; this endpoint only persists it with a stable reference.
 */
export async function POST(request: Request) {
  try {
    const ctx = await requireAuth();
    const body = recordBody.parse(await readJsonBody<unknown>(request));
    const result = await recordExceptions(ctx, {
      source: body.source,
      engagementId: body.engagementId,
      items: body.items as ExceptionDraft[],
    });
    return ok(result, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
