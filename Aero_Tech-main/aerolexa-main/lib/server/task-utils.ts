/** Task status transition validation.
 * Enforces valid status transitions as defined in Sprint 4 requirements.
 * Does not allow arbitrary status strings or bypassing transition rules.
 */

export function isValidTransition(from: string, to: string): boolean {
  const validTransitions: Record<string, string[]> = {
    TODO: ["IN_PROGRESS", "BLOCKED", "CANCELLED"],
    IN_PROGRESS: ["BLOCKED", "COMPLETED", "CANCELLED"],
    BLOCKED: ["IN_PROGRESS", "CANCELLED"],
    COMPLETED: [], // Only reopen (which resets to TODO)
    CANCELLED: [], // Cannot transition from cancelled
    ARCHIVED: [], // Cannot transition from archived
  };

  const allowed = validTransitions[from as keyof typeof validTransitions];
  if (!allowed) return false;
  return allowed.includes(to);
}

/** Validate that a status transition is allowed.
 * Throws Error if the transition is invalid.
 */
export function validateStatusTransition(
  from: string,
  to: string,
  allowReopen: boolean = false,
): void {
  if (from === to) {
    // Same status - allowed (no-op)
    return;
  }

  const validFrom: Record<string, readonly string[]> = {
    TODO: ["IN_PROGRESS", "BLOCKED", "CANCELLED", "ARCHIVED"],
    IN_PROGRESS: ["BLOCKED", "COMPLETED", "CANCELLED", "ARCHIVED"],
    BLOCKED: ["IN_PROGRESS", "CANCELLED", "ARCHIVED"],
    COMPLETED: allowReopen ? ["TODO"] : [],
    CANCELLED: [],
    ARCHIVED: [],
  };

  const allowed = validFrom[from as keyof typeof validFrom];
  if (!allowed) {
    throw new Error(`Invalid status transition from ${from}`);
  }

  if (!allowed.includes(to)) {
    throw new Error(
      `Invalid status transition from ${from} to ${to}. ` +
        `Allowed transitions from ${from}: ${allowed.join(", ")}`,
    );
  }
}

/** Check if a task can be completed from its current status. */
export function canTaskBeCompleted(status: string): boolean {
  const completable = ["TODO", "IN_PROGRESS", "BLOCKED"];
  return completable.includes(status);
}

/** Check if a task can be cancelled from its current status. */
export function canTaskBeCancelled(status: string): boolean {
  const cancellable = ["TODO", "IN_PROGRESS", "BLOCKED"];
  return cancellable.includes(status);
}

/** Check if a task can be archived from its current status. */
export function canTaskBeArchived(status: string): boolean {
  const archivable = ["TODO", "IN_PROGRESS", "BLOCKED", "COMPLETED"];
  return archivable.includes(status);
}

/** Get allowed next statuses for a given current status. */
export function getAllowedNextStatuses(current: string): string[] {
  const transitions: Record<string, string[]> = {
    TODO: ["IN_PROGRESS", "BLOCKED", "CANCELLED"],
    IN_PROGRESS: ["BLOCKED", "COMPLETED", "CANCELLED"],
    BLOCKED: ["IN_PROGRESS", "CANCELLED"],
    COMPLETED: [],
    CANCELLED: [],
    ARCHIVED: [],
  };
  return (transitions as any)[current] || [];
}
