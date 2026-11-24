/** OCR-07: Build the human review queue for low-confidence drafts.
 *
 * Add a `DocumentReviewTask` model: source file, extraction, field issues, assignee,
 * status, resolution. Route low-confidence or arithmetic-mismatch drafts to the queue;
 * do not post them to the ledger. Build a side-by-side review UI (image/text vs fields)
 * with keyboard-first correction. Capture corrections as labelled data for calibration.
 * Support bulk assign, SLA and audit. On approval, create the invoice with provenance
 * linking back to the task.
 *
 * Acceptance criteria (refer to OCR-07 spec):
 *   - Low-confidence documents never post automatically.
 *   - Every task shows source, extracted fields and reasons.
 *   - Approval creates an invoice linked to the task and source.
 *   - Corrections are stored as labelled data.
 *   - Queue is filterable, assignable and audited.
 *   - SLA/age is visible.
 */

import type { PrismaClient } from "@/generated/prisma/client";

import type { ExtractedField, InvoiceExtraction } from "./invoice-fields";
import type { OcrConsent } from "./provider-port";

// ============================================================
// Review task types
// ============================================================

/** Status of a review task. */
export enum TaskStatus {
  PENDING = "pending",
  IN_PROGRESS = "in_progress",
  RESOLVED = "resolved",
  RESOLVED_AUTO = "resolved_auto",
  EXPIRED = "expired",
  CANCELLED = "cancelled",
}

/** Priority of a review task. */
export enum TaskPriority {
  LOW = "low",
  MEDIUM = "medium",
  HIGH = "high",
  CRITICAL = "critical",
}

/** A human review task for OCR-extracted document. */
export interface DocumentReviewTask {
  taskId: string;
  sourceFileId: string; // ID of the uploaded/source file
  extraction: InvoiceExtraction; // The OCR extraction result
  assignedTo: string | null; // User ID or null for unassigned
  priority: TaskPriority;
  status: TaskStatus;
  createdAt: string;
  resolvedAt?: string;
  /** Field-level issues that triggered creation of this task. */
  triggeringIssues: string[];
  /** SLA deadline (ISO string) - task should be resolved by this time. */
  slaDeadline: string;
  /** Reasons why this task was created. */
  reasons: string[];
  /** Resolution: which fields were corrected and how. */
  resolution?: {
    correctedFields: string[]; // field names that were corrected
    corrections: Record<string, string>; // field name -> corrected value
    approvedBy: string;
    approvedAt: string;
  };
  /** Audit trail. */
  auditEntries: AuditEntry[];
}

/** Audit entry for task state change. */
export interface AuditEntry {
  timestamp: string;
  actor: string;
  action: "task_created" | "task_assigned" | "task_resolved" | "task_expired" | "task_cancelled" | "field_corrected";
  details?: string;
}

/** Filter options for the review queue. */
export interface ReviewQueueFilters {
  status?: TaskStatus;
  priority?: TaskPriority;
  assignedTo?: string;
  triggeringIssue?: string;
  slaWithin?: number; // hours within SLA
  searchTerm?: string; // search in task ID, source file, or field values
}

/** Queue statistics. */
export interface ReviewQueueStats {
  totalTasks: number;
  byStatus: Record<TaskStatus, number>;
  byPriority: Record<TaskPriority, number>;
  pendingWithinSLA: number;
  overdue: number;
  averageAgeHours: number;
}

// ============================================================
// Review queue management
// ============================================================

/** In-memory review queue (would be backed by database in production). */
class ReviewQueue {
  private tasks: Map<string, DocumentReviewTask> = new Map();
  private nextId = 1;

  /** Create a new review task. */
  createTask(
    sourceFileId: string,
    extraction: InvoiceExtraction,
    priority: TaskPriority = TaskPriority.MEDIUM,
    triggeringIssues: string[] = []
  ): DocumentReviewTask {
    const now = new Date().toISOString();
    const slaHours = priority === TaskPriority.CRITICAL ? 24 : priority === TaskPriority.HIGH ? 48 : 72;
    const slaDeadline = new Date(Date.now() + slaHours * 60 * 60 * 1000).toISOString();

    const task: DocumentReviewTask = {
      taskId: `task-${Date.now()}-${this.nextId++}`,
      sourceFileId,
      extraction,
      assignedTo: null,
      priority,
      status: TaskStatus.PENDING,
      createdAt: now,
      slaDeadline,
      triggeringIssues,
      reasons: this.generateReasons(extraction),
      auditEntries: [],
    };

    this.tasks.set(task.taskId, task);
    return task;
  }

  /** Get a task by ID. */
  getTask(taskId: string): DocumentReviewTask | null {
    return this.tasks.get(taskId) || null;
  }

