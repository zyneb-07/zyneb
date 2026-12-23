/**
 * Background document processing queue.
 *
 * Uploads no longer extract text inline: the upload request stores the bytes
 * and appends a `DocumentJob`, and a worker drains it. That keeps a slow PDF or
 * a large DOCX from holding the client's upload open, and gives the work the
 * reliability the JobQueue already has for reports and connector syncs:
 *
 *  - CLAIM   — an atomic conditional UPDATE flips `pending` → `running` with a
 *              lease, so two workers never process the same document;
 *  - RETRY   — a failure reschedules with exponential backoff
 *              (`documentJobBackoff`); after `maxAttempts` it is parked `dead`;
 *  - RESUME  — `recoverExpiredDocumentLeases` requeues jobs whose worker died
 *              mid-run, so a restart loses nothing;
 *  - REPLAY  — a firm member can retry a dead job from the documents panel.
 *
 * The queue is organization-scoped, not workspace-scoped: client documents
 * belong to an engagement, and this queue must not depend on a workspace row
 * existing for that firm.
 */

import { prisma } from "@/lib/db";
import {
  documentJobBackoff,
  documentJobKey,
  documentJobOutcome,
  nextProcessingState,
  processingSummary,
  type DocumentJobKind,
  type DocumentJobStatus,
  type DocumentProcessingStatus,
} from "@/lib/engine/document-jobs";
import { recordDocumentAudit } from "@/lib/server/document-audit";
import { extractSearchableText, type DocumentTextResult } from "@/lib/server/document-text";
import { readFile } from "@/lib/server/storage";

/** How long a claimed job stays claimed before another worker may recover it. */
export const DOCUMENT_JOB_LEASE_MS = 5 * 60_000;
const BATCH = 5;

export interface DocumentJobRecord {
  id: string;
  organizationId: string;
  engagementId: string;
  documentId: string;
  kind: string;
  attempts: number;
  maxAttempts: number;
}

export interface DocumentJobView {
  id: string;
  documentId: string;
  kind: string;
  status: DocumentJobStatus;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  runAt: string;
  finishedAt: string | null;
}

async function enqueueDocumentJob(input: {
  organizationId: string;
  engagementId: string;
  documentId: string;
  kind: DocumentJobKind;
  version?: number;
  priorityRunAt?: Date;
}): Promise<{ id: string; deduplicated: boolean }> {
  const key = documentJobKey({ documentId: input.documentId, kind: input.kind, version: input.version });
  const existing = await prisma.documentJob.findUnique({ where: { idempotencyKey: key }, select: { id: true } });
  if (existing) return { id: existing.id, deduplicated: true };

  try {
    const job = await prisma.documentJob.create({
      data: {
        organizationId: input.organizationId,
        engagementId: input.engagementId,
        documentId: input.documentId,
        kind: input.kind,
        idempotencyKey: key,
        runAt: input.priorityRunAt ?? new Date(),
      },
      select: { id: true },
    });
    return { id: job.id, deduplicated: false };
  } catch (err) {
    // The unique index is the real guard; the loser of a race is a dedupe.
    if (typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002") {
      const row = await prisma.documentJob.findUnique({ where: { idempotencyKey: key }, select: { id: true } });
      if (row) return { id: row.id, deduplicated: true };
    }
    throw err;
  }
}

/**
 * Queue text extraction for one document. Never throws into the upload path:
 * a queue outage must not reject a file the firm already received.
 */
export async function enqueueDocumentProcessing(input: {
  organizationId: string;
  engagementId: string;
  documentId: string;
  version?: number;
  kind?: DocumentJobKind;
}): Promise<{ id: string } | null> {
  try {
    const job = await enqueueDocumentJob({
      organizationId: input.organizationId,
      engagementId: input.engagementId,
      documentId: input.documentId,
      kind: input.kind ?? "extract-text",
      version: input.version,
    });
    return { id: job.id };
  } catch {
    return null;
  }
}

/** Atomically claim up to `limit` due jobs. */
export async function claimDueDocumentJobs(limit = BATCH, now = new Date()): Promise<DocumentJobRecord[]> {
  const candidates = await prisma.documentJob.findMany({
    where: { status: "pending", runAt: { lte: now } },
    orderBy: [{ runAt: "asc" }, { createdAt: "asc" }],
    take: limit,
    select: { id: true },
  });

  const leaseUntil = new Date(now.getTime() + DOCUMENT_JOB_LEASE_MS);
  const claimed: string[] = [];
  for (const candidate of candidates) {
    const res = await prisma.documentJob.updateMany({
      where: { id: candidate.id, status: "pending", runAt: { lte: now } },
      data: { status: "running", leaseUntil, attempts: { increment: 1 } },
    });
    if (res.count === 1) claimed.push(candidate.id);
  }

  if (claimed.length === 0) return [];
  const rows = await prisma.documentJob.findMany({ where: { id: { in: claimed } } });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return claimed.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    return [
      {
        id: row.id,
        organizationId: row.organizationId,
        engagementId: row.engagementId,
        documentId: row.documentId,
        kind: row.kind,
        attempts: row.attempts,
        maxAttempts: row.maxAttempts,
      },
    ];
  });
}

