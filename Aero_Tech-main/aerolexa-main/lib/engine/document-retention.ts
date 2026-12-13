/**
 * Pure retention rules for client documents.
 *
 * The jurisdiction floor lives in lib/server/jurisdiction.ts; this module only
 * decides what a stored document's retention state means. Keeping it pure lets
 * the UI and the purge sweep share one answer, and lets the rules be tested
 * without a database.
 */

export type DocumentRetentionState = "active" | "due" | "legal-hold" | "purged" | "deleted";

export interface DocumentRetentionInput {
  uploadedAt: Date | string;
  retentionUntil: Date | string | null;
  legalHold: boolean;
  deletedAt?: Date | string | null;
  purgedAt?: Date | string | null;
}

export interface DocumentRetentionView {
  state: DocumentRetentionState;
  /** ISO instant after which a routine purge may run. */
  retentionUntil: string;
  legalHold: boolean;
  /** Whole days until the retention instant; 0 once it has passed. */
  daysRemaining: number;
  purgeEligible: boolean;
}

const DAY_MS = 86_400_000;

function toTime(value: Date | string): number {
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

/**
 * Resolve one document's retention posture.
 *
 * A missing `retentionUntil` falls back to one year after upload only as a
 * display value; the upload path always writes the jurisdiction floor, so this
 * branch exists for rows created before the retention columns shipped.
 */
export function documentRetentionView(
  input: DocumentRetentionInput,
  now: Date = new Date(),
): DocumentRetentionView {
  const uploadedAt = toTime(input.uploadedAt) || now.getTime();
  const until = input.retentionUntil
    ? toTime(input.retentionUntil)
    : uploadedAt + 365 * DAY_MS;
  const untilDate = new Date(until);
  const daysRemaining = Math.max(0, Math.ceil((until - now.getTime()) / DAY_MS));

  if (input.purgedAt) {
    return {
      state: "purged",
      retentionUntil: untilDate.toISOString(),
      legalHold: input.legalHold,
      daysRemaining,
      purgeEligible: false,
    };
  }
  if (input.deletedAt) {
    return {
      state: "deleted",
      retentionUntil: untilDate.toISOString(),
      legalHold: input.legalHold,
      daysRemaining,
      purgeEligible: false,
    };
  }
  if (input.legalHold) {
    return {
      state: "legal-hold",
      retentionUntil: untilDate.toISOString(),
      legalHold: true,
      daysRemaining,
      purgeEligible: false,
    };
  }
  const due = until <= now.getTime();
  return {
    state: due ? "due" : "active",
    retentionUntil: untilDate.toISOString(),
    legalHold: false,
    daysRemaining,
    purgeEligible: due,
  };
}

export interface PurgePlan {
  /** Documents a sweep would purge now. */
  eligible: string[];
  /** Documents held back, with the reason kept per id. */
  blocked: Record<string, string>;
}

/**
 * Split a document list into purge-eligible and held ids. A retained document
 * is never silently dropped: each blocker carries a readable reason.
 */
export function planDocumentPurge(
  documents: { id: string; retention: DocumentRetentionView }[],
): PurgePlan {
  const eligible: string[] = [];
  const blocked: Record<string, string> = {};
  for (const doc of documents) {
    if (doc.retention.purgeEligible) {
      eligible.push(doc.id);
      continue;
    }
    const reason =
      doc.retention.state === "legal-hold"
        ? "A legal hold is active."
        : doc.retention.state === "purged" || doc.retention.state === "deleted"
          ? "Already removed."
          : "The retention window has not passed.";
    blocked[doc.id] = reason;
  }
  return { eligible, blocked };
}
