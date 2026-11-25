/**
 * Engagement review, approval and workflow management (Phase 6, Sprint 3).
 *
 * The lifecycle a CA firm actually runs:
 *
 *   prepared work → submitted for review → review in progress
 *     → corrections requested → resubmitted → approved
 *     (or rejected / withdrawn), recorded in the engagement history.
 *
 * Design constraints honoured here:
 *
 *  1. ONE workflow model. Status changes only happen through validated
 *     transitions — never a free-form PATCH of `status`.
 *  2. ARTIFACT LINKAGE IS TYPED. `artifactType` + `artifactId` is resolved
 *     against the concrete model (WorkingPaper, EngagementDeliverableVersion,
 *     ComplianceFilingRun, EngagementChangeRequest) and the row must belong to
 *     the same organization AND engagement. An arbitrary id is never accepted.
 *  3. VERSION INTEGRITY. Submission captures an immutable version reference.
 *     Approval re-checks that the artifact has not moved on; a stale approval
 *     is refused instead of silently blessing a newer version.
 *  4. SEPARATION OF DUTIES. A preparer cannot review or approve their own
 *     submission. Approvers need partner/manager standing.
 *  5. TENANT ISOLATION via lib/server/engagement.ts — a review in another firm
 *     is a 404, never a 403.
 *  6. HISTORY reuses the append-only, hash-chained engagement ledger
 *     (lib/server/governance.ts) — no competing audit system.
 *  7. NOTIFICATIONS reuse the existing in-app Notification table, deduplicated
 *     and never carrying financial detail.
 */

// TENANCY_GLOBAL_MARKER: tenancy-audit: global-operator - review workflow spans one firm's engagements
import { ApiError, forbiddenError, notFoundError, type AuthContext } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { parseJson } from "@/lib/json";
import {
  canManageAccess,
  canPrepareWork,
  canReview,
  canSignOff,
  normalizePracticeRole,
  practiceRoleLabel,
  requireEngagementRole,
  type EngagementRow,
  type PracticeRole,
} from "@/lib/server/engagement";
import { appendLedgerEntry, type ChangeLogEntryView, changeLogRowToView } from "@/lib/server/governance";
import { enqueueMail } from "@/lib/server/mail-outbox";
import {
  canTransition,
  DECIDED_STATUSES,
  OPEN_STATUSES,
  reviewPermissions,
  REVIEW_ARTIFACT_TYPES,
  REVIEW_COMMENT_CATEGORIES,
  REVIEW_COMMENT_SEVERITIES,
  REVIEW_STATUSES,
  type ReviewArtifactType,
  type ReviewCommentCategory,
  type ReviewCommentSeverity,
  type ReviewPermissions,
  type ReviewStatus,
} from "@/lib/server/review-workflow";
import { withTenantDb } from "@/lib/server/tenant-db";

// ---------------------------------------------------------------------------
// Status model
// ---------------------------------------------------------------------------

// Status model, transition table and permission policy live in a DB-free
// module so the state machine can be unit-tested directly.

export * from "@/lib/server/review-workflow";

// ---------------------------------------------------------------------------
// View types
// ---------------------------------------------------------------------------

export interface ReviewRequestView {
  id: string;
  organizationId: string;
  engagementId: string;
  clientId: string | null;
  artifactId: string;
  artifactType: ReviewArtifactType;
  versionReference: string | null;
  status: ReviewStatus;
  submittedById: string | null;
  assignedReviewerId: string | null;
  assignedPartnerId: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  decidedAt: string | null;
  dueDate: string | null;
  priority: string | null;
  reviewInstructions: string | null;
  decisionReason: string | null;
  createdAt: string;
  updatedAt: string;
  /** True when the artifact has changed since submission. */
  stale: boolean;
}

export interface ReviewCommentView {
  id: string;
  organizationId: string;
  engagementId: string;
  reviewRequestId: string;
  authorId: string | null;
  authorName: string | null;
  text: string;
  category: ReviewCommentCategory;
  severity: ReviewCommentSeverity | null;
  artifactReference: string | null;
  sectionReference: string | null;
  createdAt: string;
  resolvedAt: string | null;
  isResolved: boolean;
  resolutionMetadata: Record<string, unknown> | null;
  authorRoleAtComment: PracticeRole | null;
}

