-- Backfill: models used by the application whose tables no migration created.
--
-- `Client` (firm client master), `SubscriptionTransition` (billing audit trail)
-- and `UsageMetric` (metering) were declared in schema.prisma and queried by
-- the app, but no migration ever issued CREATE TABLE, so a freshly migrated
-- database died with P2021. This migration only adds the missing tables.

CREATE TABLE "Client" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tradeName" TEXT,
    "businessType" TEXT NOT NULL,
    "primaryContactPerson" TEXT,
    "email" TEXT,
    "phoneNumber" TEXT,
    "address" TEXT,
    "state" TEXT,
    "country" TEXT DEFAULT 'IN',
    "clientReference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "financialYear" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Client_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "Client_organizationId_status_idx" ON "Client"("organizationId", "status");
CREATE INDEX "Client_organizationId_financialYear_idx" ON "Client"("organizationId", "financialYear");
CREATE INDEX "Client_organizationId_name_idx" ON "Client"("organizationId", "name");

CREATE TABLE "SubscriptionTransition" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "fromStatus" TEXT NOT NULL,
    "toStatus" TEXT NOT NULL,
    "actor" TEXT NOT NULL DEFAULT 'system',
    "reason" TEXT,
    "prorationAmount" INTEGER,
    "timestamp" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "SubscriptionTransition_workspaceId_createdAt_idx" ON "SubscriptionTransition"("workspaceId", "createdAt");

CREATE TABLE "UsageMetric" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "metricName" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "periodStart" TEXT NOT NULL,
    "periodEnd" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE INDEX "UsageMetric_workspaceId_metricName_sourceId_idx" ON "UsageMetric"("workspaceId", "metricName", "sourceId");
