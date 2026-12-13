/**
 * Pure hash-chain rules for the document audit trail.
 *
 * The server module (lib/server/document-audit.ts) persists the rows; this
 * module owns the canonical hash and chain verification so both can be tested
 * without a database.
 */

import { createHash } from "node:crypto";

export interface AuditHashInput {
  previousHash: string | null;
  organizationId: string;
  engagementId: string | null;
  documentId: string | null;
  actorId: string | null;
  action: string;
  outcome: string;
  detail: string;
  contentHash: string | null;
  createdAt: string;
}

/** Hash one event, binding it to the previous event in the same chain. */
export function computeDocumentAuditHash(input: AuditHashInput): string {
  const canonical = [
    input.previousHash ?? "",
    input.organizationId,
    input.engagementId ?? "",
    input.documentId ?? "",
    input.actorId ?? "",
    input.action,
    input.outcome,
    input.detail,
    input.contentHash ?? "",
    input.createdAt,
  ].join("\u001f");
  return createHash("sha256").update(canonical).digest("hex");
}

export interface AuditChainRow extends Omit<AuditHashInput, "createdAt"> {
  entryHash: string;
  createdAt: Date | string;
}

/**
 * Verify an oldest-first event list. Returns the index of the first broken
 * event, or -1 when the chain is intact.
 */
export function verifyDocumentAuditChain(events: AuditChainRow[]): number {
  let previous: string | null = null;
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index]!;
    const expected = computeDocumentAuditHash({
      previousHash: previous,
      organizationId: event.organizationId,
      engagementId: event.engagementId,
      documentId: event.documentId,
      actorId: event.actorId,
      action: event.action,
      outcome: event.outcome,
      detail: event.detail,
      contentHash: event.contentHash,
      createdAt: event.createdAt instanceof Date ? event.createdAt.toISOString() : event.createdAt,
    });
    if (event.previousHash !== previous || event.entryHash !== expected) return index;
    previous = event.entryHash;
  }
  return -1;
}
