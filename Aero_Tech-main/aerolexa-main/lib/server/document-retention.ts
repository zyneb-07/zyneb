/**
 * Document retention and compliance controls.
 *
 * The jurisdiction floor (lib/server/jurisdiction.ts) decides the earliest
 * purge instant. A firm may extend that window or place a legal hold, never
 * shorten it below the floor. A purge removes the stored bytes and soft-deletes
 * the row, but the document audit trail is never deleted — it is the evidence
 * that the document existed, who saw it and when it was removed.
 */

import { ApiError, type AuthContext } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import {
  documentRetentionView,
  planDocumentPurge,
  type DocumentRetentionView,
} from "@/lib/engine/document-retention";
import { recordDocumentAudit } from "@/lib/server/document-audit";
import { requireEngagementRole } from "@/lib/server/engagement";
import { retentionUntilFor } from "@/lib/server/jurisdiction";
import { deleteFile } from "@/lib/server/storage";

export interface DocumentRetentionRow {
  id: string;
  filename: string;
  version: number;
  sizeBytes: number;
  uploadedAt: string;
  retention: DocumentRetentionView;
}

export interface DocumentRetentionOverview {
  engagementId: string;
  jurisdiction: string;
  retentionFloorDays: number;
  counts: {
    total: number;
    active: number;
    due: number;
    legalHold: number;
    purged: number;
  };
  documents: DocumentRetentionRow[];
}

function toRow(document: {
  id: string;
  filename: string;
  version: number;
  sizeBytes: number;
  uploadedAt: Date;
  retentionUntil: Date | null;
  legalHold: boolean;
  deletedAt: Date | null;
  purgedAt: Date | null;
}): DocumentRetentionRow {
  return {
    id: document.id,
    filename: document.filename,
    version: document.version,
    sizeBytes: document.sizeBytes,
    uploadedAt: document.uploadedAt.toISOString(),
    retention: documentRetentionView({
      uploadedAt: document.uploadedAt,
      retentionUntil: document.retentionUntil,
      legalHold: document.legalHold,
      deletedAt: document.deletedAt,
      purgedAt: document.purgedAt,
    }),
  };
}

/** Retention posture for every live document in one engagement. */
export async function documentRetentionOverview(
  ctx: AuthContext,
  engagementId: string,
): Promise<DocumentRetentionOverview> {
  const { engagement } = await requireEngagementRole(ctx, engagementId, "ASSISTANT");
  const documents = await prisma.clientPortalUpload.findMany({
    where: { engagementId: engagement.id, organizationId: engagement.organizationId },
    orderBy: { uploadedAt: "desc" },
    take: 2000,
  });
  const rows = documents.map(toRow);
  const jurisdiction = engagement.jurisdiction ?? "IN";
  const floor = retentionUntilFor(jurisdiction, new Date());
  return {
    engagementId: engagement.id,
    jurisdiction,
    retentionFloorDays: Math.max(0, Math.round((floor.getTime() - Date.now()) / 86_400_000)),
    counts: {
      total: rows.length,
      active: rows.filter((row) => row.retention.state === "active").length,
      due: rows.filter((row) => row.retention.state === "due").length,
      legalHold: rows.filter((row) => row.retention.state === "legal-hold").length,
      purged: rows.filter((row) => row.retention.state === "purged").length,
    },
    documents: rows,
  };
}

export interface UpdateDocumentRetentionInput {
  legalHold?: boolean;
  retentionUntil?: string | null;
  reason: string;
}

/**
 * Extend retention or set a legal hold on one document. The statutory floor is
 * enforced here: a requested date earlier than the floor is refused rather than
 * quietly moved up to it.
 */
export async function updateDocumentRetention(
  ctx: AuthContext,
  engagementId: string,
  documentId: string,
  input: UpdateDocumentRetentionInput,
): Promise<DocumentRetentionRow> {
  const { role, engagement } = await requireEngagementRole(ctx, engagementId, "MANAGER");
  const reason = (input.reason ?? "").trim();
  if (reason.length < 3) {
    throw new ApiError(400, "VALIDATION", "Record the reason for this retention change.");
  }

  const document = await prisma.clientPortalUpload.findFirst({
    where: { id: documentId, engagementId: engagement.id, organizationId: engagement.organizationId },
  });
  if (!document) throw new ApiError(404, "NOT_FOUND", "Document not found.");

  const data: {
    legalHold?: boolean;
    retentionUntil?: Date | null;
  } = {};
  let action: "RETENTION_SET" | "LEGAL_HOLD_SET" | "LEGAL_HOLD_RELEASED" = "RETENTION_SET";

  if (input.legalHold !== undefined) {
    data.legalHold = input.legalHold;
    action = input.legalHold ? "LEGAL_HOLD_SET" : "LEGAL_HOLD_RELEASED";
    if (!input.legalHold) {
      // Releasing a hold does not erase the retention window; it only re-opens
      // purge eligibility once the window has passed.
      data.retentionUntil = document.retentionUntil ?? floorFor(engagement.jurisdiction, document.uploadedAt);
    }
  }

  if (input.retentionUntil !== undefined) {
    action = input.legalHold === true ? action : "RETENTION_SET";
    if (input.retentionUntil === null) {
      data.retentionUntil = floorFor(engagement.jurisdiction, document.uploadedAt);
    } else {
      const requested = new Date(input.retentionUntil);
      if (Number.isNaN(requested.getTime())) {
        throw new ApiError(400, "VALIDATION", "retentionUntil must be an ISO date or null.");
      }
      const floor = floorFor(engagement.jurisdiction, document.uploadedAt);
      if (requested.getTime() < floor.getTime()) {
        throw new ApiError(
          400,
          "RETENTION_BELOW_FLOOR",
          `Retention cannot end before the ${engagement.jurisdiction} floor (${floor.toISOString().slice(0, 10)}).`,
        );
      }
      data.retentionUntil = requested;
    }
  }

  if (Object.keys(data).length === 0) {
    throw new ApiError(400, "VALIDATION", "Set legalHold or retentionUntil.");
  }

  const updated = await prisma.clientPortalUpload.update({
    where: { id: document.id },
    data,
  });

  await recordDocumentAudit({
    organizationId: engagement.organizationId,
    engagementId: engagement.id,
    documentId: document.id,
    actorId: ctx.user.id,
    action,
    detail: {
      reason,
      role,
      legalHold: updated.legalHold,
      retentionUntil: updated.retentionUntil ? updated.retentionUntil.toISOString() : null,
    },
  });

  return toRow(updated);
}

