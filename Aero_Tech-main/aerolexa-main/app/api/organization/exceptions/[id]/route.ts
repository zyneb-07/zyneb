import { z } from "zod";

import { requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { assignException, closeException, noteException, reopenException } from "@/lib/server/exception-record";

export const dynamic = "force-dynamic";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be yyyy-mm-dd");

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("assign"),
    ownerId: z.string().trim().min(1).nullish(),
    dueDate: date.nullish(),
  }),
  z.object({ action: z.literal("resolve"), note: z.string().trim().min(3).max(1000) }),
  z.object({ action: z.literal("dismiss"), note: z.string().trim().min(3).max(1000) }),
  z.object({ action: z.literal("reopen"), note: z.string().trim().max(1000).optional() }),
  z.object({ action: z.literal("note"), note: z.string().trim().min(1).max(1000) }),
]);

/** PATCH — move one exception through assign → resolve/dismiss → reopen. */
export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  try {
    const ctx = await requireAuth();
    const body = schema.parse(await readJsonBody<unknown>(request));
    const exception =
      body.action === "assign"
        ? await assignException(ctx, id, { ownerId: body.ownerId, dueDate: body.dueDate })
        : body.action === "resolve" || body.action === "dismiss"
          ? await closeException(ctx, id, {
              outcome: body.action === "resolve" ? "resolved" : "dismissed",
              note: body.note,
            })
          : body.action === "reopen"
            ? await reopenException(ctx, id, body.note)
            : await noteException(ctx, id, body.note);
    return ok({ exception });
  } catch (err) {
    return toErrorResponse(err);
  }
}
