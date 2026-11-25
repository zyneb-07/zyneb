-- OPS-07: standalone worker liveness (SQLite development profile).
CREATE TABLE "WorkerHeartbeat" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workerId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'job-worker',
    "version" TEXT,
    "startedAt" DATETIME NOT NULL,
    "lastSeenAt" DATETIME NOT NULL,
    "stoppedAt" DATETIME
);

CREATE INDEX "WorkerHeartbeat_role_lastSeenAt_idx" ON "WorkerHeartbeat"("role", "lastSeenAt");
