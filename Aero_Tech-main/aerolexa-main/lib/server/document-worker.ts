/**
 * Document-processing worker bootstrap.
 *
 * Starts the drain loop for `DocumentJob` (text extraction and re-index).
 * Enabled by the same `JOB_WORKER_ENABLED=true` flag as the main durable
 * queue, so a deployment that runs a standalone worker gets document
 * processing on that process, and a single-replica deployment gets it in the
 * web process. The interval is unref'd so it never holds the process open.
 */

import { drainDocumentJobs } from "@/lib/server/document-jobs";

const DRAIN_INTERVAL_MS = 30_000;

let timer: NodeJS.Timeout | null = null;
let drainInFlight = false;
let stopping = false;
let currentDrain: Promise<void> | null = null;
let lastTickAt: number | null = null;
let lastSummary: { recovered: number; claimed: number; done: number; retried: number; dead: number } | null = null;
let lastError: string | null = null;

async function drainTick(): Promise<void> {
  if (stopping || drainInFlight) return;
  drainInFlight = true;
  currentDrain = (async () => {
    try {
      lastTickAt = Date.now();
      lastSummary = await drainDocumentJobs();
      lastError = null;
    } catch (err) {
      lastError = err instanceof Error ? err.message : "unknown document queue error";
    } finally {
      drainInFlight = false;
      currentDrain = null;
    }
  })();
  await currentDrain;
}

/** Start only when JOB_WORKER_ENABLED=true (called by instrumentation). */
export function maybeStartDocumentWorker(): void {
  if (process.env.JOB_WORKER_ENABLED !== "true") return;
  startDocumentWorker();
}

/** Start the drain loop unconditionally. Idempotent. */
export function startDocumentWorker(): void {
  if (timer) return;
  stopping = false;
  timer = setInterval(() => {
    void drainTick();
  }, DRAIN_INTERVAL_MS);
  timer.unref?.();
  void drainTick();
}

export function stopDocumentWorker(): void {
  stopping = true;
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

/** Stop claiming, then wait for the in-flight batch to finish. */
export async function stopDocumentWorkerAsync(): Promise<void> {
  stopDocumentWorker();
  if (currentDrain) await currentDrain;
}

export function getDocumentWorkerStatus(): {
  enabled: boolean;
  running: boolean;
  stopping: boolean;
  lastTickAt: number | null;
  lastSummary: { recovered: number; claimed: number; done: number; retried: number; dead: number } | null;
  lastError: string | null;
} {
  return {
    enabled: process.env.JOB_WORKER_ENABLED === "true" && !stopping,
    running: drainInFlight,
    stopping,
    lastTickAt,
    lastSummary,
    lastError,
  };
}
