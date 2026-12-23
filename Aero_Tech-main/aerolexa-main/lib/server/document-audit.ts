/**
 * Append-only document-processing audit trail.
 *
 * Every receipt, scan, version, retention change, download and purge writes one
 * DocumentAuditEvent row. Rows are never updated or deleted. Each row carries
 * the hash of the previous row for the same engagement, so a removed or edited
 * row breaks the chain and is detectable with verifyDocumentAuditChain().
 *
 * The hash covers the event fields and the previous hash, and is stored on the
 * row. This is tamper-evidence, not tamper-proofing: an attacker who can write
 * the table can rewrite the chain, but a routine edit or delete shows up.
 */

import type { AuthContext } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { computeDocumentAuditHash, verifyDocumentAuditChain } from "@/lib/engine/document-audit";
import { stringifyJson } from "@/lib/json";
import { requireEngagementRole } from "@/lib/server/engagement";

export { computeDocumentAuditHash, verifyDocumentAuditChain } from "@/lib/engine/document-audit";

export type DocumentAuditAction =
  | "RECEIVED"
  | "MALWARE_BLOCKED"
  | "SCANNED_CLEAN"
  | "SCAN_UNAVAILABLE"
  | "DUPLICATE"
  | "VERSION_CREATED"
  | "VERSION_RESTORED"
  | "TEXT_EXTRACTED"
  | "REPROCESS_QUEUED"
  | "RETENTION_SET"
  | "LEGAL_HOLD_SET"
  | "LEGAL_HOLD_RELEASED"
  | "DOWNLOADED"
  | "PURGED"
  | "PURGE_FAILED";

export type DocumentAuditOutcome = "success" | "blocked" | "failed";

export interface DocumentAuditInput {
  organizationId: string;
  engagementId?: string | null;
  documentId?: string | null;
  actorId?: string | null;
  action: DocumentAuditAction;
  outcome?: DocumentAuditOutcome;
  detail?: Record<string, unknown>;
  contentHash?: string | null;
}

export interface DocumentAuditView {
  id: string;
  organizationId: string;
  engagementId: string | null;
  documentId: string | null;
  actorId: string | null;
  action: string;
  outcome: string;
  detail: Record<string, unknown>;
  contentHash: string | null;
  previousHash: string | null;
  entryHash: string;
  createdAt: string;
}

/** Append one audit event and return its id + hash. */
export async function recordDocumentAudit(
  input: DocumentAuditInput,
): Promise<{ id: string; entryHash: string }> {
  const createdAt = new Date();
  const detail = stringifyJson(input.detail ?? {});
  const previous = await prisma.documentAuditEvent.findFirst({
    where: {
      organizationId: input.organizationId,
      engagementId: input.engagementId ?? null,
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { entryHash: true },
  });

  const entryHash = computeDocumentAuditHash({
    previousHash: previous?.entryHash ?? null,
    organizationId: input.organizationId,
    engagementId: input.engagementId ?? null,
    documentId: input.documentId ?? null,
    actorId: input.actorId ?? null,
    action: input.action,
    outcome: input.outcome ?? "success",
    detail,
    contentHash: input.contentHash ?? null,
    createdAt: createdAt.toISOString(),
  });

  const row = await prisma.documentAuditEvent.create({
    data: {
      organizationId: input.organizationId,
      engagementId: input.engagementId ?? null,
      documentId: input.documentId ?? null,
      actorId: input.actorId ?? null,
      action: input.action,
      outcome: input.outcome ?? "success",
      detail,
      contentHash: input.contentHash ?? null,
      previousHash: previous?.entryHash ?? null,
      entryHash,
      createdAt,
    },
  });
  return { id: row.id, entryHash };
}

function toView(row: {
  id: string;
  organizationId: string;
  engagementId: string | null;
  documentId: string | null;
  actorId: string | null;
  action: string;
  outcome: string;
  detail: string;
  contentHash: string | null;
  previousHash: string | null;
  entryHash: string;
  createdAt: Date;
}): DocumentAuditView {
  let detail: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(row.detail);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      detail = parsed as Record<string, unknown>;
    }
  } catch {
    detail = {};
  }
  return {
    id: row.id,
    organizationId: row.organizationId,
    engagementId: row.engagementId,
    documentId: row.documentId,
    actorId: row.actorId,
    action: row.action,
    outcome: row.outcome,
    detail,
    contentHash: row.contentHash,
    previousHash: row.previousHash,
    entryHash: row.entryHash,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface DocumentAuditQuery {
  documentId?: string;
  action?: string;
  limit?: number;
}

/** Audit trail for one engagement, newest first, plus chain verification. */
export async function listDocumentAudit(
  ctx: AuthContext,
  engagementId: string,
  query: DocumentAuditQuery = {},
): Promise<{ events: DocumentAuditView[]; chainValid: boolean; brokenAt: number | null }> {
  const { engagement } = await requireEngagementRole(ctx, engagementId, "ASSISTANT");
  const limit = Math.min(Math.max(query.limit ?? 200, 1), 1000);
  const rows = await prisma.documentAuditEvent.findMany({
    where: {
      organizationId: engagement.organizationId,
      engagementId: engagement.id,
      ...(query.documentId ? { documentId: query.documentId } : {}),
      ...(query.action ? { action: query.action } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });

  // Verification needs the whole chain, not the truncated page.
  const chainRows = await prisma.documentAuditEvent.findMany({
    where: { organizationId: engagement.organizationId, engagementId: engagement.id },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      previousHash: true,
      entryHash: true,
      organizationId: true,
      engagementId: true,
      documentId: true,
      actorId: true,
      action: true,
      outcome: true,
      detail: true,
      contentHash: true,
      createdAt: true,
    },
  });
  const brokenAt = verifyDocumentAuditChain(chainRows);

  return {
    events: rows.map(toView),
    chainValid: brokenAt === -1,
    brokenAt: brokenAt === -1 ? null : brokenAt,
  };
}
