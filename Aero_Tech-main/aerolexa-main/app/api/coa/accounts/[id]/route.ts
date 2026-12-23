import { z } from "zod";

import { ApiError, requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { withTenantDb } from "@/lib/server/tenant-db";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  isActive: z.boolean().optional(),
  isPostable: z.boolean().optional(),
});

async function requireAccount(
  ctx: Awaited<ReturnType<typeof requireAuth>>,
  organizationId: string,
  id: string,
) {
  const account = await withTenantDb(ctx, (db) =>
    db.account.findFirst({ where: { id, organizationId }, select: { id: true } }),
  );
  if (!account) throw new ApiError(404, "NOT_FOUND", "Account not found in this organization.");
  return account;
}

/** PATCH /api/coa/accounts/[id] — rename or archive an account. */
export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth();
    const organizationId = ctx.organization?.id;
    if (!organizationId) throw new ApiError(400, "NO_ORGANIZATION", "Select an organization first.");
    const { id } = await props.params;
    await requireAccount(ctx, organizationId, id);

    const parsed = patchSchema.safeParse(await readJsonBody<unknown>(request));
    if (!parsed.success) return toErrorResponse(parsed.error);
    const input = parsed.data;

    const updated = await withTenantDb(ctx, (db) =>
      db.account.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.isPostable !== undefined ? { isPostable: input.isPostable } : {}),
        },
      }),
    );
    return ok({
      account: {
        ...updated,
        openingBalance: Number(updated.openingBalance),
        currentBalance: Number(updated.currentBalance),
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** DELETE /api/coa/accounts/[id] — remove an account with no dependent rows. */
export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth();
    const organizationId = ctx.organization?.id;
    if (!organizationId) throw new ApiError(400, "NO_ORGANIZATION", "Select an organization first.");
    const { id } = await props.params;
    await requireAccount(ctx, organizationId, id);

    try {
      await withTenantDb(ctx, (db) => db.account.delete({ where: { id } }));
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === "P2003" || code === "P2014") {
        throw new ApiError(
          409,
          "ACCOUNT_IN_USE",
          "This account is referenced by other records. Archive it with isActive=false instead of deleting it.",
        );
      }
      throw err;
    }
    return ok({ deleted: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
