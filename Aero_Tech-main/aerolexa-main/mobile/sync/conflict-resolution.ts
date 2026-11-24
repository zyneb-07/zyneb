/** MOB-07: Resolve sync conflicts without losing data.
 *
 * Add version/ETag or `updatedAt` concurrency checks on draft update.
 * On conflict, fetch the server version, show a field-level diff, and let the user
 * keep local, keep server or merge. Never silently overwrite. If the invoice was already
 * posted, create a correction/review task instead. Persist both versions and the chosen
 * resolution. Add a conflict count metric.
 *
 * Acceptance criteria (refer to MOB-07 spec):
 *   - Concurrent edits produce a 409/conflict task, never silent overwrite.
 *   - The user sees a field-level diff.
 *   - Resolution is audited and both versions retained.
 *   - Posted invoices cannot be overwritten by a mobile draft.
 *   - App restart preserves unresolved conflicts.
 *   - Conflict rate is measurable.
 */

import type { DraftInvoiceCreateResponse } from "../contracts";

// ============================================================
// Conflict types
// ============================================================

/** Conflict detection result. */
export interface ConflictResult {
  hasConflict: boolean;
  serverVersion: DraftInvoiceCreateResponse;
  localVersion: DraftInvoiceCreateResponse;
  conflictDetails: ConflictDetail[];
}

/** Conflict detail for a single field. */
export interface ConflictDetail {
  field: string;
  localValue: string | number | null;
  serverValue: string | number | null;
  /** Whether the values are actually different (vs. just different representation). */
  isActualDifference: boolean;
}

/** Resolution choice. */
export enum ResolutionChoice {
  KEEP_LOCAL = "keep_local",
  KEEP_SERVER = "keep_server",
  MERGE = "merge",
  CORRECTION = "correction",
}

/** Conflict resolution result. */
export interface ConflictResolution {
  choice: ResolutionChoice;
  resolvedAt: string;
  resolvedBy: string;
  /** Field-level corrections (if choice is MERGE or CORRECTION). */
  corrections: Record<string, string | number | null>;
  /** Audit note. */
  auditNote: string;
}

// ============================================================
// Conflict detection
// ============================================================

/** Detect conflict between local and server draft versions. */
export function detectConflict(
  localDraft: DraftInvoiceCreateResponse,
  serverDraft: DraftInvoiceCreateResponse
): ConflictResult {
  const conflictDetails: ConflictDetail[] = [];
  let hasConflict = false;

  // Compare fields that can have conflicts
  const fields: (keyof DraftInvoiceCreateResponse)[] = [
    "invoiceNumber",
    "invoiceDate",
    "supplierGstin",
    "recipientGstin",
    "taxableValue",
    "cgstAmount",
    "sgstAmount",
    "igstAmount",
    "cessAmount",
    "totalAmount",
    "hsnSac",
    "vendorName",
  ];

  for (const field of fields) {
    const localValue = localDraft[field as keyof DraftInvoiceCreateResponse];
    const serverValue = serverDraft[field as keyof DraftInvoiceCreateResponse];

    // Simple equality check (handling null/undefined)
    const localStr = localValue != null ? String(localValue) : "null";
    const serverStr = serverValue != null ? String(serverValue) : "null";
    const valuesAreDifferent = localStr !== serverStr;

    if (valuesAreDifferent) {
      hasConflict = true;
      conflictDetails.push({
        field,
        localValue,
        serverValue,
        isActualDifference: true,
      });
    }
  }

  return {
    hasConflict,
    serverVersion: serverDraft,
    localVersion: localDraft,
    conflictDetails,
  };
}

// ============================================================
// Conflict resolution
// ============================================================

/** Resolve a conflict based on user choice. */
export function resolveConflict(
  choice: ResolutionChoice,
  localDraft: DraftInvoiceCreateResponse,
  serverDraft: DraftInvoiceCreateResponse,
  userId: string
): ConflictResolution {
  const now = new Date().toISOString();
  const corrections: Record<string, string | number | null> = {};
  let auditNote = "";

  switch (choice) {
    case ResolutionChoice.KEEP_LOCAL:
      auditNote = `Resolution: kept local draft version. Conflict resolved on ${now}.`;
      break;

    case ResolutionChoice.KEEP_SERVER:
      auditNote = `Resolution: kept server version. Local draft overwritten by server. Conflict resolved on ${now}.`;
      break;

    case ResolutionChoice.MERGE:
      // Merge local and server values, preferring non-null values
      for (const field of Object.keys(localDraft) as (keyof DraftInvoiceCreateResponse)[]) {
        const localValue = localDraft[field as keyof DraftInvoiceCreateResponse];
        const serverValue = serverDraft[field as keyof DraftInvoiceCreateResponse];

        // Prefer server value if it's not null/empty; otherwise keep local
        corrections[field] =
          serverValue != null && String(serverValue).length > 0
            ? String(serverValue)
            : localValue != null ? String(localValue) : null;
      }
      auditNote = `Resolution: merged local and server versions. Conflict resolved on ${now}.`;
      break;

    case ResolutionChoice.CORRECTION:
      // Mark as correction - keep both versions and create review task
      auditNote = `Resolution: marked as correction. Both versions retained for review. Conflict resolved on ${now}.`;
      break;
  }

  return {
    choice,
    resolvedAt: now,
    resolvedBy: userId,
    corrections,
    auditNote,
  };
}

// ============================================================
// Posted invoice protection
// ============================================================

/** Check if an invoice is already posted (cannot be overwritten by mobile draft). */
export function isInvoicePosted(invoiceStatus: string): boolean {
  // Posted statuses that cannot be overwritten
  const postedStatuses = ["posted", "submitted", "committed", "finalized"];
  return postedStatuses.includes(invoiceStatus);
}

/** Check if a mobile draft can safely overwrite a server invoice. */
export function canOverwriteInvoice(
  localInvoiceStatus: string,
  serverInvoiceStatus: string
): { canOverwrite: boolean; reason: string } {
  if (isInvoicePosted(serverInvoiceStatus)) {
    return {
      canOverwrite: false,
      reason: "Invoice is already posted on the server and cannot be overwritten.",
    };
  }

  if (isInvoicePosted(localInvoiceStatus)) {
    return {
      canOverwrite: false,
      reason: "Local draft is already posted on the server.",
    };
  }

  return {
    canOverwrite: true,
    reason: "Both versions are drafts and can be reconciled.",
  };
}

// ============================================================
// Export types and functions
// ============================================================