type ReviewRow = {
  id: string;
  organizationId: string;
  engagementId: string;
  clientId: string | null;
  artifactId: string;
  artifactType: string;
  versionReference: string | null;
  status: string;
  submittedById: string | null;
  assignedReviewerId: string | null;
  assignedPartnerId: string | null;
  submittedAt: Date | null;
  reviewedAt: Date | null;
  decidedAt: Date | null;
  dueDate: Date | null;
  priority: string | null;
  reviewInstructions: string | null;
  decisionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function toStatus(value: string): ReviewStatus {
  return (REVIEW_STATUSES as readonly string[]).includes(value) ? (value as ReviewStatus) : "DRAFT";
}

function toArtifactType(value: string): ReviewArtifactType {
  return (REVIEW_ARTIFACT_TYPES as readonly string[]).includes(value)
    ? (value as ReviewArtifactType)
    : "workingPaper";
}

function reviewRowToView(row: ReviewRow, stale = false): ReviewRequestView {
  return {
    id: row.id,
    organizationId: row.organizationId,
    engagementId: row.engagementId,
    clientId: row.clientId,
    artifactId: row.artifactId,
    artifactType: toArtifactType(row.artifactType),
    versionReference: row.versionReference,
    status: toStatus(row.status),
    submittedById: row.submittedById,
    assignedReviewerId: row.assignedReviewerId,
    assignedPartnerId: row.assignedPartnerId,
    submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    priority: row.priority,
    reviewInstructions: row.reviewInstructions,
    decisionReason: row.decisionReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    stale,
  };
}

type CommentRow = {
  id: string;
  organizationId: string;
  engagementId: string;
  reviewRequestId: string;
  authorId: string | null;
  text: string;
  category: string;
  severity: string | null;
  artifactReference: string | null;
  sectionReference: string | null;
  createdAt: Date;
  resolvedAt: Date | null;
  isResolved: boolean;
  resolutionMetadata: string | null;
  authorRoleAtComment: string | null;
};

function commentRowToView(row: CommentRow, authorName: string | null = null): ReviewCommentView {
  return {
    id: row.id,
    organizationId: row.organizationId,
    engagementId: row.engagementId,
    reviewRequestId: row.reviewRequestId,
    authorId: row.authorId,
    authorName,
    text: row.text,
    category: (REVIEW_COMMENT_CATEGORIES as readonly string[]).includes(row.category)
      ? (row.category as ReviewCommentCategory)
      : "OTHER",
    severity: (REVIEW_COMMENT_SEVERITIES as readonly string[]).includes(row.severity ?? "")
      ? (row.severity as ReviewCommentSeverity)
      : null,
    artifactReference: row.artifactReference,
    sectionReference: row.sectionReference,
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    isResolved: row.isResolved,
    resolutionMetadata: row.resolutionMetadata ? parseJson<Record<string, unknown> | null>(row.resolutionMetadata, null) : null,
    authorRoleAtComment: normalizePracticeRole(row.authorRoleAtComment),
  };
}

// ---------------------------------------------------------------------------
// Artifact resolution + version integrity
// ---------------------------------------------------------------------------

interface ResolvedArtifact {
  /** Current immutable version reference for the artifact. */
  versionReference: string;
  /** Human label for audit/notification text (never financial detail). */
  label: string;
  /** A short state note used to validate eligibility. */
  state: string;
}

/**
 * Resolve `artifactType` + `artifactId` to a concrete row in the SAME
 * organization and engagement, and compute its current version reference.
 *
 * This is the security boundary that stops a caller from attaching an arbitrary
 * record id to a review. Unknown types are rejected outright.
 */
async function resolveArtifact(
  organizationId: string,
  engagementId: string,
  artifactType: string,
  artifactId: string,
): Promise<ResolvedArtifact> {
  const type = artifactType as ReviewArtifactType;
  if (!REVIEW_ARTIFACT_TYPES.includes(type)) {
    throw new ApiError(400, "VALIDATION", `Unsupported artifact type “${artifactType}”.`);
  }

  if (type === "workingPaper") {
    const wp = await prisma.workingPaper.findFirst({
      where: { id: artifactId, organizationId, engagementId },
      select: { indexRef: true, title: true, version: true, contentHash: true, status: true },
    });
    if (!wp) throw notFoundError("The working paper to review was not found on this engagement.");
    return {
      versionReference: `v${wp.version}:${wp.contentHash ?? "none"}`,
      label: `Working paper ${wp.indexRef} — ${wp.title}`,
      state: wp.status,
    };
  }

  if (type === "deliverable") {
    const dv = await prisma.engagementDeliverableVersion.findFirst({
      where: { id: artifactId, organizationId, engagementId },
      select: { formatCode: true, revision: true, variant: true, bodyHash: true, status: true },
    });
    if (!dv) throw notFoundError("The deliverable to review was not found on this engagement.");
    return {
      versionReference: `r${dv.revision}:${dv.variant}:${dv.bodyHash ?? "none"}`,
      label: `Deliverable ${dv.formatCode} (revision ${dv.revision}, ${dv.variant})`,
      state: dv.status,
    };
  }

  if (type === "complianceFiling") {
    const run = await prisma.complianceFilingRun.findFirst({
      where: { id: artifactId, organizationId, engagementId },
      select: { taskId: true, title: true, stage: true, proofDigest: true },
    });
    if (!run) throw notFoundError("The filing run to review was not found on this engagement.");
    return {
      versionReference: `${run.stage}:${run.proofDigest ?? "none"}`,
      label: `Filing ${run.taskId} — ${run.title}`,
      state: run.stage,
    };
  }

  // engagementChangeRequest
  const cr = await prisma.engagementChangeRequest.findFirst({
    where: { id: artifactId, organizationId, engagementId },
    select: { title: true, state: true, updatedAt: true },
  });
  if (!cr) throw notFoundError("The change request to review was not found on this engagement.");
  return {
    versionReference: `${cr.state}:${cr.updatedAt.toISOString()}`,
    label: `Change request — ${cr.title}`,
    state: cr.state,
  };
}

/** Has the artifact moved on since the review captured its version? */
async function isArtifactStale(
  organizationId: string,
  engagementId: string,
  artifactType: string,
  artifactId: string,
  capturedVersion: string | null,
): Promise<boolean> {
  if (!capturedVersion) return false;
  try {
    const current = await resolveArtifact(organizationId, engagementId, artifactType, artifactId);
    return current.versionReference !== capturedVersion;
  } catch {
    // Artifact deleted/unavailable — treat as stale so an approval cannot ride
    // on a version nobody can verify.
    return true;
  }
}

// ---------------------------------------------------------------------------
// Notifications (in-app, deduplicated, no financial detail)
// ---------------------------------------------------------------------------

const NOTIFICATION_TYPE = "review";

/**
 * Create an in-app notification for a user, skipping duplicates already
 * delivered for the same review + event within the last day. Never includes
 * client financial data — only the artifact label and the action.
 *
 * Email goes through the existing durable MailOutbox (enqueue now, a worker
 * delivers), so an SMTP outage cannot fail a workflow action and a retry sends
 * exactly what was approved. Delivery is best-effort and idempotent with the
 * in-app dedupe above.
 */
async function notify(
  userId: string | null | undefined,
  title: string,
  message: string,
  dedupeKey: string,
): Promise<void> {
  if (!userId) return;
  try {
    const recent = await prisma.notification.findFirst({
      where: {
        userId,
        type: NOTIFICATION_TYPE,
        title,
        message: { contains: dedupeKey },
        createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      },
      select: { id: true },
    });
    if (recent) return;
    await prisma.notification.create({
      data: { userId, type: NOTIFICATION_TYPE, title, message: `${message} · ${dedupeKey}` },
    });

    const recipient = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (recipient?.email) {
      await enqueueMail({
        to: recipient.email,
        subject: title.slice(0, 200),
        text: `${message}\n\nOpen the review workspace to act on this request. Reference: ${dedupeKey}`,
      });
    }
  } catch {
    // Notification delivery must never fail the workflow action itself.
  }
}

// ---------------------------------------------------------------------------
// Core helpers
// ---------------------------------------------------------------------------

async function loadReview(
  organizationId: string,
  engagementId: string,
  reviewId: string,
): Promise<ReviewRow> {
  const row = await prisma.reviewRequest.findFirst({
    where: { id: reviewId, organizationId, engagementId },
  });
  if (!row) throw notFoundError("Review request not found.");
  return row;
}

function assertTransition(from: string, to: ReviewStatus): void {
  if (!canTransition(toStatus(from), to)) {
    throw new ApiError(
      409,
      "INVALID_STATE",
      `A review in ${from} cannot move to ${to}.`,
    );
  }
}

/** Assert the caller may act, returning their role + the resolved review. */
async function authorize(
  ctx: AuthContext,
  engagementId: string,
  reviewId: string,
  min: PracticeRole = "ASSISTANT",
): Promise<{ role: PracticeRole; engagement: EngagementRow; review: ReviewRow }> {
  const { role, engagement } = await requireEngagementRole(ctx, engagementId, min);
  const review = await loadReview(engagement.organizationId, engagement.id, reviewId);
  return { role, engagement, review };
}

/** Separation of duties: the submitter is never the reviewer/approver. */
function assertNotSelf(ctx: AuthContext, review: ReviewRow, action: string): void {
  if (review.submittedById && review.submittedById === ctx.user.id) {
    throw forbiddenError(`You cannot ${action} your own submission. Another reviewer must handle it.`);
  }
}

// ---------------------------------------------------------------------------
// Create / submit
// ---------------------------------------------------------------------------

export interface CreateReviewInput {
  artifactType: ReviewArtifactType;
  artifactId: string;
  clientId?: string | null;
  dueDate?: string | null;
  priority?: "HIGH" | "MEDIUM" | "LOW" | null;
  reviewInstructions?: string | null;
  assignedReviewerId?: string | null;
  /** Submit immediately instead of leaving the request in DRAFT. */
  submit?: boolean;
}

/**
 * Create a review request for a piece of engagement work.
 *
 * Validation: the artifact must exist on this engagement, belong to this firm,
 * and an active review for the same artifact must not already be open
 * (duplicate submissions are refused).
 */
export async function createReviewRequest(
  ctx: AuthContext,
  engagementId: string,
  input: CreateReviewInput,
): Promise<ReviewRequestView> {
  const { role, engagement } = await requireEngagementRole(ctx, engagementId, "ASSISTANT");
  if (!canPrepareWork(role)) throw forbiddenError("Auditors cannot submit work for review.");

  const artifact = await resolveArtifact(
    engagement.organizationId,
    engagement.id,
    input.artifactType,
    input.artifactId,
  );

  // Reject a duplicate OPEN review for the same artifact.
  const existing = await prisma.reviewRequest.findFirst({
    where: {
      organizationId: engagement.organizationId,
      engagementId: engagement.id,
      artifactType: input.artifactType,
      artifactId: input.artifactId,
      status: { in: OPEN_STATUSES },
    },
    select: { id: true },
  });
  if (existing) {
    throw new ApiError(409, "DUPLICATE_REVIEW", "This work already has an open review request.");
  }

  if (input.assignedReviewerId) {
    await assertEligibleReviewer(ctx, engagement, input.assignedReviewerId);
  }

  const submitNow = input.submit === true;
  const status: ReviewStatus = submitNow ? "SUBMITTED_FOR_REVIEW" : "DRAFT";

  const row = await prisma.reviewRequest.create({
    data: {
      organizationId: engagement.organizationId,
      engagementId: engagement.id,
      clientId: input.clientId ?? null,
      artifactId: input.artifactId,
      artifactType: input.artifactType,
      versionReference: artifact.versionReference,
      status,
      submittedById: submitNow ? ctx.user.id : null,
      assignedReviewerId: input.assignedReviewerId ?? null,
      submittedAt: submitNow ? new Date() : null,
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
      priority: input.priority ?? null,
      reviewInstructions: input.reviewInstructions?.trim() || null,
    },
  });

  await appendLedgerEntry(ctx, engagement, role, {
    action: submitNow ? "REVIEW_SUBMITTED" : "REVIEW_CREATED",
    targetType: "reviewRequest",
    targetId: row.id,
    summary: `${submitNow ? "Submitted for review" : "Review drafted"}: ${artifact.label}`,
    meta: {
      artifactType: input.artifactType,
      artifactId: input.artifactId,
      versionReference: artifact.versionReference,
      dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    },
  });

  if (submitNow) {
    await notify(
      input.assignedReviewerId,
      "A review is waiting for you",
      `${artifact.label} was submitted for review.`,
      `review:${row.id}:submitted`,
    );
  }

  return reviewRowToView(row);
}

/**
 * A reviewer must (a) be a member of this firm and (b) actually hold reviewer
 * standing on THIS engagement. Firm membership alone is not enough.
 */
async function assertEligibleReviewer(
  ctx: AuthContext,
  engagement: EngagementRow,
  userId: string,
): Promise<void> {
  const member = await withTenantDb(ctx, (db) =>
    db.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: engagement.organizationId, userId } },
      select: { role: true },
    }),
  );
  if (!member) throw new ApiError(400, "VALIDATION", "That user is not a member of this firm.");

  const assignment = await withTenantDb(ctx, (db) =>
    db.engagementMember.findUnique({
      where: { engagementId_userId: { engagementId: engagement.id, userId } },
      select: { practiceRole: true },
    }),
  );
  const role = normalizePracticeRole(assignment?.practiceRole);
  const effective: PracticeRole =
    role ??
    (member.role === "OWNER"
      ? "PARTNER"
      : member.role === "ADMIN"
        ? "MANAGER"
        : member.role === "AUDITOR"
          ? "AUDITOR"
          : "ASSISTANT");
  if (!canReview(effective)) {
    throw new ApiError(400, "VALIDATION", "That user does not hold review authority on this engagement.");
  }
}

