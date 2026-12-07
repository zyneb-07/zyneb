import { z } from "zod";

import { requireAuth } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { ok, toErrorResponse } from "@/lib/server/api";
import { errorReportScope, fingerprint, redact, toReport } from "@/lib/server/error-tracking";
import { log, currentRequestId } from "@/lib/server/logger";

export const dynamic = "force-dynamic";

/** Caps mirror lib/server/error-tracking.ts so both write paths store the same shape. */
const MAX_NAME = 200;
const MAX_MESSAGE = 500;
const MAX_STACK = 8_000;
const MAX_PATH = 200;

/**
 * Accepted request body.
 *
 * `workspaceId` and `userId` are still ACCEPTED for wire compatibility but are
 * never read: attribution comes from the authenticated session (see POST). An
 * earlier version trusted them, which let a caller file a report against another
 * tenant and let a caller-supplied fingerprint target another tenant's row.
 */
const reportSchema = z
  .object({
    name: z.string().optional(),
    message: z.string().optional(),
    stack: z.string().optional(),
    path: z.string().optional(),
    requestId: z.string().optional(),
    userId: z.string().optional(),
    workspaceId: z.string().optional(),
    severity: z.enum(["critical", "high", "medium", "low"]).optional(),
    category: z.string().optional(),
    tags: z.array(z.string()).optional(),
    timestamp: z.number().optional(),
  })
  .passthrough();

/** POST: Capture an application error (redacted, fingerprinted). */
export async function POST(request: Request) {
  try {
    const ctx = await requireAuth();
    const body = await request.json();

    const parsed = reportSchema.safeParse(body);
    const base = parsed.success
      ? {
          // Never accept a client fingerprint: it is the grouping/upsert key, so
          // a forged one would let a caller collide with another tenant's row.
          fingerprint: fingerprint(parsed.data.name ?? "Error", parsed.data.stack ?? ""),
          name: redact(parsed.data.name ?? "Error").slice(0, MAX_NAME),
          // Client-supplied text is redacted here too. Previously only the
          // server-side `toReport` branch redacted, so a browser could store an
          // email address, token or URL query straight into the table.
          message: redact(parsed.data.message ?? "").slice(0, MAX_MESSAGE),
          stack: redact(parsed.data.stack ?? "").slice(0, MAX_STACK),
          // The query string is stripped: /apps/<shareToken> and /embed/<token>
          // are capabilities, not paths.
          path: (parsed.data.path ?? "").split("?")[0]!.slice(0, MAX_PATH),
          requestId: parsed.data.requestId?.slice(0, 64),
          userId: ctx.user.id,
          workspaceId: ctx.workspace.id,
        }
      : toReport(body.err, {
          path: body.path,
          requestId: currentRequestId() ?? undefined,
          userId: ctx.user.id,
          workspaceId: ctx.workspace.id,
        });

    // De-duplicate by fingerprint. The unique index is instance-wide, so the
    // row may belong to another tenant.
    const existing = await prisma.errorReport.findFirst({
      where: { fingerprint: base.fingerprint },
    });

    const now = new Date();

    if (existing) {
      // Only the owning workspace may mutate the row. Without this guard, one
      // tenant's repeat error incremented another tenant's count and cleared
      // their `resolvedAt`, silently re-opening triaged incidents.
      if (existing.workspaceId === ctx.workspace.id) {
        await prisma.errorReport.update({
          where: { id: existing.id },
          data: {
            lastSeenAt: now,
            count: existing.count + 1,
            resolvedAt: null, // reset unless manually resolved via admin UI
          },
        });
      }
    } else {
      await prisma.errorReport.create({
        data: {
          ...base,
          firstSeenAt: now,
          lastSeenAt: now,
          count: 1,
          resolvedAt: null,
          // `tags` is a JSON string column with no default; write the empty set.
          tags: "[]",
        },
      });
    }

    log.info("error: captured", {
      fingerprint: base.fingerprint,
      count: existing && existing.workspaceId === ctx.workspace.id ? existing.count + 1 : 1,
    });

    return ok({ fingerprint: base.fingerprint });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** GET: List fingerprinted errors with optional filtering. */
export async function GET(request: Request) {
  try {
    const ctx = await requireAuth();

    const { searchParams } = new URL(request.url);
    const cursor = searchParams.get("cursor") ?? undefined;
    const limit = Math.min(
      Number(searchParams.get("limit") ?? "50"),
      200,
    );
    const resolved = searchParams.get("resolved") === "true";
    const severity = searchParams.get("severity") as "critical" | "high" | "medium" | "low" | undefined;
    const category = searchParams.get("category") ?? undefined;
    const tag = searchParams.get("tag") ?? undefined;

    const where = {
      resolvedAt: resolved ? { not: null } : null,
      // ErrorReport is intentionally instance-wide operational data (it must
      // survive workspace deletion), so an instance operator sees every row.
      // Everyone else sees only reports filed by their own workspace — the
      // endpoint previously returned all tenants' paths, messages and user ids
      // to any signed-in caller. The rule lives in errorReportScope() so it is
      // unit-tested rather than re-stated here.
      ...errorReportScope(ctx),
      ...(severity && { severity }),
      ...(category && { category }),
      ...(tag && { tags: { contains: tag } }),
    };

    const total = await prisma.errorReport.count({ where });

    const all = await prisma.errorReport.findMany({
      where,
      orderBy: { lastSeenAt: "desc" },
      take: limit + 1,
      skip: cursor ? 1 : 0,
    });

    const hasMore = all.length > limit;
    const page = all.slice(0, limit);
    const nextCursor = hasMore ? page[page.length - 1]?.fingerprint : undefined;

    return ok({
      reports: page.map((r) => ({
        fingerprint: r.fingerprint,
        name: r.name,
        message: r.message,
        stack: r.stack,
        path: r.path,
        requestId: r.requestId,
        userId: r.userId,
        workspaceId: r.workspaceId,
        severity: r.severity,
        category: r.category,
        tags: r.tags,
        firstSeenAt: r.firstSeenAt,
        lastSeenAt: r.lastSeenAt,
        count: r.count,
        resolvedAt: r.resolvedAt,
      })),
      total,
      nextCursor,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
