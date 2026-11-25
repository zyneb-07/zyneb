/**
 * Pure review-workflow vocabulary and policy (Phase 6, Sprint 3).
 *
 * Kept free of database/network imports so the state machine and the
 * separation-of-duties policy can be unit-tested directly. `lib/server/reviews.ts`
 * is the only consumer that performs IO.
 */

export const REVIEW_STATUSES = [
  "DRAFT",
  "SUBMITTED_FOR_REVIEW",
  "REVIEW_IN_PROGRESS",
  "CHANGES_REQUESTED",
  "RESUBMITTED",
  "APPROVED",
  "REJECTED",
  "WITHDRAWN",
  "ARCHIVED",
] as const;

export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/**
 * Explicit transition table. Every service mutation asserts the move exists
 * here, so an invalid status change is refused rather than silently written.
 */
export const TRANSITIONS: Record<ReviewStatus, ReviewStatus[]> = {
  DRAFT: ["SUBMITTED_FOR_REVIEW"],
  SUBMITTED_FOR_REVIEW: ["REVIEW_IN_PROGRESS", "WITHDRAWN"],
  REVIEW_IN_PROGRESS: ["CHANGES_REQUESTED", "APPROVED", "REJECTED"],
  CHANGES_REQUESTED: ["RESUBMITTED", "WITHDRAWN"],
  RESUBMITTED: ["REVIEW_IN_PROGRESS", "WITHDRAWN"],
  APPROVED: ["ARCHIVED", "REVIEW_IN_PROGRESS"],
  REJECTED: ["ARCHIVED", "REVIEW_IN_PROGRESS"],
  WITHDRAWN: ["ARCHIVED"],
  ARCHIVED: [],
};

/** Can this review move from `from` to `to`? */
export function canTransition(from: ReviewStatus, to: ReviewStatus): boolean {
  return (TRANSITIONS[from] ?? []).includes(to);
}

/** Statuses treated as "open" for workload/queue purposes. */
export const OPEN_STATUSES: ReviewStatus[] = [
  "DRAFT",
  "SUBMITTED_FOR_REVIEW",
  "REVIEW_IN_PROGRESS",
  "CHANGES_REQUESTED",
  "RESUBMITTED",
];

/** Statuses that represent a finished decision. */
export const DECIDED_STATUSES: ReviewStatus[] = ["APPROVED", "REJECTED", "WITHDRAWN", "ARCHIVED"];

/**
 * Artifact types that may participate in a review. Each is resolved against a
 * concrete model server-side — never a generic id.
 */
export const REVIEW_ARTIFACT_TYPES = [
  "workingPaper",
  "deliverable",
  "complianceFiling",
  "engagementChangeRequest",
] as const;

export type ReviewArtifactType = (typeof REVIEW_ARTIFACT_TYPES)[number];

export const REVIEW_COMMENT_CATEGORIES = [
  "DATA_ISSUE",
  "RECONCILIATION_ISSUE",
  "SUPPORTING_EVIDENCE",
  "REPORTING_ISSUE",
  "COMPLIANCE_REVIEW",
  "OTHER",
] as const;

export type ReviewCommentCategory = (typeof REVIEW_COMMENT_CATEGORIES)[number];

export const REVIEW_COMMENT_SEVERITIES = ["HIGH", "MEDIUM", "LOW"] as const;
export type ReviewCommentSeverity = (typeof REVIEW_COMMENT_SEVERITIES)[number];

/** Practice roles, mirroring lib/server/engagement.ts (no new role system). */
export type ReviewPracticeRole = "PARTNER" | "MANAGER" | "REVIEWER" | "SENIOR" | "ASSISTANT" | "AUDITOR";

export interface ReviewPermissions {
  canPrepare: boolean;
  canSubmit: boolean;
  canView: boolean;
  canStartReview: boolean;
  canComment: boolean;
  canRespond: boolean;
  canResolveComment: boolean;
  canAssignReviewer: boolean;
  canRequestChanges: boolean;
  canReject: boolean;
  canApprove: boolean;
  canWithdraw: boolean;
  canReopen: boolean;
  canArchive: boolean;
  canViewHistory: boolean;
}

/**
 * Effective permissions for a caller on one review.
 *
 * Mirrors the shared helpers in lib/server/engagement.ts:
 *   prepare  — every role except the read-only AUDITOR
 *   review   — PARTNER | MANAGER | REVIEWER
 *   sign-off — PARTNER | MANAGER
 *
 * `isSubmitter` is load-bearing: separation of duties is layered on top of the
 * role, so a partner who submitted the work still cannot review or approve it.
 */
export function reviewPermissions(role: ReviewPracticeRole, isSubmitter: boolean): ReviewPermissions {
  const canWrite = role !== "AUDITOR";
  const reviewer = role === "PARTNER" || role === "MANAGER" || role === "REVIEWER";
  const approver = role === "PARTNER" || role === "MANAGER";
  const canManage = role === "PARTNER" || role === "MANAGER";
  return {
    canPrepare: canWrite,
    canSubmit: canWrite,
    canView: true,
    canStartReview: reviewer && !isSubmitter,
    canComment: reviewer && !isSubmitter,
    canRespond: canWrite,
    canResolveComment: reviewer && !isSubmitter,
    canAssignReviewer: canManage,
    canRequestChanges: reviewer && !isSubmitter,
    canReject: approver && !isSubmitter,
    canApprove: approver && !isSubmitter,
    canWithdraw: canWrite || approver,
    canReopen: approver,
    canArchive: approver,
    canViewHistory: true,
  };
}