/** Submit a DRAFT review. Captures the current immutable version reference. */
export async function submitReview(
  ctx: AuthContext,
  engagementId: string,
  reviewId: string,
  input?: { reviewInstructions?: string | null; assignedReviewerId?: string | null; dueDate?: string | null },
): Promise<ReviewRequestView> {
  const { role, engagement, review } = await authorize(ctx, engagementId, reviewId, "ASSISTANT");
  if (!canPrepareWork(role)) throw forbiddenError("Auditors cannot submit work for review.");
  assertTransition(review.status, "SUBMITTED_FOR_REVIEW");

  const artifact = await resolveArtifact(
    engagement.organizationId,
    engagement.id,
    review.artifactType,
    review.artifactId,
  );

  const assignedReviewerId = input?.assignedReviewerId ?? review.assignedReviewerId;
  if (assignedReviewerId) await assertEligibleReviewer(ctx, engagement, assignedReviewerId);

  const row = await prisma.reviewRequest.update({
    where: { id: review.id },
    data: {
      status: "SUBMITTED_FOR_REVIEW",
      submittedById: ctx.user.id,
      submittedAt: new Date(),
      versionReference: artifact.versionReference,
      assignedReviewerId: assignedReviewerId ?? null,
      reviewInstructions: input?.reviewInstructions?.trim() ?? review.reviewInstructions,
      dueDate: input?.dueDate ? new Date(input.dueDate) : review.dueDate,
    },
  });

  await appendLedgerEntry(ctx, engagement, role, {
    action: "REVIEW_SUBMITTED",
    targetType: "reviewRequest",
    targetId: row.id,
    summary: `Submitted for review: ${artifact.label}`,
    meta: { versionReference: artifact.versionReference, assignedReviewerId },
  });

  await notify(
    assignedReviewerId,
    "A review is waiting for you",
    `${artifact.label} was submitted for review.`,
    `review:${row.id}:submitted`,
  );

  return reviewRowToView(row);
}

