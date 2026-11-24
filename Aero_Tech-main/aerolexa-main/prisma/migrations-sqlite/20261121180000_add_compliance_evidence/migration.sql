-- Structured, hash-chained evidence for regulated actions (e-invoicing, DSC,
-- filing and audit exports). Kept separate from free-text notes so an auditor
-- can query actor, provider, environment and hashes directly.
CREATE TABLE "ComplianceEvidence" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT,
    "workspaceId" TEXT,
    "bookId" TEXT,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "referenceKind" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "responseHash" TEXT,
    "previousHash" TEXT,
    "artifacts" JSON,
    "verification" JSON,
    "occurredAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "ComplianceEvidence_organizationId_occurredAt_idx" ON "ComplianceEvidence"("organizationId", "occurredAt");
CREATE INDEX "ComplianceEvidence_workspaceId_occurredAt_idx" ON "ComplianceEvidence"("workspaceId", "occurredAt");
CREATE INDEX "ComplianceEvidence_bookId_occurredAt_idx" ON "ComplianceEvidence"("bookId", "occurredAt");
CREATE INDEX "ComplianceEvidence_action_occurredAt_idx" ON "ComplianceEvidence"("action", "occurredAt");
