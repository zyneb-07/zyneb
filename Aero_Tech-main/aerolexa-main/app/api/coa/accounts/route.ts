import { z } from "zod";

import { ApiError, requireAuth } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { withTenantDb } from "@/lib/server/tenant-db";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  code: z.string().trim().min(1).max(32),
  name: z.string().trim().min(1).max(200),
  classification: z.string().trim().min(1).max(40),
  normalBalance: z.enum(["DEBIT", "CREDIT"]),
  groupId: z.string().trim().min(1).optional(),
  parentId: z.string().trim().min(1).optional(),
  isPostable: z.boolean().optional(),
  openingBalance: z.number().finite().optional(),
});

/**
 * GET /api/coa/accounts?classification=…&kind=…&isActive=…&isPostable=…&search=…&page=…&limit=…
 *
 * Lists organization accounts for the chart-of-accounts management page.
 */
export async function GET(request: Request) {
  try {
    const ctx = await requireAuth();
    const organizationId = ctx.organization?.id;
    if (!organizationId) {
      throw new ApiError(400, "NO_ORGANIZATION", "Select an organization to view its chart of accounts.");
    }

    const url = new URL(request.url);
    const classification = url.searchParams.get("classification")?.trim() || "";
    const kind = url.searchParams.get("kind")?.trim() || "";
    const isActiveRaw = url.searchParams.get("isActive");
    const isPostableRaw = url.searchParams.get("isPostable");
    const search = url.searchParams.get("search")?.trim() || "";
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? "20") || 20));

    const isActive = isActiveRaw === "true" ? true : isActiveRaw === "false" ? false : undefined;
    const isPostable = isPostableRaw === "true" ? true : isPostableRaw === "false" ? false : undefined;

    const where = {
      organizationId,
      ...(classification ? { classification: classification.toUpperCase() } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
      ...(isPostable !== undefined ? { isPostable } : {}),
      ...(kind ? { group: { kind: kind.toUpperCase() } } : {}),
      ...(search
        ? { OR: [{ name: { contains: search } }, { code: { contains: search } }] }
        : {}),
    };

    const result = await withTenantDb(ctx, async (db) => {
      const total = await db.account.count({ where });
      const rows = await db.account.findMany({
        where,
        include: { group: { select: { id: true, name: true, kind: true, classification: true } } },
        orderBy: [{ code: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
      });
      return { total, rows };
    });

    return ok({
      accounts: result.rows.map((account) => ({
        ...account,
        openingBalance: Number(account.openingBalance),
        currentBalance: Number(account.currentBalance),
      })),
      total: result.total,
      page,
      limit,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** POST /api/coa/accounts — create an account in the organization's chart. */
export async function POST(request: Request) {
  try {
    const ctx = await requireAuth();
    const organizationId = ctx.organization?.id;
    if (!organizationId) {
      throw new ApiError(400, "NO_ORGANIZATION", "Select an organization to add a chart-of-accounts entry.");
    }
    const parsed = createSchema.safeParse(await readJsonBody<unknown>(request));
    if (!parsed.success) return toErrorResponse(parsed.error);
    const input = parsed.data;

    const created = await withTenantDb(ctx, async (db) => {
      let groupId = input.groupId;
      if (groupId) {
        const group = await db.accountGroup.findFirst({
          where: { id: groupId, organizationId },
          select: { id: true },
        });
        if (!group) throw new ApiError(404, "NOT_FOUND", "Account group not found in this organization.");
      } else {
        const fallback = await db.accountGroup.findFirst({
          where: { organizationId, classification: input.classification.toUpperCase(), isActive: true },
          orderBy: [{ isPostable: "asc" }, { code: "asc" }],
          select: { id: true },
        });
        if (!fallback) {
          throw new ApiError(
            400,
            "GROUP_REQUIRED",
            "Create an account group for this classification first, or pass groupId.",
          );
        }
        groupId = fallback.id;
      }

      if (input.parentId) {
        const parent = await db.account.findFirst({
          where: { id: input.parentId, organizationId },
          select: { id: true },
        });
        if (!parent) throw new ApiError(404, "NOT_FOUND", "Parent account not found in this organization.");
      }

      const duplicate = await db.account.findFirst({
        where: { organizationId, code: input.code },
        select: { id: true },
      });
      if (duplicate) {
        throw new ApiError(409, "DUPLICATE_CODE", `An account with code ${input.code} already exists.`);
      }

      return db.account.create({
        data: {
          organizationId,
          groupId,
          code: input.code,
          name: input.name,
          parentId: input.parentId ?? null,
          classification: input.classification.toUpperCase(),
          normalBalance: input.normalBalance,
          isPostable: input.isPostable ?? true,
          openingBalance: input.openingBalance ?? 0,
        },
      });
    });

    return ok(
      {
        account: {
          ...created,
          openingBalance: Number(created.openingBalance),
          currentBalance: Number(created.currentBalance),
        },
      },
      { status: 201 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