// ---------------------------------------------------------------------------
// Reviewer actions
// ---------------------------------------------------------------------------

/** SUBMITTED_FOR_REVIEW | RESUBMITTED → REVIEW_IN_PROGRESS. */
export async function startReview(
  ctx: AuthContext,
  engagementId: string,
  reviewId: string,
): Promise<ReviewRequestView> {
  const { role, engagement, review } = await authorize(ctx, engagementId, reviewId, "REVIEWER");
  if (!canReview(role)) throw forbiddenError("You cannot review work on this engagement.");
  assertNotSelf(ctx, review, "review");
  assertTransition(review.status, "REVIEW_IN_PROGRESS");

  const row = await prisma.reviewRequest.update({
    where: { id: review.id },
    data: {
      status: "REVIEW_IN_PROGRESS",
      reviewedAt: new Date(),
      assignedReviewerId: review.assignedReviewerId ?? ctx.user.id,
    },
  });

  await appendLedgerEntry(ctx, engagement, role, {
    action: "REVIEW_STARTED",
    targetType: "reviewRequest",
    targetId: row.id,
    summary: `Review started by ${practiceRoleLabel(role)}`,
    meta: { reviewerRole: role },
  });

  return reviewRowToView(row);
}

export interface AddCommentInput {
  text: string;
  category?: ReviewCommentCategory;
  severity?: ReviewCommentSeverity | null;
  artifactReference?: string | null;
  sectionReference?: string | null;
}

