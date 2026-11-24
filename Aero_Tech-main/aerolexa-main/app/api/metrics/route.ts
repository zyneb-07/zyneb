import { queueHealth } from "@/lib/server/queue-health";
import { readWorkerHeartbeat } from "@/lib/server/worker-heartbeat";

export const dynamic = "force-dynamic";

/**
 * Prometheus text exposition for the durable queue and standalone worker
 * (OPS-07). Intended for an internal scrape (NetworkPolicy / private ingress);
 * when METRICS_TOKEN is set the caller must present it as a bearer token.
 *
 * No tenant data and no secrets are exposed — counts, ages and worker identity.
 */
export async function GET(request: Request) {
  const token = (process.env.METRICS_TOKEN ?? "").trim();
  if (token) {
    const header = request.headers.get("authorization") ?? "";
    if (header !== `Bearer ${token}`) {
      return new Response("Unauthorized\n", { status: 401 });
    }
  }

  const [queue, worker] = await Promise.all([queueHealth(), readWorkerHeartbeat("job-worker")]);
  const lines: string[] = [];

  const metric = (name: string, help: string, type: "gauge" | "counter", value: number, labels?: string) => {
    lines.push(
      `# HELP ${name} ${help}`,
      `# TYPE ${name} ${type}`,
      `${name}${labels ?? ""} ${Number.isFinite(value) ? value : 0}`,
    );
  };

  metric("ledgerly_queue_pending", "Jobs waiting to run.", "gauge", queue.pending);
  metric("ledgerly_queue_running", "Jobs currently leased by a worker.", "gauge", queue.running);
  metric("ledgerly_queue_done", "Jobs completed.", "counter", queue.done);
  metric("ledgerly_queue_dead", "Jobs parked in the dead-letter state.", "gauge", queue.dead);
  metric(
    "ledgerly_queue_oldest_pending_seconds",
    "Age of the oldest pending job, or 0 when the queue is empty.",
    "gauge",
    (queue.oldestPendingAgeMs ?? 0) / 1000,
  );
  metric("ledgerly_queue_available", "1 when queue counts were read, 0 otherwise.", "gauge", queue.available ? 1 : 0);
  metric(
    "ledgerly_worker_configured",
    "1 when JOB_WORKER_ENABLED is true on this process.",
    "gauge",
    process.env.JOB_WORKER_ENABLED === "true" ? 1 : 0,
  );
  metric(
    "ledgerly_worker_heartbeat_age_seconds",
    "Age of the newest standalone worker heartbeat.",
    "gauge",
    worker?.ageSeconds ?? -1,
  );
  metric(
    "ledgerly_worker_stale",
    "1 when no fresh worker heartbeat exists.",
    "gauge",
    worker === null || worker.stale ? 1 : 0,
  );

  // Alert hints as comments so the alert rules stay discoverable next to the metric.
  lines.push(
    "# ALERT: ledgerly_worker_stale == 1 for 5m → page: no worker is draining the queue.",
    "# ALERT: ledgerly_queue_dead > 0 → replay after fixing the cause (audited).",
    "# ALERT: ledgerly_queue_oldest_pending_seconds > 3600 → workers are too slow or stopped.",
  );

  return new Response(`${lines.join("\n")}\n`, {
    status: 200,
    headers: { "content-type": "text/plain; version=0.0.4; charset=utf-8", "cache-control": "no-store" },
  });
}