function floorFor(jurisdiction: string | null | undefined, uploadedAt: Date): Date {
  return retentionUntilFor(jurisdiction, uploadedAt);
}

export interface PurgePlanView {
  dryRun: boolean;
  eligible: string[];
  blocked: Record<string, string>;
  purged: number;
  failures: { documentId: string; error: string }[];
}

/**
 * Purge documents whose retention window has passed.
 *
 * A legal hold always wins. A file whose bytes cannot be removed is left in
 * place with a PURGE_FAILED audit entry rather than being marked purged, so the
 * database never claims to have erased something it did not.
 */
export async function purgeExpiredDocuments(
  ctx: AuthContext,
  engagementId: string,
  input: { reason: string; dryRun?: boolean },
): Promise<PurgePlanView> {
  const { role, engagement } = await requireEngagementRole(ctx, engagementId, "PARTNER");
  const reason = (input.reason ?? "").trim();
  if (reason.length < 3) {
    throw new ApiError(400, "VALIDATION", "Record the reason for this purge.");
  }

  const documents = await prisma.clientPortalUpload.findMany({
    where: {
      engagementId: engagement.id,
      organizationId: engagement.organizationId,
      deletedAt: null,
      purgedAt: null,
    },
    orderBy: { uploadedAt: "asc" },
    take: 5000,
  });

  const rows = documents.map(toRow);
  const plan = planDocumentPurge(rows.map((row) => ({ id: row.id, retention: row.retention })));
  const dryRun = input.dryRun !== false;

  if (dryRun) {
    return { dryRun: true, eligible: plan.eligible, blocked: plan.blocked, purged: 0, failures: [] };
  }

  const failures: { documentId: string; error: string }[] = [];
  let purged = 0;

  for (const documentId of plan.eligible) {
    const document = documents.find((row) => row.id === documentId);
    if (!document) continue;
    try {
      const versions = await prisma.documentVersion.findMany({
        where: { documentId: document.id },
        select: { storageKey: true },
      });
      const keys = new Set([document.storageKey, ...versions.map((row) => row.storageKey)]);
      for (const key of keys) await deleteFile(key);

      await prisma.clientPortalUpload.update({
        where: { id: document.id },
        data: { deletedAt: new Date(), purgedAt: new Date(), extractedText: null },
      });
      await recordDocumentAudit({
        organizationId: engagement.organizationId,
        engagementId: engagement.id,
        documentId: document.id,
        actorId: ctx.user.id,
        action: "PURGED",
        detail: { reason, role, versions: versions.length, storageKeys: keys.size },
        contentHash: document.sha256,
      });
      purged += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "purge failed";
      failures.push({ documentId: document.id, error: message });
      await recordDocumentAudit({
        organizationId: engagement.organizationId,
        engagementId: engagement.id,
        documentId: document.id,
        actorId: ctx.user.id,
        action: "PURGE_FAILED",
        outcome: "failed",
        detail: { reason, error: message },
        contentHash: document.sha256,
      }).catch(() => undefined);
    }
  }

  return { dryRun: false, eligible: plan.eligible, blocked: plan.blocked, purged, failures };
}

/**
 * Scheduled sweep across every organization. Used by the daily retention job.
 * Honors each document's legal hold and never deletes the audit trail.
 */
// TENANCY_GLOBAL_MARKER: tenancy-audit: global-operator - document retention sweep runs across all organizations
export async function runDocumentRetentionSweep(
  now: Date = new Date(),
  opts: { dryRun?: boolean; actorId?: string } = {},
): Promise<{ ranAt: string; due: number; purged: number; failed: number }> {
  const due = await prisma.clientPortalUpload.findMany({
    where: {
      retentionUntil: { not: null, lte: now },
      legalHold: false,
      deletedAt: null,
      purgedAt: null,
    },
    select: { id: true, organizationId: true, engagementId: true, storageKey: true, sha256: true },
    take: 5000,
  });

  if (opts.dryRun) return { ranAt: now.toISOString(), due: due.length, purged: 0, failed: 0 };

  let purged = 0;
  let failed = 0;
  for (const document of due) {
    try {
      const versions = await prisma.documentVersion.findMany({
        where: { documentId: document.id },
        select: { storageKey: true },
      });
      const keys = new Set([document.storageKey, ...versions.map((row) => row.storageKey)]);
      for (const key of keys) await deleteFile(key);
      await prisma.clientPortalUpload.update({
        where: { id: document.id },
        data: { deletedAt: now, purgedAt: now, extractedText: null },
      });
      await recordDocumentAudit({
        organizationId: document.organizationId,
        engagementId: document.engagementId,
        documentId: document.id,
        actorId: opts.actorId ?? "system",
        action: "PURGED",
        detail: { reason: "Scheduled retention sweep", versions: versions.length, storageKeys: keys.size },
        contentHash: document.sha256,
      });
      purged += 1;
    } catch {
      failed += 1;
    }
  }

  return { ranAt: now.toISOString(), due: due.length, purged, failed };
}