/** Add a reviewer comment / correction request. */
export async function addReviewComment(
  ctx: AuthContext,
  engagementId: string,
  reviewId: string,
  input: AddCommentInput,
): Promise<ReviewCommentView> {
  const { role, engagement, review } = await authorize(ctx, engagementId, reviewId, "REVIEWER");
  if (!canReview(role)) throw forbiddenError("Only a reviewer can comment on this review.");
  assertNotSelf(ctx, review, "comment on");

  const text = (input.text ?? "").trim();
  if (text.length < 2) throw new ApiError(400, "VALIDATION", "A comment needs some text.");

  const row = await prisma.reviewComment.create({
    data: {
      organizationId: engagement.organizationId,
      engagementId: engagement.id,
      reviewRequestId: review.id,
      authorId: ctx.user.id,
      text,
      category: input.category ?? "OTHER",
      severity: input.severity ?? null,
      artifactReference: input.artifactReference ?? null,
      sectionReference: input.sectionReference ?? null,
      authorRoleAtComment: role,
    },
  });

  await appendLedgerEntry(ctx, engagement, role, {
    action: "REVIEW_COMMENT_ADDED",
    targetType: "reviewRequest",
    targetId: review.id,
    summary: `Review comment added (${row.category})`,
    meta: { commentId: row.id, category: row.category, severity: row.severity },
  });

  await notify(
    review.submittedById,
    "New review comment",
    `A reviewer commented on your submission.`,
    `review:${review.id}:comment:${row.id}`,
  );

  return commentRowToView(row, ctx.user.name ?? null);
}

/** Reviewer asks for corrections: REVIEW_IN_PROGRESS → CHANGES_REQUESTED. */
export async function requestChanges(
  ctx: AuthContext,
  engagementId: string,
  reviewId: string,
  reason: string,
): Promise<ReviewRequestView> {
  const { role, engagement, review } = await authorize(ctx, engagementId, reviewId, "REVIEWER");
  if (!canReview(role)) throw forbiddenError("You cannot review work on this engagement.");
  assertNotSelf(ctx, review, "review");
  assertTransition(review.status, "CHANGES_REQUESTED");

  const note = (reason ?? "").trim();
  if (note.length < 3) throw new ApiError(400, "REASON_REQUIRED", "Explain what needs correcting.");

  const row = await prisma.reviewRequest.update({
    where: { id: review.id },
    data: { status: "CHANGES_REQUESTED", decisionReason: note, reviewedAt: review.reviewedAt ?? new Date() },
  });

  await appendLedgerEntry(ctx, engagement, role, {
    action: "REVIEW_CHANGES_REQUESTED",
    targetType: "reviewRequest",
    targetId: row.id,
    summary: `Corrections requested: ${note}`,
    meta: { reason: note, reviewerRole: role },
  });

  await notify(
    review.submittedById,
    "Corrections requested",
    "A reviewer has requested corrections on your submission.",
    `review:${row.id}:changes`,
  );

  return reviewRowToView(row);
}

/**
 * Approve an eligible review. Requires partner/manager standing, an approvable
 * state, no self-approval, and an artifact version that still matches the one
 * submitted. Unresolved HIGH-severity comments block approval.
 */
export async function approveReview(
  ctx: AuthContext,
  engagementId: string,
  reviewId: string,
  note?: string | null,
): Promise<ReviewRequestView> {
  const { role, engagement, review } = await authorize(ctx, engagementId, reviewId, "MANAGER");
  if (!canSignOff(role)) throw forbiddenError("Only a partner or manager can approve this work.");
  assertNotSelf(ctx, review, "approve");
  assertTransition(review.status, "APPROVED");

  // Version integrity: the submitted version must still be the current one.
  const stale = await isArtifactStale(
    engagement.organizationId,
    engagement.id,
    review.artifactType,
    review.artifactId,
    review.versionReference,
  );
  if (stale) {
    throw new ApiError(
      409,
      "STALE_VERSION",
      "The work has changed since it was submitted. It must be resubmitted before it can be approved.",
    );
  }

  // Unresolved HIGH-severity corrections block approval.
  const blocking = await prisma.reviewComment.count({
    where: { reviewRequestId: review.id, isResolved: false, severity: "HIGH" },
  });
  if (blocking > 0) {
    throw new ApiError(
      409,
      "UNRESOLVED_ISSUES",
      `${blocking} high-severity review issue(s) must be resolved before approval.`,
    );
  }

  const decisionNote = note?.trim() || null;
  const row = await prisma.reviewRequest.update({
    where: { id: review.id },
    data: {
      status: "APPROVED",
      assignedPartnerId: review.assignedPartnerId ?? ctx.user.id,
      decidedAt: new Date(),
      decisionReason: decisionNote,
    },
  });

  await appendLedgerEntry(ctx, engagement, role, {
    action: "REVIEW_APPROVED",
    targetType: "reviewRequest",
    targetId: row.id,
    summary: `Approved by ${practiceRoleLabel(role)}`,
    meta: {
      approverRole: role,
      versionReference: review.versionReference,
      decisionNote,
      // Internal workflow approval is NOT a statutory/DSC attestation.
      assurance: "internal-workflow-approval",
    },
  });

  await notify(
    review.submittedById,
    "Work approved",
    "Your submission has been approved.",
    `review:${row.id}:approved`,
  );

  return reviewRowToView(row);
}

