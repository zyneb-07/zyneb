/**
 * Standalone worker liveness (OPS-07).
 *
 * The web replicas run with JOB_WORKER_ENABLED=false, so a process-local flag
 * cannot answer "is anything draining the queue?". A worker upserts one row per
 * process (`role:hostname:pid`) every 15 s; preflight, /api/health and /metrics
 * read the newest row and treat an old `lastSeenAt` as "no worker".
 *
 * The heartbeat is intentionally best-effort: a transient database error must
 * never kill the worker that is doing the actual work.
 */

import os from "node:os";

import { prisma } from "@/lib/db";

export const WORKER_HEARTBEAT_INTERVAL_MS = 15_000;
export const DEFAULT_WORKER_STALE_SECONDS = 180;

export interface WorkerHeartbeatPosture {
  workerId: string;
  role: string;
  startedAt: string | null;
  lastSeenAt: string | null;
  ageSeconds: number | null;
  stale: boolean;
  staleAfterSeconds: number;
  summary: string;
}

export function workerIdentity(role = "job-worker", env: Record<string, string | undefined> = process.env): string {
  return env.WORKER_ID?.trim() || `${role}:${os.hostname()}:${process.pid}`;
}

export function workerStaleSeconds(env: Record<string, string | undefined> = process.env): number {
  const value = Number(env.WORKER_HEARTBEAT_STALE_SECONDS);
  return Number.isInteger(value) && value >= 30 ? value : DEFAULT_WORKER_STALE_SECONDS;
}

/**
 * Start refreshing this process's heartbeat. Returns an idempotent stop
 * function that marks the row stopped (so a deliberate shutdown is not
 * mistaken for a crash).
 */
export async function startWorkerHeartbeat(role = "job-worker"): Promise<() => Promise<void>> {
  const id = workerIdentity(role);
  const startedAt = new Date();
  const version = process.env.APP_VERSION ?? null;

  const beat = async (stopped: boolean): Promise<void> => {
    try {
      await prisma.workerHeartbeat.upsert({
        where: { id },
        create: {
          id,
          workerId: id,
          role,
          version,
          startedAt,
          lastSeenAt: new Date(),
          stoppedAt: stopped ? new Date() : null,
        },
        update: { lastSeenAt: new Date(), version, ...(stopped ? { stoppedAt: new Date() } : {}) },
      });
    } catch {
      // Never take the worker down because liveness reporting failed.
    }
  };

  await beat(false);
  const timer = setInterval(() => void beat(false), WORKER_HEARTBEAT_INTERVAL_MS);
  timer.unref?.();

  let stopped = false;
  return async () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    await beat(true);
  };
}

/** Newest heartbeat for a role, with a stale verdict. */
export async function readWorkerHeartbeat(
  role = "job-worker",
  now: Date = new Date(),
  env: Record<string, string | undefined> = process.env,
): Promise<WorkerHeartbeatPosture | null> {
  try {
    const row = await prisma.workerHeartbeat.findFirst({
      where: { role },
      orderBy: { lastSeenAt: "desc" },
    });
    if (!row) return null;
    const ageSeconds = Math.max(0, Math.floor((now.getTime() - row.lastSeenAt.getTime()) / 1000));
    const staleAfterSeconds = workerStaleSeconds(env);
    const stale = ageSeconds > staleAfterSeconds;
    return {
      workerId: row.workerId,
      role: row.role,
      startedAt: row.startedAt.toISOString(),
      lastSeenAt: row.lastSeenAt.toISOString(),
      ageSeconds,
      stale,
      staleAfterSeconds,
      summary: stale
        ? `The newest ${role} heartbeat is ${ageSeconds}s old (stale after ${staleAfterSeconds}s) — no worker is draining the queue.`
        : `The ${role} heartbeat is ${ageSeconds}s old.`,
    };
  } catch {
    return null;
  }
}
