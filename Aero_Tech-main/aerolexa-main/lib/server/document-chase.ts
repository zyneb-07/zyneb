/**
 * Automatic document-request chase.
 *
 * The manual "remind" action records one chase. This module closes the
 * "no automatic chase" gap: on the scheduler tick it finds open requests that
 * are due soon or overdue, have a client email, and were not reminded inside
 * the configured interval — then records a chase for each (which also sends
 * the reminder email through the normal mail path).
 *
 * Selection is pure and tested; delivery is isolated per request so one bad
 * address never stops the batch.
 */

// TENANCY_GLOBAL_MARKER: tenancy-audit: global-operator - due document chases are a deployment-wide scheduled aggregate
import { prisma } from "@/lib/db";
import { serverEnv } from "@/lib/env";

import { recordReminder } from "./document-requests";

const DAY_MS = 86_400_000;

export interface ChaseCandidate {
  id: string;
  workspaceId: string | null;
  status: string;
  dueDate: string;
  clientEmail: string | null;
  lastRemindedAt: Date | null;
}

export interface ChaseOptions {
  /** ISO yyyy-mm-dd "today". */
  today: string;
  lookaheadDays: number;
  minIntervalDays: number;
  batch: number;
  /** Actual clock for the min-interval comparison; defaults to today's UTC start. */
  nowMs?: number;
}

/** Select the open requests that deserve a chase today. Pure and deterministic. */
export function selectRequestsForChase<T extends ChaseCandidate>(
  requests: T[],
  options: ChaseOptions,
): T[] {
  const todayMs = Date.parse(`${options.today}T00:00:00Z`);
  if (!Number.isFinite(todayMs)) return [];
  const nowMs = options.nowMs ?? todayMs;
  const horizonMs = todayMs + Math.max(0, options.lookaheadDays) * DAY_MS;
  const minIntervalMs = Math.max(1, options.minIntervalDays) * DAY_MS;

  return requests
    .filter((request) => request.status === "requested")
    .filter((request) => Boolean(request.workspaceId) && Boolean(request.clientEmail?.trim()))
    .filter((request) => {
      const dueMs = Date.parse(`${request.dueDate}T00:00:00Z`);
      return Number.isFinite(dueMs) && dueMs <= horizonMs;
    })
    .filter(
      (request) =>
        !request.lastRemindedAt || nowMs - request.lastRemindedAt.getTime() >= minIntervalMs,
    )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, options.batch));
}

export interface ChaseRunResult {
  candidates: number;
  chased: number;
  failed: number;
}

/** Run one chase pass. Called from the scheduler tick (isolated by caller). */
export async function runDueDocumentChases(
  now: Date = new Date(),
  deps: { record?: typeof recordReminder } = {},
): Promise<ChaseRunResult> {
  const env = serverEnv();
  if (!env.DOCUMENT_CHASE_ENABLED) return { candidates: 0, chased: 0, failed: 0 };

  const today = now.toISOString().slice(0, 10);
  const horizon = new Date(now.getTime() + env.DOCUMENT_CHASE_LOOKAHEAD_DAYS * DAY_MS)
    .toISOString()
    .slice(0, 10);

  const rows = await prisma.clientDocumentRequest.findMany({
    where: {
      status: "requested",
      clientEmail: { not: null },
      dueDate: { lte: horizon },
    },
    select: {
      id: true,
      workspaceId: true,
      status: true,
      dueDate: true,
      clientEmail: true,
      lastRemindedAt: true,
    },
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    take: 200,
  });

  const candidates = selectRequestsForChase(rows, {
    today,
    lookaheadDays: env.DOCUMENT_CHASE_LOOKAHEAD_DAYS,
    minIntervalDays: env.DOCUMENT_CHASE_INTERVAL_DAYS,
    batch: env.DOCUMENT_CHASE_BATCH,
    nowMs: now.getTime(),
  });

  const record = deps.record ?? recordReminder;
  let chased = 0;
  let failed = 0;
  for (const request of candidates) {
    if (!request.workspaceId) continue;
    try {
      await record(request.workspaceId, request.id);
      chased += 1;
    } catch {
      failed += 1;
    }
  }

  return { candidates: candidates.length, chased, failed };
}
