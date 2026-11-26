/** 
 * Phase 6, Sprint 4 — task status transition validation utilities.
 * 
 * These tests exercise the pure policy module (no database), which is what the
 * API routes assert against for every mutation.
 */

import {
  isValidTransition,
  validateStatusTransition,
  canTaskBeCompleted,
  canTaskBeCancelled,
  canTaskBeArchived,
  getAllowedNextStatuses,
} from "@/lib/server/task-utils";

describe("task status transition validation", () => {
  describe("isValidTransition", () => {
    it("TODO → IN_PROGRESS is valid", () => {
      expect(isValidTransition("TODO", "IN_PROGRESS")).toBe(true);
    });

    it("TODO → BLOCKED is valid", () => {
      expect(isValidTransition("TODO", "BLOCKED")).toBe(true);
    });

    it("TODO → CANCELLED is valid", () => {
      expect(isValidTransition("TODO", "CANCELLED")).toBe(true);
    });

    it("IN_PROGRESS → BLOCKED is valid", () => {
      expect(isValidTransition("IN_PROGRESS", "BLOCKED")).toBe(true);
    });

    it("IN_PROGRESS → COMPLETED is valid", () => {
      expect(isValidTransition("IN_PROGRESS", "COMPLETED")).toBe(true);
    });

    it("IN_PROGRESS → CANCELLED is valid", () => {
      expect(isValidTransition("IN_PROGRESS", "CANCELLED")).toBe(true);
    });

    it("BLOCKED → IN_PROGRESS is valid", () => {
      expect(isValidTransition("BLOCKED", "IN_PROGRESS")).toBe(true);
    });

    it("BLOCKED → CANCELLED is valid", () => {
      expect(isValidTransition("BLOCKED", "CANCELLED")).toBe(true);
    });

    it("COMPLETED → (any) is invalid", () => {
      expect(isValidTransition("COMPLETED", "TODO")).toBe(false);
      expect(isValidTransition("COMPLETED", "IN_PROGRESS")).toBe(false);
    });

    it("CANCELLED → (any) is invalid", () => {
      expect(isValidTransition("CANCELLED", "TODO")).toBe(false);
      expect(isValidTransition("CANCELLED", "IN_PROGRESS")).toBe(false);
    });

    it("ARCHIVED → (any) is invalid", () => {
      expect(isValidTransition("ARCHIVED", "TODO")).toBe(false);
    });
  });

  describe("validateStatusTransition", () => {
    it("same status is allowed (no-op)", () => {
      // Should not throw
      expect(() => validateStatusTransition("TODO", "TODO")).not.toThrow();
      expect(() => validateStatusTransition("IN_PROGRESS", "IN_PROGRESS")).not.toThrow();
    });

    it("TODO → IN_PROGRESS is valid", () => {
      expect(() => validateStatusTransition("TODO", "IN_PROGRESS")).not.toThrow();
    });

    it("TODO → BLOCKED is valid", () => {
      expect(() => validateStatusTransition("TODO", "BLOCKED")).not.toThrow();
    });

    it("TODO → CANCELLED is valid", () => {
      expect(() => validateStatusTransition("TODO", "CANCELLED")).not.toThrow();
    });

    it("IN_PROGRESS → BLOCKED is valid", () => {
      expect(() => validateStatusTransition("IN_PROGRESS", "BLOCKED")).not.toThrow();
    });

    it("IN_PROGRESS → COMPLETED is valid", () => {
      expect(() => validateStatusTransition("IN_PROGRESS", "COMPLETED")).not.toThrow();
    });

    it("IN_PROGRESS → CANCELLED is valid", () => {
      expect(() => validateStatusTransition("IN_PROGRESS", "CANCELLED")).not.toThrow();
    });

    it("BLOCKED → IN_PROGRESS is valid", () => {
      expect(() => validateStatusTransition("BLOCKED", "IN_PROGRESS")).not.toThrow();
    });

    it("BLOCKED → CANCELLED is valid", () => {
      expect(() => validateStatusTransition("BLOCKED", "CANCELLED")).not.toThrow();
    });

    it("invalid TODO → UNKNOWN throws error", () => {
      expect(() => validateStatusTransition("TODO", "UNKNOWN")).toThrow();
    });

    it("invalid from CANCELLED throws error", () => {
      expect(() => validateStatusTransition("CANCELLED", "TODO")).toThrow();
    });

    it("invalid from ARCHIVED throws error", () => {
      expect(() => validateStatusTransition("ARCHIVED", "TODO")).toThrow();
    });
  });

  describe("canTaskBeCompleted", () => {
    it("TODO can be completed", () => {
      expect(canTaskBeCompleted("TODO")).toBe(true);
    });

    it("IN_PROGRESS can be completed", () => {
      expect(canTaskBeCompleted("IN_PROGRESS")).toBe(true);
    });

    it("BLOCKED can be completed", () => {
      expect(canTaskBeCompleted("BLOCKED")).toBe(true);
    });

    it("COMPLETED cannot be completed (already done)", () => {
      expect(canTaskBeCompleted("COMPLETED")).toBe(false);
    });

    it("CANCELLED cannot be completed", () => {
      expect(canTaskBeCompleted("CANCELLED")).toBe(false);
    });

    it("ARCHIVED cannot be completed", () => {
      expect(canTaskBeCompleted("ARCHIVED")).toBe(false);
    });
  });

  describe("canTaskBeCancelled", () => {
    it("TODO can be cancelled", () => {
      expect(canTaskBeCancelled("TODO")).toBe(true);
    });

    it("IN_PROGRESS can be cancelled", () => {
      expect(canTaskBeCancelled("IN_PROGRESS")).toBe(true);
    });

    it("BLOCKED can be cancelled", () => {
      expect(canTaskBeCancelled("BLOCKED")).toBe(true);
    });

    it("COMPLETED cannot be cancelled", () => {
      expect(canTaskBeCancelled("COMPLETED")).toBe(false);
    });

    it("CANCELLED cannot be cancelled", () => {
      expect(canTaskBeCancelled("CANCELLED")).toBe(false);
    });

    it("ARCHIVED cannot be cancelled", () => {
      expect(canTaskBeCancelled("ARCHIVED")).toBe(false);
    });
  });

  describe("canTaskBeArchived", () => {
    it("TODO can be archived", () => {
      expect(canTaskBeArchived("TODO")).toBe(true);
    });

    it("IN_PROGRESS can be archived", () => {
      expect(canTaskBeArchived("IN_PROGRESS")).toBe(true);
    });

    it("BLOCKED can be archived", () => {
      expect(canTaskBeArchived("BLOCKED")).toBe(true);
    });

    it("COMPLETED can be archived", () => {
      expect(canTaskBeArchived("COMPLETED")).toBe(true);
    });

    it("CANCELLED cannot be archived", () => {
      expect(canTaskBeArchived("CANCELLED")).toBe(false);
    });

    it("ARCHIVED cannot be archived", () => {
      expect(canTaskBeArchived("ARCHIVED")).toBe(false);
    });
  });

  describe("getAllowedNextStatuses", () => {
    it("TODO allowed next: IN_PROGRESS, BLOCKED, CANCELLED", () => {
      expect(getAllowedNextStatuses("TODO")).toEqual([
        "IN_PROGRESS",
        "BLOCKED",
        "CANCELLED",
      ]);
    });

    it("IN_PROGRESS allowed next: BLOCKED, COMPLETED, CANCELLED", () => {
      expect(getAllowedNextStatuses("IN_PROGRESS")).toEqual([
        "BLOCKED",
        "COMPLETED",
        "CANCELLED",
      ]);
    });

    it("BLOCKED allowed next: IN_PROGRESS, CANCELLED", () => {
      expect(getAllowedNextStatuses("BLOCKED")).toEqual([
        "IN_PROGRESS",
        "CANCELLED",
      ]);
    });

    it("COMPLETED allowed next: (empty - only via reopen)", () => {
      expect(getAllowedNextStatuses("COMPLETED")).toEqual([]);
    });

    it("CANCELLED allowed next: (empty)", () => {
      expect(getAllowedNextStatuses("CANCELLED")).toEqual([]);
    });

    it("ARCHIVED allowed next: (empty)", () => {
      expect(getAllowedNextStatuses("ARCHIVED")).toEqual([]);
    });
  });
});