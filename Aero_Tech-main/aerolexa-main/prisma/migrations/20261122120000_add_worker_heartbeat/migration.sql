-- OPS-07: standalone worker liveness. One row per worker process, refreshed on
-- a heartbeat; preflight and /api/health treat a stale lastSeenAt as "no worker".
CREATE TABLE "WorkerHeartbeat" (
    "id" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'job-worker',
    "version" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "stoppedAt" TIMESTAMP(3),
    CONSTRAINT "WorkerHeartbeat_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WorkerHeartbeat_role_lastSeenAt_idx" ON "WorkerHeartbeat"("role", "lastSeenAt");