/** Reject a submission outright: REVIEW_IN_PROGRESS → REJECTED. */
export async function rejectReview(
  ctx: AuthContext,
  engagementId: string,
  reviewId: string,
  reason: string,
): Promise<ReviewRequestView> {
  const { role, engagement, review } = await authorize(ctx, engagementId, reviewId, "MANAGER");
  if (!canSignOff(role)) throw forbiddenError("Only a partner or manager can reject this work.");
  assertNotSelf(ctx, review, "reject");
  assertTransition(review.status, "REJECTED");

  const note = (reason ?? "").trim();
  if (note.length < 3) throw new ApiError(400, "REASON_REQUIRED", "Give a reason for rejecting the submission.");

  const row = await prisma.reviewRequest.update({
    where: { id: review.id },
    data: { status: "REJECTED", decidedAt: new Date(), decisionReason: note },
  });

  await appendLedgerEntry(ctx, engagement, role, {
    action: "REVIEW_REJECTED",
    targetType: "reviewRequest",
    targetId: row.id,
    summary: `Rejected: ${note}`,
    meta: { reason: note, reviewerRole: role },
  });

  await notify(
    review.submittedById,
    "Work rejected",
    "Your submission was rejected.",
    `review:${row.id}:rejected`,
  );

  return reviewRowToView(row);
}

/** Preparer withdraws: CHANGES_REQUESTED | SUBMITTED_FOR_REVIEW | RESUBMITTED → WITHDRAWN. */
export async function withdrawReview(
  ctx: AuthContext,
  engagementId: string,
  reviewId: string,
  reason?: string | null,
): Promise<ReviewRequestView> {
  const { role, engagement, review } = await authorize(ctx, engagementId, reviewId, "ASSISTANT");
  if (!canPrepareWork(role)) throw forbiddenError("Auditors cannot withdraw a review.");
  assertTransition(review.status, "WITHDRAWN");

  const row = await prisma.reviewRequest.update({
    where: { id: review.id },
    data: { status: "WITHDRAWN", decisionReason: reason?.trim() || review.decisionReason },
  });

  await appendLedgerEntry(ctx, engagement, role, {
    action: "REVIEW_WITHDRAWN",
    targetType: "reviewRequest",
    targetId: row.id,
    summary: "Submission withdrawn",
    meta: { reason: reason?.trim() || null },
  });

  return reviewRowToView(row);
}

/** Retire a decided review: APPROVED | REJECTED | WITHDRAWN → ARCHIVED. */
export async function archiveReview(
  ctx: AuthContext,
  engagementId: string,
  reviewId: string,
): Promise<ReviewRequestView> {
  const { role, engagement, review } = await authorize(ctx, engagementId, reviewId, "MANAGER");
  if (!canSignOff(role)) throw forbiddenError("Only a partner or manager can archive a review.");
  assertTransition(review.status, "ARCHIVED");

  const row = await prisma.reviewRequest.update({ where: { id: review.id }, data: { status: "ARCHIVED" } });

  await appendLedgerEntry(ctx, engagement, role, {
    action: "REVIEW_ARCHIVED",
    targetType: "reviewRequest",
    targetId: row.id,
    summary: "Review archived",
    meta: {},
  });

  return reviewRowToView(row);
}

/** Reopen a decided review for a fresh look (partner/manager only). */
export async function reopenReview(
  ctx: AuthContext,
  engagementId: string,
  reviewId: string,
  reason: string,
): Promise<ReviewRequestView> {
  const { role, engagement, review } = await authorize(ctx, engagementId, reviewId, "MANAGER");
  if (!canSignOff(role)) throw forbiddenError("Only a partner or manager can reopen a review.");
  assertTransition(review.status, "REVIEW_IN_PROGRESS");

  const note = (reason ?? "").trim();
  if (note.length < 3) throw new ApiError(400, "REASON_REQUIRED", "Give a reason for reopening the review.");

  const row = await prisma.reviewRequest.update({
    where: { id: review.id },
    data: { status: "REVIEW_IN_PROGRESS", decidedAt: null, decisionReason: note },
  });

  await appendLedgerEntry(ctx, engagement, role, {
    action: "REVIEW_REOPENED",
    targetType: "reviewRequest",
    targetId: row.id,
    summary: `Review reopened: ${note}`,
    meta: { reason: note, previousStatus: review.status },
  });

  return reviewRowToView(row);
}

/** Preparer resubmits after corrections: CHANGES_REQUESTED → RESUBMITTED. */
export async function resubmitReview(
  ctx: AuthContext,
  engagementId: string,
  reviewId: string,
  input?: { note?: string | null; assignedReviewerId?: string | null },
): Promise<ReviewRequestView> {
  const { role, engagement, review } = await authorize(ctx, engagementId, reviewId, "ASSISTANT");
  if (!canPrepareWork(role)) throw forbiddenError("Auditors cannot resubmit work.");
  assertTransition(review.status, "RESUBMITTED");

  // Re-capture the (possibly revised) artifact version.
  const artifact = await resolveArtifact(
    engagement.organizationId,
    engagement.id,
    review.artifactType,
    review.artifactId,
  );

  const assignedReviewerId = input?.assignedReviewerId ?? review.assignedReviewerId;
  if (assignedReviewerId) await assertEligibleReviewer(ctx, engagement, assignedReviewerId);

  const row = await prisma.reviewRequest.update({
    where: { id: review.id },
    data: {
      status: "RESUBMITTED",
      submittedAt: new Date(),
      versionReference: artifact.versionReference,
      assignedReviewerId: assignedReviewerId ?? null,
      reviewInstructions: input?.note?.trim() ?? review.reviewInstructions,
    },
  });

  await appendLedgerEntry(ctx, engagement, role, {
    action: "REVIEW_RESUBMITTED",
    targetType: "reviewRequest",
    targetId: row.id,
    summary: `Resubmitted for review: ${artifact.label}`,
    meta: { versionReference: artifact.versionReference, note: input?.note?.trim() || null },
  });

  await notify(
    assignedReviewerId,
    "Work resubmitted",
    "Corrected work has been resubmitted for review.",
    `review:${row.id}:resubmitted`,
  );

  return reviewRowToView(row);
}

