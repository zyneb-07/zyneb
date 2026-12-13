-- P5.0 document lifecycle: audit trail, version management, retention controls.
-- Additive only: existing uploads keep working with the defaults below.

ALTER TABLE "ClientPortalUpload" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "ClientPortalUpload" ADD COLUMN IF NOT EXISTS "extractedText" TEXT;
ALTER TABLE "ClientPortalUpload" ADD COLUMN IF NOT EXISTS "retentionUntil" TIMESTAMP(3);
ALTER TABLE "ClientPortalUpload" ADD COLUMN IF NOT EXISTS "legalHold" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ClientPortalUpload" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
ALTER TABLE "ClientPortalUpload" ADD COLUMN IF NOT EXISTS "purgedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "ClientPortalUpload_engagementId_retentionUntil_idx"
  ON "ClientPortalUpload"("engagementId", "retentionUntil");
CREATE INDEX IF NOT EXISTS "ClientPortalUpload_engagementId_legalHold_idx"
  ON "ClientPortalUpload"("engagementId", "legalHold");

CREATE TABLE IF NOT EXISTS "DocumentVersion" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "engagementId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "note" TEXT,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DocumentVersion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DocumentVersion_documentId_fkey" FOREIGN KEY ("documentId")
      REFERENCES "ClientPortalUpload"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "DocumentVersion_documentId_version_key"
  ON "DocumentVersion"("documentId", "version");
CREATE INDEX IF NOT EXISTS "DocumentVersion_engagementId_createdAt_idx"
  ON "DocumentVersion"("engagementId", "createdAt");
CREATE INDEX IF NOT EXISTS "DocumentVersion_organizationId_engagementId_idx"
  ON "DocumentVersion"("organizationId", "engagementId");

CREATE TABLE IF NOT EXISTS "DocumentAuditEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "engagementId" TEXT,
    "documentId" TEXT,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "outcome" TEXT NOT NULL DEFAULT 'success',
    "detail" TEXT NOT NULL DEFAULT '{}',
    "contentHash" TEXT,
    "previousHash" TEXT,
    "entryHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DocumentAuditEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "DocumentAuditEvent_organizationId_engagementId_createdAt_idx"
  ON "DocumentAuditEvent"("organizationId", "engagementId", "createdAt");
CREATE INDEX IF NOT EXISTS "DocumentAuditEvent_documentId_createdAt_idx"
  ON "DocumentAuditEvent"("documentId", "createdAt");
CREATE INDEX IF NOT EXISTS "DocumentAuditEvent_action_createdAt_idx"
  ON "DocumentAuditEvent"("action", "createdAt");
