-- Sprint 3: engagement review, approval and workflow management (PostgreSQL).
--
-- Mirrors prisma/migrations-sqlite/20261125000000_review_request_and_comments:
-- two additive tables, no existing column altered. Rollback is a DROP of the
-- two tables.

CREATE TABLE "ReviewRequest" (
    "id" TEXT NOT NULL,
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
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3),
    "priority" TEXT,
    "reviewInstructions" TEXT,
    "decisionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ReviewRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ReviewRequest_organizationId_status_idx" ON "ReviewRequest"("organizationId", "status");
CREATE INDEX "ReviewRequest_engagementId_status_idx" ON "ReviewRequest"("engagementId", "status");
CREATE INDEX "ReviewRequest_artifactType_status_idx" ON "ReviewRequest"("artifactType", "status");
CREATE INDEX "ReviewRequest_submittedById_idx" ON "ReviewRequest"("submittedById");
CREATE INDEX "ReviewRequest_assignedReviewerId_status_idx" ON "ReviewRequest"("assignedReviewerId", "status");

CREATE TABLE "ReviewComment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "engagementId" TEXT NOT NULL,
    "reviewRequestId" TEXT NOT NULL,
    "authorId" TEXT,
    "text" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'OTHER',
    "severity" TEXT,
    "artifactReference" TEXT,
    "sectionReference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolutionMetadata" TEXT,
    "isResolved" BOOLEAN NOT NULL DEFAULT false,
    "originalText" TEXT,
    "originalCreatedAt" TIMESTAMP(3),
    "authorRoleAtComment" TEXT,
    "createdAtOrg" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReviewComment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ReviewComment_engagementId_createdAt_idx" ON "ReviewComment"("engagementId", "createdAt");
CREATE INDEX "ReviewComment_reviewRequestId_createdAt_idx" ON "ReviewComment"("reviewRequestId", "createdAt");
CREATE INDEX "ReviewComment_authorId_idx" ON "ReviewComment"("authorId");
CREATE INDEX "ReviewComment_category_idx" ON "ReviewComment"("category");

ALTER TABLE "ReviewRequest" ADD CONSTRAINT "ReviewRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReviewRequest" ADD CONSTRAINT "ReviewRequest_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReviewRequest" ADD CONSTRAINT "ReviewRequest_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ReviewComment" ADD CONSTRAINT "ReviewComment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReviewComment" ADD CONSTRAINT "ReviewComment_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReviewComment" ADD CONSTRAINT "ReviewComment_reviewRequestId_fkey" FOREIGN KEY ("reviewRequestId") REFERENCES "ReviewRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReviewComment" ADD CONSTRAINT "ReviewComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