/** Preparer responds to a comment (does NOT auto-resolve it). */
export async function respondToComment(
  ctx: AuthContext,
  engagementId: string,
  reviewId: string,
  commentId: string,
  text: string,
): Promise<ReviewCommentView> {
  const { role, engagement, review } = await authorize(ctx, engagementId, reviewId, "ASSISTANT");
  if (!canPrepareWork(role)) throw forbiddenError("Auditors cannot respond to review comments.");

  const parent = await prisma.reviewComment.findFirst({
    where: { id: commentId, reviewRequestId: review.id, engagementId: engagement.id },
  });
  if (!parent) throw notFoundError("Review comment not found.");

  const body = (text ?? "").trim();
  if (body.length < 2) throw new ApiError(400, "VALIDATION", "A response needs some text.");

  const row = await prisma.reviewComment.create({
    data: {
      organizationId: engagement.organizationId,
      engagementId: engagement.id,
      reviewRequestId: review.id,
      authorId: ctx.user.id,
      text: body,
      category: "OTHER",
      artifactReference: parent.artifactReference,
      sectionReference: parent.sectionReference,
      authorRoleAtComment: role,
      resolutionMetadata: JSON.stringify({ responseTo: parent.id }),
    },
  });

  await appendLedgerEntry(ctx, engagement, role, {
    action: "REVIEW_RESPONSE_RECORDED",
    targetType: "reviewRequest",
    targetId: review.id,
    summary: "Preparer responded to a review comment",
    meta: { commentId: row.id, responseTo: parent.id },
  });

  await notify(
    parent.authorId,
    "Response to your review comment",
    "The preparer has responded to your comment.",
    `review:${review.id}:response:${row.id}`,
  );

  return commentRowToView(row, ctx.user.name ?? null);
}

/**
 * Reviewer marks a correction as actually addressed. Only a reviewer may
 * resolve, so a preparer reply alone never closes an issue.
 */
export async function resolveComment(
  ctx: AuthContext,
  engagementId: string,
  reviewId: string,
  commentId: string,
  note?: string | null,
): Promise<ReviewCommentView> {
  const { role, engagement, review } = await authorize(ctx, engagementId, reviewId, "REVIEWER");
  if (!canReview(role)) throw forbiddenError("Only a reviewer can resolve a comment.");
  assertNotSelf(ctx, review, "resolve a comment on");

  const existing = await prisma.reviewComment.findFirst({
    where: { id: commentId, reviewRequestId: review.id, engagementId: engagement.id },
  });
  if (!existing) throw notFoundError("Review comment not found.");
  if (existing.isResolved) throw new ApiError(409, "ALREADY_RESOLVED", "This comment is already resolved.");

  const row = await prisma.reviewComment.update({
    where: { id: existing.id },
    data: {
      isResolved: true,
      resolvedAt: new Date(),
      resolutionMetadata: JSON.stringify({ resolvedBy: ctx.user.id, note: note?.trim() || null }),
    },
  });

  await appendLedgerEntry(ctx, engagement, role, {
    action: "REVIEW_CORRECTION_ADDRESSED",
    targetType: "reviewRequest",
    targetId: review.id,
    summary: "Reviewer marked a correction as addressed",
    meta: { commentId: row.id, note: note?.trim() || null },
  });

  return commentRowToView(row);
}

/** Reassign the reviewer with an auditable reason. */
export async function reassignReviewer(
  ctx: AuthContext,
  engagementId: string,
  reviewId: string,
  newReviewerId: string,
  reason: string,
): Promise<ReviewRequestView> {
  const { role, engagement, review } = await authorize(ctx, engagementId, reviewId, "MANAGER");
  if (!canManageAccess(role)) throw forbiddenError("Only a partner or manager can reassign a review.");
  if (DECIDED_STATUSES.includes(toStatus(review.status))) {
    throw new ApiError(409, "INVALID_STATE", "A decided review cannot be reassigned.");
  }
  await assertEligibleReviewer(ctx, engagement, newReviewerId);
  if (newReviewerId === review.submittedById) {
    throw forbiddenError("A review cannot be assigned to the preparer who submitted it.");
  }

  const note = (reason ?? "").trim();
  if (note.length < 3) throw new ApiError(400, "REASON_REQUIRED", "Give a reason for reassigning the review.");

  const row = await prisma.reviewRequest.update({
    where: { id: review.id },
    data: { assignedReviewerId: newReviewerId },
  });

  await appendLedgerEntry(ctx, engagement, role, {
    action: "REVIEW_REASSIGNED",
    targetType: "reviewRequest",
    targetId: row.id,
    summary: `Reviewer reassigned: ${note}`,
    meta: { from: review.assignedReviewerId, to: newReviewerId, reason: note },
  });

  await notify(newReviewerId, "Review assigned to you", "A review has been assigned to you.", `review:${row.id}:assigned`);

  return reviewRowToView(row);
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export interface ReviewQueueFilters {
  status?: string;
  artifactType?: string;
  assignedReviewerId?: string;
  submittedById?: string;
  overdueOnly?: boolean;
  limit?: number;
  offset?: number;
}

/**
 * Reviews for one engagement, with server-side filters and pagination.
 * Caller must hold at least assistant standing on the engagement.
 */
export async function listEngagementReviews(
  ctx: AuthContext,
  engagementId: string,
  filters: ReviewQueueFilters = {},
): Promise<{ reviews: ReviewRequestView[]; total: number; permissionsByReview: Record<string, ReviewPermissions> }> {
  const { role, engagement } = await requireEngagementRole(ctx, engagementId, "ASSISTANT");
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
  const offset = Math.max(filters.offset ?? 0, 0);

  const where = {
    organizationId: engagement.organizationId,
    engagementId: engagement.id,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.artifactType ? { artifactType: filters.artifactType } : {}),
    ...(filters.assignedReviewerId ? { assignedReviewerId: filters.assignedReviewerId } : {}),
    ...(filters.submittedById ? { submittedById: filters.submittedById } : {}),
    ...(filters.overdueOnly
      ? { dueDate: { lt: new Date() }, status: { in: OPEN_STATUSES } }
      : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.reviewRequest.findMany({ where, orderBy: { updatedAt: "desc" }, take: limit, skip: offset }),
    prisma.reviewRequest.count({ where }),
  ]);

  const permissionsByReview: Record<string, ReviewPermissions> = {};
  for (const r of rows) {
    permissionsByReview[r.id] = reviewPermissions(role, r.submittedById === ctx.user.id);
  }

  return { reviews: rows.map((r) => reviewRowToView(r)), total, permissionsByReview };
}

