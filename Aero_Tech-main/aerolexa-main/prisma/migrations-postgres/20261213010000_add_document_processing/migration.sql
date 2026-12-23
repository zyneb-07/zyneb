-- P5.0 P3 optimization: background document processing.
-- Additive only: existing uploads keep working with the defaults below.

ALTER TABLE "ClientPortalUpload" ADD COLUMN IF NOT EXISTS "processingStatus" TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE "ClientPortalUpload" ADD COLUMN IF NOT EXISTS "processingAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ClientPortalUpload" ADD COLUMN IF NOT EXISTS "processingError" TEXT;
ALTER TABLE "ClientPortalUpload" ADD COLUMN IF NOT EXISTS "processedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "ClientPortalUpload_engagementId_processingStatus_idx"
  ON "ClientPortalUpload"("engagementId", "processingStatus");

CREATE TABLE IF NOT EXISTS "DocumentJob" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "engagementId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'extract-text',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "lastError" TEXT,
    "finishedAt" TIMESTAMP(3),
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DocumentJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "DocumentJob_idempotencyKey_key" ON "DocumentJob"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "DocumentJob_status_runAt_idx" ON "DocumentJob"("status", "runAt");
CREATE INDEX IF NOT EXISTS "DocumentJob_engagementId_status_idx" ON "DocumentJob"("engagementId", "status");
CREATE INDEX IF NOT EXISTS "DocumentJob_documentId_idx" ON "DocumentJob"("documentId");
