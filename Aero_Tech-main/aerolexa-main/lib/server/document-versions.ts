/**
 * Document version management.
 *
 * A client re-sending a corrected file must not overwrite the version the firm
 * already reviewed. The ClientPortalUpload row is the current pointer; every
 * revision appends an immutable DocumentVersion row with its own stored bytes,
 * hash and uploader. Restoring an old version appends a new version, so history
 * is never rewritten.
 */

import { ApiError, type AuthContext } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { documentRetentionView, type DocumentRetentionView } from "@/lib/engine/document-retention";
import { recordDocumentAudit } from "@/lib/server/document-audit";
import { enqueueDocumentProcessing } from "@/lib/server/document-jobs";
import { requireEngagementRole } from "@/lib/server/engagement";
import { readFile } from "@/lib/server/storage";

export interface DocumentVersionView {
  id: string;
  documentId: string;
  version: number;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  note: string | null;
  uploadedById: string | null;
  createdAt: string;
  current: boolean;
}

export interface AppendDocumentVersionInput {
  organizationId: string;
  engagementId: string;
  documentId: string;
  version: number;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  sha256: string;
  note?: string | null;
  uploadedById?: string | null;
}

/** Append one immutable revision. Internal: callers own the transaction. */
export async function appendDocumentVersion(
  input: AppendDocumentVersionInput,
): Promise<{ id: string; version: number }> {
  const row = await prisma.documentVersion.create({
    data: {
      organizationId: input.organizationId,
      engagementId: input.engagementId,
      documentId: input.documentId,
      version: input.version,
      filename: input.filename,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      storageKey: input.storageKey,
      sha256: input.sha256,
      note: input.note?.trim().slice(0, 1000) || null,
      uploadedById: input.uploadedById ?? null,
    },
  });
  return { id: row.id, version: row.version };
}

async function requireDocument(ctx: AuthContext, engagementId: string, documentId: string) {
  const { engagement } = await requireEngagementRole(ctx, engagementId, "ASSISTANT");
  const document = await prisma.clientPortalUpload.findFirst({
    where: { id: documentId, engagementId: engagement.id, organizationId: engagement.organizationId },
  });
  if (!document) throw new ApiError(404, "NOT_FOUND", "Document not found.");
  return { engagement, document };
}

export interface EngagementDocumentView {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  category: string;
  note: string | null;
  version: number;
  uploadedAt: string;
  retention: DocumentRetentionView;
  versions: DocumentVersionView[];
}

/** One document with its current state and full version history. */
export async function getEngagementDocument(
  ctx: AuthContext,
  engagementId: string,
  documentId: string,
): Promise<EngagementDocumentView> {
  const { document } = await requireDocument(ctx, engagementId, documentId);
  const versions = await listDocumentVersions(ctx, engagementId, documentId);
  return {
    id: document.id,
    filename: document.filename,
    mimeType: document.mimeType,
    sizeBytes: document.sizeBytes,
    sha256: document.sha256,
    category: document.category,
    note: document.note,
    version: document.version,
    uploadedAt: document.uploadedAt.toISOString(),
    retention: documentRetentionView({
      uploadedAt: document.uploadedAt,
      retentionUntil: document.retentionUntil,
      legalHold: document.legalHold,
      deletedAt: document.deletedAt,
      purgedAt: document.purgedAt,
    }),
    versions,
  };
}

/** Read the stored bytes of one historical version (download evidence is audited). */
export async function readDocumentVersionFile(
  ctx: AuthContext,
  engagementId: string,
  documentId: string,
  versionId: string,
): Promise<{ filename: string; mimeType: string; bytes: Buffer; version: number }> {
  const { engagement, document } = await requireDocument(ctx, engagementId, documentId);
  const version = await prisma.documentVersion.findFirst({
    where: { id: versionId, documentId: document.id, engagementId: engagement.id },
  });
  if (!version) throw new ApiError(404, "NOT_FOUND", "Document version not found.");
  const bytes = await readFile(version.storageKey);
  await recordDocumentAudit({
    organizationId: engagement.organizationId,
    engagementId: engagement.id,
    documentId: document.id,
    actorId: ctx.user.id,
    action: "DOWNLOADED",
    detail: { filename: version.filename, version: version.version, sizeBytes: bytes.length },
    contentHash: version.sha256,
  }).catch(() => undefined);
  return { filename: version.filename, mimeType: version.mimeType, bytes, version: version.version };
}

