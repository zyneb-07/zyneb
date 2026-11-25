-- Sprint 3: engagement review, approval and workflow management.
--
-- Two additive tables. Nothing existing is altered, so the migration is
-- backward compatible and rollback is a simple DROP of the two tables.
--
--   ReviewRequest — one row per internal review of a piece of engagement work.
--   ReviewComment — append-only reviewer comments / corrections tied to it.
--
-- Artifact linkage is deliberately typed: `artifactType` + `artifactId` is
-- validated server-side against the concrete model for every supported type
-- (workingPaper | deliverable | complianceFiling | engagementChangeRequest),
-- so an arbitrary id can never be treated as a reviewable artifact.

CREATE TABLE "ReviewRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "engagementId" TEXT NOT NULL,
    "clientId" TEXT,
    "artifactId" TEXT NOT NULL,
    "artifactType" TEXT NOT NULL,
    "versionReference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "submittedById" TEXT,
    "assignedReviewerId" TEXT,
    "assignedPartnerId" TEXT,
    "submittedAt" DATETIME,
    "reviewedAt" DATETIME,
    "decidedAt" DATETIME,
    "dueDate" DATETIME,
    "priority" TEXT,
    "reviewInstructions" TEXT,
    "decisionReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ReviewRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReviewRequest_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReviewRequest_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "ReviewRequest_organizationId_status_idx" ON "ReviewRequest"("organizationId", "status");
CREATE INDEX "ReviewRequest_engagementId_status_idx" ON "ReviewRequest"("engagementId", "status");
CREATE INDEX "ReviewRequest_artifactType_status_idx" ON "ReviewRequest"("artifactType", "status");
CREATE INDEX "ReviewRequest_submittedById_idx" ON "ReviewRequest"("submittedById");
CREATE INDEX "ReviewRequest_assignedReviewerId_status_idx" ON "ReviewRequest"("assignedReviewerId", "status");

CREATE TABLE "ReviewComment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "engagementId" TEXT NOT NULL,
    "reviewRequestId" TEXT NOT NULL,
    "authorId" TEXT,
    "text" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'OTHER',
    "severity" TEXT,
    "artifactReference" TEXT,
    "sectionReference" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" DATETIME,
    "resolutionMetadata" TEXT,
    "isResolved" BOOLEAN NOT NULL DEFAULT false,
    "originalText" TEXT,
    "originalCreatedAt" DATETIME,
    "authorRoleAtComment" TEXT,
    "createdAtOrg" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReviewComment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReviewComment_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReviewComment_reviewRequestId_fkey" FOREIGN KEY ("reviewRequestId") REFERENCES "ReviewRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReviewComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "ReviewComment_engagementId_createdAt_idx" ON "ReviewComment"("engagementId", "createdAt");
CREATE INDEX "ReviewComment_reviewRequestId_createdAt_idx" ON "ReviewComment"("reviewRequestId", "createdAt");
CREATE INDEX "ReviewComment_authorId_idx" ON "ReviewComment"("authorId");
CREATE INDEX "ReviewComment_category_idx" ON "ReviewComment"("category");
