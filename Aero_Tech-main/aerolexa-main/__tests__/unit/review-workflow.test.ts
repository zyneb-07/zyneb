/**
 * Phase 6, Sprint 3 — review workflow state machine and separation-of-duties.
 *
 * These tests exercise the pure policy module (no database), which is what the
 * service layer asserts against for every mutation.
 */
import {
  canTransition,
  DECIDED_STATUSES,
  OPEN_STATUSES,
  reviewPermissions,
  REVIEW_STATUSES,
  type ReviewPracticeRole,
  type ReviewStatus,
} from "@/lib/server/review-workflow";

describe("review workflow transitions", () => {
  it("draft work cannot be approved directly", () => {
    expect(canTransition("DRAFT", "APPROVED")).toBe(false);
  });

  it("draft work can be submitted for review", () => {
    expect(canTransition("DRAFT", "SUBMITTED_FOR_REVIEW")).toBe(true);
  });

  it("submitted work can enter review", () => {
    expect(canTransition("SUBMITTED_FOR_REVIEW", "REVIEW_IN_PROGRESS")).toBe(true);
  });

  it("a reviewer can request corrections on in-progress work", () => {
    expect(canTransition("REVIEW_IN_PROGRESS", "CHANGES_REQUESTED")).toBe(true);
  });

  it("corrected work can be resubmitted", () => {
    expect(canTransition("CHANGES_REQUESTED", "RESUBMITTED")).toBe(true);
  });

  it("resubmitted work re-enters review", () => {
    expect(canTransition("RESUBMITTED", "REVIEW_IN_PROGRESS")).toBe(true);
  });

  it("in-progress work can be approved", () => {
    expect(canTransition("REVIEW_IN_PROGRESS", "APPROVED")).toBe(true);
  });

  it("in-progress work can be rejected", () => {
    expect(canTransition("REVIEW_IN_PROGRESS", "REJECTED")).toBe(true);
  });

  it("rejects invalid transitions", () => {
    expect(canTransition("DRAFT", "REVIEW_IN_PROGRESS")).toBe(false);
    expect(canTransition("DRAFT", "CHANGES_REQUESTED")).toBe(false);
    expect(canTransition("SUBMITTED_FOR_REVIEW", "APPROVED")).toBe(false);
    expect(canTransition("APPROVED", "DRAFT")).toBe(false);
    expect(canTransition("WITHDRAWN", "REVIEW_IN_PROGRESS")).toBe(false);
    expect(canTransition("ARCHIVED", "SUBMITTED_FOR_REVIEW")).toBe(false);
  });

  it("archived is terminal", () => {
    expect(DECIDED_STATUSES).toContain("ARCHIVED");
    for (const to of REVIEW_STATUSES) {
      expect(canTransition("ARCHIVED", to as ReviewStatus)).toBe(false);
    }
  });

  it("approved and rejected reviews can only be archived or reopened", () => {
    expect(canTransition("APPROVED", "ARCHIVED")).toBe(true);
    expect(canTransition("APPROVED", "REVIEW_IN_PROGRESS")).toBe(true);
    expect(canTransition("APPROVED", "SUBMITTED_FOR_REVIEW")).toBe(false);
    expect(canTransition("REJECTED", "ARCHIVED")).toBe(true);
    expect(canTransition("REJECTED", "REVIEW_IN_PROGRESS")).toBe(true);
    expect(canTransition("REJECTED", "APPROVED")).toBe(false);
  });
});

describe("review queue status buckets", () => {
  it("open statuses are exactly the unfinished ones", () => {
    expect(OPEN_STATUSES).toEqual([
      "DRAFT",
      "SUBMITTED_FOR_REVIEW",
      "REVIEW_IN_PROGRESS",
      "CHANGES_REQUESTED",
      "RESUBMITTED",
    ]);
  });

  it("open and decided statuses do not overlap", () => {
    for (const s of OPEN_STATUSES) {
      expect(DECIDED_STATUSES).not.toContain(s);
    }
  });
});

describe("separation of duties", () => {
  const roles: ReviewPracticeRole[] = ["PARTNER", "MANAGER", "REVIEWER", "SENIOR", "ASSISTANT", "AUDITOR"];

  it("a preparer cannot approve their own work, even as a partner", () => {
    const p = reviewPermissions("PARTNER", true);
    expect(p.canApprove).toBe(false);
    expect(p.canStartReview).toBe(false);
    expect(p.canComment).toBe(false);
    expect(p.canReject).toBe(false);
  });

  it("a different partner can review and approve", () => {
    const p = reviewPermissions("PARTNER", false);
    expect(p.canStartReview).toBe(true);
    expect(p.canApprove).toBe(true);
    expect(p.canReject).toBe(true);
    expect(p.canAssignReviewer).toBe(true);
  });

  it("a reviewer can review and comment but not approve", () => {
    const p = reviewPermissions("REVIEWER", false);
    expect(p.canStartReview).toBe(true);
    expect(p.canComment).toBe(true);
    expect(p.canRequestChanges).toBe(true);
    expect(p.canApprove).toBe(false);
    expect(p.canReject).toBe(false);
    expect(p.canArchive).toBe(false);
  });

  it("a senior can prepare and respond but not review", () => {
    const p = reviewPermissions("SENIOR", false);
    expect(p.canPrepare).toBe(true);
    expect(p.canRespond).toBe(true);
    expect(p.canStartReview).toBe(false);
    expect(p.canApprove).toBe(false);
  });

  it("an internal auditor can view but never prepare, review or approve", () => {
    const p = reviewPermissions("AUDITOR", false);
    expect(p.canView).toBe(true);
    expect(p.canViewHistory).toBe(true);
    expect(p.canPrepare).toBe(false);
    expect(p.canSubmit).toBe(false);
    expect(p.canStartReview).toBe(false);
    expect(p.canApprove).toBe(false);
    expect(p.canResolveComment).toBe(false);
  });

  it("only partners and managers may assign or archive", () => {
    for (const role of roles) {
      const p = reviewPermissions(role, false);
      const manager = role === "PARTNER" || role === "MANAGER";
      expect(p.canAssignReviewer).toBe(manager);
      expect(p.canArchive).toBe(manager);
      expect(p.canReopen).toBe(manager);
    }
  });

  it("a preparer can still respond to comments on their own work", () => {
    const p = reviewPermissions("ASSISTANT", true);
    expect(p.canRespond).toBe(true);
    expect(p.canResolveComment).toBe(false);
  });
});
