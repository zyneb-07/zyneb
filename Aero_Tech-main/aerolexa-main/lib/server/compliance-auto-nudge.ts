/**
 * Automatic compliance-date nudges.
 *
 * The scheduler runs this once per tick. For every active engagement with an
 * active client portal account it builds the statutory calendar, removes tasks
 * the firm has marked filed or waived, and queues one reminder digest per
 * portal email when an open obligation is overdue or inside the lookahead
 * window. A mail-outbox row in the last interval suppresses a repeat.
 *
 * TENANCY_GLOBAL_MARKER: tenancy-audit: global-operator - the scheduler scans
 * active engagements across tenants and groups outbox writes by organizationId.
 */

import { prisma } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { buildClientComplianceCalendar } from "@/lib/engine/compliance-calendar";

import {
  activeNudgeRecipients,
  buildNudgeDigest,
  defaultProfileSeed,
  nudgeDedupeCutoff,
  parseProfileSeed,
} from "./compliance-nudges";
import { enqueueMail } from "./mail-outbox";

export interface ComplianceNudgeRunResult {
  engagements: number;
  queued: number;
  skipped: number;
  failed: number;
}

/** Run one automatic nudge pass. Called from the scheduler tick (isolated by caller). */
export async function runDueComplianceNudges(
  now: Date = new Date(),
  deps: { enqueue?: typeof enqueueMail } = {},
): Promise<ComplianceNudgeRunResult> {
  const env = serverEnv();
  if (!env.COMPLIANCE_NUDGE_ENABLED) {
    return { engagements: 0, queued: 0, skipped: 0, failed: 0 };
  }

  const today = now.toISOString().slice(0, 10);
  const cutoff = nudgeDedupeCutoff(now, env.COMPLIANCE_NUDGE_INTERVAL_DAYS);

  const engagements = await prisma.engagement.findMany({
    where: {
      status: { not: "ARCHIVED" },
      portalAccounts: { some: { revokedAt: null } },
    },
    select: {
      id: true,
      organizationId: true,
      name: true,
      gstin: true,
      organization: { select: { name: true } },
      complianceProfile: { select: { profile: true } },
      complianceStatuses: { select: { taskId: true, status: true } },
      portalAccounts: { where: { revokedAt: null }, select: { email: true, revokedAt: true } },
    },
    orderBy: { id: "asc" },
    take: env.COMPLIANCE_NUDGE_BATCH,
  });

  const enqueue = deps.enqueue ?? enqueueMail;
  let queued = 0;
  let skipped = 0;
  let failed = 0;

  for (const engagement of engagements) {
    const recipients = activeNudgeRecipients(engagement.portalAccounts);
    if (recipients.length === 0) continue;

    const seed =
      parseProfileSeed(engagement.complianceProfile?.profile) ??
      defaultProfileSeed(today, engagement.gstin);

    let tasks;
    try {
      tasks = buildClientComplianceCalendar({
        ...seed,
        clientId: engagement.id,
        clientName: engagement.name,
      });
    } catch {
      // A malformed stored FY must not stop the whole run.
      tasks = buildClientComplianceCalendar({
        ...defaultProfileSeed(today, engagement.gstin),
        clientId: engagement.id,
        clientName: engagement.name,
      });
    }

    const closed = new Set(
      engagement.complianceStatuses
        .filter((row) => row.status === "filed" || row.status === "waived")
        .map((row) => row.taskId),
    );
    const digest = buildNudgeDigest({
      firmName: engagement.organization.name || "Your CA firm",
      clientName: engagement.name,
      tasks: tasks.filter((task) => !closed.has(task.id)),
      today,
      horizonDays: env.COMPLIANCE_NUDGE_LOOKAHEAD_DAYS,
    });
    if (!digest) {
      skipped += 1;
      continue;
    }

    for (const to of recipients) {
      try {
        const recent = await prisma.mailOutbox.findFirst({
          where: {
            organizationId: engagement.organizationId,
            toAddress: to,
            subject: { contains: "compliance date" },
            createdAt: { gte: cutoff },
          },
          select: { id: true },
        });
        if (recent) {
          skipped += 1;
          continue;
        }
        await enqueue({
          organizationId: engagement.organizationId,
          to,
          subject: digest.subject,
          text: digest.text,
        });
        queued += 1;
      } catch {
        failed += 1;
      }
    }
  }

  return { engagements: engagements.length, queued, skipped, failed };
}