/** Requeue jobs whose worker died mid-run. */
export async function recoverExpiredDocumentLeases(now = new Date()): Promise<number> {
  const res = await prisma.documentJob.updateMany({
    where: { status: "running", leaseUntil: { lt: now } },
    data: { status: "pending", leaseUntil: null },
  });
  return res.count;
}

async function completeDocumentJob(job: DocumentJobRecord): Promise<void> {
  await prisma.documentJob.update({
    where: { id: job.id },
    data: { status: "done", finishedAt: new Date(), leaseUntil: null, lastError: null },
  });
}

async function failDocumentJob(job: DocumentJobRecord, error: unknown, now = new Date()): Promise<"retry" | "dead"> {
  const message = error instanceof Error ? error.message : String(error);
  const outcome = documentJobOutcome(job.attempts, job.maxAttempts);

  if (outcome === "retry") {
    await prisma.documentJob.update({
      where: { id: job.id },
      data: {
        status: "pending",
        runAt: new Date(now.getTime() + documentJobBackoff(job.attempts)),
        leaseUntil: null,
        lastError: message.slice(0, 2000),
      },
    });
  } else {
    await prisma.documentJob.update({
      where: { id: job.id },
      data: { status: "dead", leaseUntil: null, lastError: message.slice(0, 2000), finishedAt: now },
    });
  }

  const state = nextProcessingState(outcome, message.slice(0, 500));
  await prisma.clientPortalUpload
    .updateMany({
      where: { id: job.documentId },
      data: {
        processingStatus: state.status,
        processingError: state.error,
        processingAttempts: { increment: 1 },
      },
    })
    .catch(() => undefined);

  await recordDocumentAudit({
    organizationId: job.organizationId,
    engagementId: job.engagementId,
    documentId: job.documentId,
    actorId: "system",
    action: "TEXT_EXTRACTED",
    outcome: "failed",
    detail: { kind: job.kind, attempt: job.attempts, outcome, error: message.slice(0, 300) },
  }).catch(() => undefined);

  return outcome;
}

/** Extract search text for one document and store it on the row. */
async function runExtractText(job: DocumentJobRecord): Promise<void> {
  const document = await prisma.clientPortalUpload.findUnique({
    where: { id: job.documentId },
    select: {
      id: true,
      storageKey: true,
      filename: true,
      mimeType: true,
      deletedAt: true,
      purgedAt: true,
    },
  });
  if (!document || document.deletedAt || document.purgedAt) return;

  await prisma.clientPortalUpload.update({
    where: { id: document.id },
    data: { processingStatus: "running" },
  });

  const bytes = await readFile(document.storageKey);
  const extraction: DocumentTextResult = await extractSearchableText({
    bytes,
    filename: document.filename,
    mimeType: document.mimeType,
  });

  await prisma.clientPortalUpload.update({
    where: { id: document.id },
    data: {
      extractedText: extraction.text || null,
      processingStatus: "done",
      processingError: null,
      processingAttempts: { increment: 1 },
      processedAt: new Date(),
    },
  });

  await recordDocumentAudit({
    organizationId: job.organizationId,
    engagementId: job.engagementId,
    documentId: document.id,
    actorId: "system",
    action: "TEXT_EXTRACTED",
    detail: {
      source: extraction.source,
      characters: extraction.text.length,
      truncated: extraction.truncated,
      extractionError: extraction.error,
      attempt: job.attempts,
    },
  }).catch(() => undefined);
}

async function runReindex(job: DocumentJobRecord): Promise<void> {
  // "reindex" re-extracts nothing; it rebuilds the search text from the stored
  // bytes, so a changed extractor can be applied without a fresh upload.
  await runExtractText(job);
}

/**
 * Drain one tick: recover crashed leases, claim due jobs, run each. A job whose
 * document was purged or deleted finishes as done with no work.
 */
export async function drainDocumentJobs(
  now = new Date(),
): Promise<{ recovered: number; claimed: number; done: number; retried: number; dead: number }> {
  const recovered = await recoverExpiredDocumentLeases(now);
  const jobs = await claimDueDocumentJobs(BATCH, now);
  let done = 0;
  let retried = 0;
  let dead = 0;

  for (const job of jobs) {
    try {
      if (job.kind === "extract-text" || job.kind === "reindex") {
        if (job.kind === "reindex") await runReindex(job);
        else await runExtractText(job);
      } else {
        throw new Error(`Unknown document job kind "${job.kind}"`);
      }
      await completeDocumentJob(job);
      done += 1;
    } catch (err) {
      const outcome = await failDocumentJob(job, err, now);
      if (outcome === "retry") retried += 1;
      else dead += 1;
    }
  }

  return { recovered, claimed: jobs.length, done, retried, dead };
}

