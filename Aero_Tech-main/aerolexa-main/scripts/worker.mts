/**
 * Standalone job worker.
 *
 *   npm run worker
 *
 * Run this as its own process (one or more replicas) with the SAME
 * DATABASE_URL as the web app, and set JOB_WORKER_ENABLED=false on the web
 * replicas. That separation is what stops one firm's bulk filing burst from
 * starving another firm's scheduled reports.
 *
 * Reliability contract (OPS-07):
 *   - a durable heartbeat row lets preflight/health prove a worker exists;
 *   - SIGTERM stops claiming new jobs and waits for the in-flight batch;
 *   - the process keeps itself alive with a referenced timer.
 */

import "dotenv/config";

import { prisma } from "../lib/db";
import { startDocumentWorker, stopDocumentWorkerAsync } from "../lib/server/document-worker";
import { startJobWorker, stopJobWorkerAsync } from "../lib/server/job-worker";
import { startMailOutboxWorker, stopMailOutboxWorker } from "../lib/server/mail-outbox";
import { maybeStartScheduler } from "../lib/server/scheduler";
import { startWorkerHeartbeat } from "../lib/server/worker-heartbeat";

const HEARTBEAT_MS = 60_000;

process.stdout.write(
  [
    "[worker] starting standalone job worker",
    `[worker] database: ${(process.env.DATABASE_URL ?? "").split("@").pop() ?? "unset"}`,
    `[worker] scheduler: ${process.env.SCHEDULER_ENABLED === "true" ? "on" : "off"}`,
    "",
  ].join("\n"),
);

startJobWorker();
startDocumentWorker();
startMailOutboxWorker();
maybeStartScheduler();

const stopHeartbeat = await startWorkerHeartbeat("job-worker");

const heartbeat = setInterval(() => {
  process.stdout.write(`[worker] alive at ${new Date().toISOString()}\n`);
}, HEARTBEAT_MS);

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  process.stdout.write(`[worker] ${signal} received — draining the in-flight batch\n`);
  clearInterval(heartbeat);
  stopMailOutboxWorker();
  // Stop claiming, finish the current batch, then mark the heartbeat stopped.
  await Promise.allSettled([stopJobWorkerAsync(), stopDocumentWorkerAsync()]);
  await stopHeartbeat().catch(() => undefined);
  await prisma.$disconnect().catch(() => undefined);
  process.stdout.write("[worker] graceful shutdown complete\n");
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
