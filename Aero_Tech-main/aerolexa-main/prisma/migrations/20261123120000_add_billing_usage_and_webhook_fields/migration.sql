-- Metered billing ledger + generic connector webhook idempotency fields.
-- Both are referenced by lib/server/billing.ts, lib/server/revenue-analytics.ts
-- and lib/engine/webhook/verifier.ts; the schema now declares them too.

-- Generic webhook verifier: provider event id scoped to a tenant.
ALTER TABLE "WebhookEvent" ADD COLUMN "eventId" TEXT;
ALTER TABLE "WebhookEvent" ADD COLUMN "tenantId" TEXT;
ALTER TABLE "WebhookEvent" ADD COLUMN "processed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "WebhookEvent" ADD COLUMN "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX "WebhookEvent_provider_eventId_tenantId_key"
  ON "WebhookEvent"("provider", "eventId", "tenantId");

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

CREATE INDEX "SubscriptionTransition_workspaceId_createdAt_idx"
  ON "SubscriptionTransition"("workspaceId", "createdAt");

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

CREATE INDEX "UsageMetric_workspaceId_metricName_sourceId_idx"
  ON "UsageMetric"("workspaceId", "metricName", "sourceId");