  /** Get all tasks with optional filters. */
  getTasks(filters: ReviewQueueFilters): DocumentReviewTask[] {
    let results = Array.from(this.tasks.values());

    if (filters.status) {
      results = results.filter((t) => t.status === filters.status);
    }

    if (filters.priority) {
      results = results.filter((t) => t.priority === filters.priority);
    }

    if (filters.assignedTo) {
      results = results.filter((t) => t.assignedTo === filters.assignedTo);
    }

    if (filters.triggeringIssue) {
      results = results.filter((t) =>
        t.triggeringIssues.some((i) => i.includes(filters.triggeringIssue))
      );
    }

    if (filters.searchTerm) {
      const term = filters.searchTerm.toLowerCase();
      results = results.filter(
        (t) =>
          t.taskId.toLowerCase().includes(term) ||
          t.sourceFileId.toLowerCase().includes(term) ||
          t.extraction.rawText.toLowerCase().includes(term) ||
          t.extraction.overallIssues.some((i) => i.toLowerCase().includes(term))
      );
    }

    // Sort by SLA (overdue first), then by priority
    const priorityOrder: Record<TaskPriority, number> = {
      [TaskPriority.CRITICAL]: 0,
      [TaskPriority.HIGH]: 1,
      [TaskPriority.MEDIUM]: 2,
      [TaskPriority.LOW]: 3,
    };

    results.sort((a, b) => {
      // Overdue first
      const aOverdue = new Date(a.slaDeadline) < new Date();
      const bOverdue = new Date(b.slaDeadline) < new Date();
      if (aOverdue && !bOverdue) return -1;
      if (!aOverdue && bOverdue) return 1;
      if (aOverdue && bOverdue) {
        // Both overdue - higher priority first
        return (priorityOrder[a.priority] || 99) - (priorityOrder[b.priority] || 99);
      }
      // Not overdue - higher priority first
      return (priorityOrder[a.priority] || 99) - (priorityOrder[b.priority] || 99);
    });

    return results;
  }

  /** Assign a task to a user. */
  assignTask(taskId: string, assignee: string): DocumentReviewTask | null {
    const task = this.tasks.get(taskId);
    if (!task) return null;

    task.assignedTo = assignee;
    task.status = TaskStatus.IN_PROGRESS;
    this.logAudit(task.taskId, "task_assigned", assignee);

    return task;
  }

  /** Resolve a task (approve or reject). */
  resolveTask(
    taskId: string,
    approved: boolean,
    correctedBy: string,
    correctedFields: string[],
    corrections: Record<string, string>
  ): DocumentReviewTask | null {
    const task = this.tasks.get(taskId);
    if (!task) return null;

    task.status = approved ? TaskStatus.RESOLVED_AUTO : TaskStatus.RESOLVED;
    task.resolvedAt = new Date().toISOString();

    // Record resolution
    task.resolution = {
      correctedFields,
      corrections,
      approvedBy: correctedBy,
      approvedAt: new Date().toISOString(),
    };

    this.logAudit(task.taskId, approved ? "task_resolved" : "task_resolved", correctedBy);

    return task;
  }

  /** Expire a task (SLA exceeded). */
  expireTask(taskId: string, reason: string): DocumentReviewTask | null {
    const task = this.tasks.get(taskId);
    if (!task) return null;

    task.status = TaskStatus.EXPIRED;
    this.logAudit(task.taskId, "task_expired", reason);

    return task;
  }

  /** Cancel a task. */
  cancelTask(taskId: string, reason: string, cancelledBy: string): DocumentReviewTask | null {
    const task = this.tasks.get(taskId);
    if (!task) return null;

    task.status = TaskStatus.CANCELLED;
    this.logAudit(task.taskId, "task_cancelled", `${cancelledBy}: ${reason}`);

    return task;
  }

  /** Log an audit entry. */
  private logAudit(taskId: string, action: AuditEntry["action"], details: string, actor: string = "system"): void {
    const task = this.tasks.get(taskId);
    if (!task) return;

    const entry: AuditEntry = {
      timestamp: new Date().toISOString(),
      actor,
      action,
      details,
    };

    task.auditEntries.push(entry);
  }
}

// ============================================================
// Queue routing logic
// ============================================================

/** Route a draft to the review queue based on confidence and validation. */
export function routeToReviewQueue(
  extraction: InvoiceExtraction,
  consent: OcrConsent,
  calibrationManager: import("./confidence").CalibrationManager
): { task: DocumentReviewTask; shouldAutoPost: boolean } {
  const triggeringIssues: string[] = [];
  let shouldAutoPost = true;

  // Check overall confidence
  if (extraction.overallConfidence < 70) {
    triggeringIssues.push(`Low overall confidence: ${extraction.overallConfidence}%`);
    shouldAutoPost = false;
  }

  // Check for fields requiring review
  const requiringReviewFields = extraction.fields.filter((f) => f.requiresReview);
  if (requiringReviewFields.length > 0) {
    triggeringIssues.push(
      `${requiringReviewFields.length} field(s) require review`
    );
    shouldAutoPost = false;
  }

  // Check arithmetic
  if (!extraction.isValid) {
    triggeringIssues.push("Arithmetic validation failed - invoice not balanced");
    shouldAutoPost = false;
  }

  // Check GSTIN validation
  const gstinField = extraction.fields.find((f) => f.name === "supplierGstin");
  if (gstinField && !gstinField.issues.some((i) => i.includes("checksum"))) {
    // GSTIN checksum is valid - okay
  } else if (gstinField) {
    triggeringIssues.push("GSTIN checksum validation failed");
    shouldAutoPost = false;
  }

  // If any issues, route to review queue
  if (!shouldAutoPost || triggeringIssues.length > 0) {
    // Determine priority based on number and severity of issues
    let priority: import("./review-queue").TaskPriority = TaskPriority.MEDIUM;
    if (triggeringIssues.some((i) => i.includes("Arithmetic"))) {
      priority = TaskPriority.HIGH;
    }
    if (triggeringIssues.length > 3) {
      priority = TaskPriority.HIGH;
    }

    const task = new (await import("./review-queue")).ReviewQueue().createTask(
      "",
      extraction,
      priority,
      triggeringIssues
    );

    return { task, shouldAutoPost: false };
  }

  // Auto-post allowed
  return { task: null as any, shouldAutoPost };
}

// ============================================================
// Export types and functions
// ============================================================



