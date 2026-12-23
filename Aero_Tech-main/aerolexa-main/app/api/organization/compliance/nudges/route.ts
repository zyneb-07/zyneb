import { z } from "zod";

import { requireAuth } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { buildClientComplianceCalendar } from "@/lib/engine/compliance-calendar";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import {
  defaultProfileSeed,
  parseProfileSeed,
  queueComplianceNudge,
} from "@/lib/server/compliance-nudges";
import { requireEngagementRole } from "@/lib/server/engagement";
import { withTenantDb } from "@/lib/server/tenant-db";

/**
 * tenancy-audit: global-operator — compliance nudge API.
 * This is a deployment-wide aggregate rather than a per-tenant query.
 */

export const dynamic = "force-dynamic";

const schema = z.object({
  engagementId: z.string().min(1),
  to: z.string().trim().email(),
  horizonDays: z.number().int().min(0).max(90).optional(),
});

/**
 * POST — queue one compliance nudge for a client.
 *
 * The digest lists only obligations the firm has not already recorded as filed
 * or waived. It goes through the durable outbox, so a failed send is retried by
 * the worker rather than silently dropped.
 */
export async function POST(request: Request) {
  try {
    const ctx = await requireAuth();
    const body = schema.parse(await readJsonBody<unknown>(request));
    const { engagement } = await requireEngagementRole(ctx, body.engagementId, "ASSISTANT");const detail = await withTenantDb(ctx, (_db) =>
    prisma.engagement.findUnique({
      where: { id: engagement.id },
      select: { name: true, gstin: true, organizationId: true },
    }),
  );
    if (!detail) throw new Error("Engagement disappeared while preparing the reminder.");

    const today = new Date().toISOString().slice(0, 10);
    const stored = await withTenantDb(ctx, (_db) =>
      prisma.clientComplianceProfile.findUnique({
        where: { engagementId: engagement.id },
        select: { profile: true },
      }),
  );
    const seed = parseProfileSeed(stored?.profile) ?? defaultProfileSeed(today, detail.gstin);

    const tasks = buildClientComplianceCalendar({
      ...seed,
      clientId: engagement.id,
      clientName: detail.name,
    });
    const statuses = await withTenantDb(ctx, (_db) =>
      prisma.clientComplianceStatus.findMany({
        where: { engagementId: engagement.id },
        select: { taskId: true, status: true },
      }),
  );
    const closed = new Set(
      statuses.filter((row) => row.status === "filed" || row.status === "waived").map((row) => row.taskId),
    );

    const result = await queueComplianceNudge({
      organizationId: detail.organizationId,
      to: body.to,
      firmName: ctx.organization?.name ?? "Your CA firm",
      clientName: detail.name,
      tasks: tasks.filter((task) => !closed.has(task.id)),
      today,
      horizonDays: body.horizonDays,
    });

    return ok({
      ...result,
      summary: result.queued
        ? `Queued a ${result.taskCount}-date reminder for ${detail.name}. The outbox worker delivers and retries it.`
        : "Nothing is overdue or due within the horizon, so no reminder was queued.",
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