// ---------------------------------------------------------------------------
// Firm-facing views and replay
// ---------------------------------------------------------------------------

export interface DocumentProcessingView {
  summary: ReturnType<typeof processingSummary>;
  documents: {
    id: string;
    filename: string;
    version: number;
    processingStatus: DocumentProcessingStatus | string;
    processingAttempts: number;
    processingError: string | null;
    processedAt: string | null;
    job: DocumentJobView | null;
  }[];
  jobs: DocumentJobView[];
}

function toJobView(row: {
  id: string;
  documentId: string;
  kind: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  runAt: Date;
  finishedAt: Date | null;
}): DocumentJobView {
  return {
    id: row.id,
    documentId: row.documentId,
    kind: row.kind,
    status: row.status as DocumentJobStatus,
    attempts: row.attempts,
    maxAttempts: row.maxAttempts,
    lastError: row.lastError,
    runAt: row.runAt.toISOString(),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  };
}

/** Per-engagement processing state, including the last job for each document. */
export async function documentProcessingOverview(
  engagement: { id: string; organizationId: string },
): Promise<DocumentProcessingView> {
  const documents = await prisma.clientPortalUpload.findMany({
    where: {
      engagementId: engagement.id,
      organizationId: engagement.organizationId,
      deletedAt: null,
      purgedAt: null,
    },
    orderBy: { uploadedAt: "desc" },
    take: 500,
    select: {
      id: true,
      filename: true,
      version: true,
      processingStatus: true,
      processingAttempts: true,
      processingError: true,
      processedAt: true,
    },
  });

  const jobs = await prisma.documentJob.findMany({
    where: { engagementId: engagement.id, organizationId: engagement.organizationId },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  const latestJob = new Map<string, DocumentJobView>();
  for (const row of jobs) {
    if (!latestJob.has(row.documentId)) latestJob.set(row.documentId, toJobView(row));
  }

  return {
    summary: processingSummary(documents),
    documents: documents.map((document) => ({
      id: document.id,
      filename: document.filename,
      version: document.version,
      processingStatus: document.processingStatus,
      processingAttempts: document.processingAttempts,
      processingError: document.processingError,
      processedAt: document.processedAt ? document.processedAt.toISOString() : null,
      job: latestJob.get(document.id) ?? null,
    })),
    jobs: jobs.map(toJobView),
  };
}

/**
 * Replay one document's failed processing. A dead job is reset in place so the
 * idempotency key stays the same; a missing job is created. The document goes
 * back to `pending` immediately so the panel reflects the retry.
 */
export async function retryDocumentProcessing(
  engagement: { id: string; organizationId: string },
  documentId: string,
  actorId: string,
): Promise<{ queued: boolean; jobId: string | null; detail: string }> {
  const document = await prisma.clientPortalUpload.findFirst({
    where: {
      id: documentId,
      engagementId: engagement.id,
      organizationId: engagement.organizationId,
      deletedAt: null,
      purgedAt: null,
    },
    select: { id: true, version: true },
  });
  if (!document) return { queued: false, jobId: null, detail: "Document not found." };

  const key = documentJobKey({ documentId: document.id, kind: "extract-text", version: document.version });
  const existing = await prisma.documentJob.findUnique({ where: { idempotencyKey: key } });

  let jobId: string;
  if (existing) {
    if (existing.status === "pending" || existing.status === "running") {
      return { queued: false, jobId: existing.id, detail: "Processing is already queued." };
    }
    await prisma.documentJob.update({
      where: { id: existing.id },
      data: {
        status: "pending",
        attempts: 0,
        runAt: new Date(),
        leaseUntil: null,
        finishedAt: null,
        lastError: `replayed by ${actorId}`,
      },
    });
    jobId = existing.id;
  } else {
    const created = await prisma.documentJob.create({
      data: {
        organizationId: engagement.organizationId,
        engagementId: engagement.id,
        documentId: document.id,
        kind: "extract-text",
        idempotencyKey: key,
      },
      select: { id: true },
    });
    jobId = created.id;
  }

  await prisma.clientPortalUpload.update({
    where: { id: document.id },
    data: { processingStatus: "pending", processingError: null },
  });

  await recordDocumentAudit({
    organizationId: engagement.organizationId,
    engagementId: engagement.id,
    documentId: document.id,
    actorId,
    action: "REPROCESS_QUEUED",
    detail: { jobId, version: document.version },
  }).catch(() => undefined);

  return { queued: true, jobId, detail: "Processing queued again." };
}