/** Version history, newest first. */
export async function listDocumentVersions(
  ctx: AuthContext,
  engagementId: string,
  documentId: string,
): Promise<DocumentVersionView[]> {
  const { engagement, document } = await requireDocument(ctx, engagementId, documentId);
  const rows = await prisma.documentVersion.findMany({
    where: { documentId: document.id, engagementId: engagement.id },
    orderBy: { version: "desc" },
    take: 200,
  });
  return rows.map((row) => ({
    id: row.id,
    documentId: row.documentId,
    version: row.version,
    filename: row.filename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    note: row.note,
    uploadedById: row.uploadedById,
    createdAt: row.createdAt.toISOString(),
    current: row.version === document.version,
  }));
}

/**
 * Make an older version current again. This appends a new revision that copies
 * the chosen version's metadata and bytes, so an auditor can see the restore in
 * the history rather than a silent rollback.
 */
export async function restoreDocumentVersion(
  ctx: AuthContext,
  engagementId: string,
  documentId: string,
  versionId: string,
): Promise<DocumentVersionView> {
  const { engagement, document } = await requireDocument(ctx, engagementId, documentId);
  const { role } = await requireEngagementRole(ctx, engagementId, "MANAGER");

  const version = await prisma.documentVersion.findFirst({
    where: { id: versionId, documentId: document.id, engagementId: engagement.id },
  });
  if (!version) throw new ApiError(404, "NOT_FOUND", "Document version not found.");

  const latest = await prisma.documentVersion.findFirst({
    where: { documentId: document.id },
    orderBy: { version: "desc" },
    select: { version: true },
  });
  const nextVersion = (latest?.version ?? document.version) + 1;

  const created = await prisma.$transaction(async (tx) => {
    await tx.clientPortalUpload.update({
      where: { id: document.id },
      data: {
        filename: version.filename,
        mimeType: version.mimeType,
        sizeBytes: version.sizeBytes,
        storageKey: version.storageKey,
        sha256: version.sha256,
        contentHash: version.sha256,
        note: version.note,
        version: nextVersion,
        // The restored bytes need their own extraction pass.
        extractedText: null,
        processingStatus: "pending",
        processingError: null,
        deletedAt: null,
        purgedAt: null,
      },
    });
    return tx.documentVersion.create({
      data: {
        organizationId: engagement.organizationId,
        engagementId: engagement.id,
        documentId: document.id,
        version: nextVersion,
        filename: version.filename,
        mimeType: version.mimeType,
        sizeBytes: version.sizeBytes,
        storageKey: version.storageKey,
        sha256: version.sha256,
        note: `Restored from version ${version.version}`,
        uploadedById: ctx.user.id,
      },
    });
  });

  await recordDocumentAudit({
    organizationId: engagement.organizationId,
    engagementId: engagement.id,
    documentId: document.id,
    actorId: ctx.user.id,
    action: "VERSION_RESTORED",
    detail: {
      restoredFrom: version.version,
      newVersion: created.version,
      role,
      sha256: version.sha256,
    },
    contentHash: version.sha256,
  });

  await enqueueDocumentProcessing({
    organizationId: engagement.organizationId,
    engagementId: engagement.id,
    documentId: document.id,
    version: created.version,
  });

  return {
    id: created.id,
    documentId: created.documentId,
    version: created.version,
    filename: created.filename,
    mimeType: created.mimeType,
    sizeBytes: created.sizeBytes,
    sha256: created.sha256,
    note: created.note,
    uploadedById: created.uploadedById,
    createdAt: created.createdAt.toISOString(),
    current: true,
  };
}
