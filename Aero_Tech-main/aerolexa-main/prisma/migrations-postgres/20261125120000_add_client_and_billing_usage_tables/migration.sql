-- Backfill (PostgreSQL): models used by the application whose tables no
-- migration created. Mirrors the SQLite backfill migration.

CREATE TABLE "Client" (
    "id" TEXT NOT NULL,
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
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Client_organizationId_status_idx" ON "Client"("organizationId", "status");
CREATE INDEX "Client_organizationId_financialYear_idx" ON "Client"("organizationId", "financialYear");
CREATE INDEX "Client_organizationId_name_idx" ON "Client"("organizationId", "name");

CREATE TABLE "SubscriptionTransition" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "fromStatus" TEXT NOT NULL,
    "toStatus" TEXT NOT NULL,
    "actor" TEXT NOT NULL DEFAULT 'system',
    "reason" TEXT,
    "prorationAmount" INTEGER,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SubscriptionTransition_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SubscriptionTransition_workspaceId_createdAt_idx" ON "SubscriptionTransition"("workspaceId", "createdAt");

CREATE TABLE "UsageMetric" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "metricName" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "periodStart" TEXT NOT NULL,
    "periodEnd" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UsageMetric_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "UsageMetric_workspaceId_metricName_sourceId_idx" ON "UsageMetric"("workspaceId", "metricName", "sourceId");

ALTER TABLE "Client" ADD CONSTRAINT "Client_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