/**
 * Cross-engagement review inbox for the signed-in user within their firm.
 * Shows what they must act on (assigned to them) and what they submitted.
 */
export async function reviewInbox(
  ctx: AuthContext,
  opts: { limit?: number; offset?: number } = {},
): Promise<{
  assignedToMe: ReviewRequestView[];
  submittedByMe: ReviewRequestView[];
  overdue: ReviewRequestView[];
}> {
  if (!ctx.organization) return { assignedToMe: [], submittedByMe: [], overdue: [] };
  const organizationId = ctx.organization.id;
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 200);

  const [assignedToMe, submittedByMe, overdue] = await Promise.all([
    prisma.reviewRequest.findMany({
      where: { organizationId, assignedReviewerId: ctx.user.id, status: { in: OPEN_STATUSES } },
      orderBy: [{ dueDate: "asc" }, { updatedAt: "desc" }],
      take: limit,
    }),
    prisma.reviewRequest.findMany({
      where: { organizationId, submittedById: ctx.user.id, status: { in: OPEN_STATUSES } },
      orderBy: { updatedAt: "desc" },
      take: limit,
    }),
    prisma.reviewRequest.findMany({
      where: { organizationId, assignedReviewerId: ctx.user.id, dueDate: { lt: new Date() }, status: { in: OPEN_STATUSES } },
      orderBy: { dueDate: "asc" },
      take: limit,
    }),
  ]);

  return {
    assignedToMe: assignedToMe.map((r) => reviewRowToView(r)),
    submittedByMe: submittedByMe.map((r) => reviewRowToView(r)),
    overdue: overdue.map((r) => reviewRowToView(r)),
  };
}

/** Full detail for one review: artifact context, comments, history, permissions. */
export async function getReviewDetail(
  ctx: AuthContext,
  engagementId: string,
  reviewId: string,
): Promise<{
  review: ReviewRequestView;
  comments: ReviewCommentView[];
  timeline: ChangeLogEntryView[];
  permissions: ReviewPermissions;
  artifact: { type: ReviewArtifactType; label: string; versionReference: string; state: string } | null;
}> {
  const { role, engagement, review } = await authorize(ctx, engagementId, reviewId, "ASSISTANT");

  const stale = await isArtifactStale(
    engagement.organizationId,
    engagement.id,
    review.artifactType,
    review.artifactId,
    review.versionReference,
  );

  let artifact: { type: ReviewArtifactType; label: string; versionReference: string; state: string } | null = null;
  try {
    const resolved = await resolveArtifact(
      engagement.organizationId,
      engagement.id,
      review.artifactType,
      review.artifactId,
    );
    artifact = {
      type: toArtifactType(review.artifactType),
      label: resolved.label,
      versionReference: resolved.versionReference,
      state: resolved.state,
    };
  } catch {
    artifact = null;
  }

  const commentRows = await prisma.reviewComment.findMany({
    where: { reviewRequestId: review.id, engagementId: engagement.id },
    orderBy: { createdAt: "asc" },
    take: 500,
  });

  const authorIds = Array.from(new Set(commentRows.map((c) => c.authorId).filter((v): v is string => Boolean(v))));
  const users = authorIds.length
    ? await prisma.user.findMany({ where: { id: { in: authorIds } }, select: { id: true, name: true } })
    : [];
  const nameById = new Map(users.map((u) => [u.id, u.name]));

  const timelineRows = await prisma.engagementChangeLog.findMany({
    where: { engagementId: engagement.id, targetType: "reviewRequest", targetId: review.id },
    orderBy: { seq: "asc" },
    take: 500,
  });

  return {
    review: reviewRowToView(review, stale),
    comments: commentRows.map((c) => commentRowToView(c, c.authorId ? (nameById.get(c.authorId) ?? null) : null)),
    timeline: timelineRows.map(changeLogRowToView),
    permissions: reviewPermissions(role, review.submittedById === ctx.user.id),
    artifact,
  };
}
