-- Shared practice exception record, SQLite dialect.
CREATE TABLE "PracticeException" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "engagementId" TEXT,
    "source" TEXT NOT NULL,
    "sourceRef" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL DEFAULT 0,
    "severity" TEXT NOT NULL DEFAULT 'warning',
    "status" TEXT NOT NULL DEFAULT 'open',
    "ownerId" TEXT,
    "ownerName" TEXT,
    "dueDate" TEXT,
    "evidence" TEXT NOT NULL DEFAULT '[]',
    "resolutionNote" TEXT,
    "resolvedAt" DATETIME,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PracticeException_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PracticeException_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PracticeException_organizationId_source_sourceRef_key"
    ON "PracticeException"("organizationId", "source", "sourceRef");
CREATE INDEX "PracticeException_organizationId_status_severity_idx"
    ON "PracticeException"("organizationId", "status", "severity");
CREATE INDEX "PracticeException_organizationId_dueDate_idx"
    ON "PracticeException"("organizationId", "dueDate");
CREATE INDEX "PracticeException_organizationId_ownerId_idx"
    ON "PracticeException"("organizationId", "ownerId");
CREATE INDEX "PracticeException_engagementId_status_idx"
    ON "PracticeException"("engagementId", "status");
CREATE INDEX "PracticeException_createdById_idx"
    ON "PracticeException"("createdById");

CREATE TABLE "PracticeExceptionEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "exceptionId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PracticeExceptionEvent_exceptionId_fkey" FOREIGN KEY ("exceptionId") REFERENCES "PracticeException" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PracticeExceptionEvent_exceptionId_createdAt_idx"
    ON "PracticeExceptionEvent"("exceptionId", "createdAt");
CREATE INDEX "PracticeExceptionEvent_organizationId_createdAt_idx"
    ON "PracticeExceptionEvent"("organizationId", "createdAt");
CREATE INDEX "PracticeExceptionEvent_actorId_idx"
    ON "PracticeExceptionEvent"("actorId");
