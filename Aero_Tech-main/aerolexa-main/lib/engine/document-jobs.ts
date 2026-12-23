/**
 * Document processing — pure rules.
 *
 * The background queue itself is storage work (lib/server/document-jobs.ts).
 * Everything that decides *what* happens is here so it can be tested without a
 * database: retry backoff, retry-versus-dead-letter, the processing status a
 * document ends in, and the chunk arithmetic for large uploads.
 *
 * The retry shape mirrors lib/server/queue.ts (base 1 minute, doubling, capped
 * at 1 hour) but without jitter: a document job's schedule must be
 * reproducible in a test.
 */

export type DocumentJobKind = "extract-text" | "reindex";
export type DocumentJobStatus = "pending" | "running" | "done" | "dead";
export type DocumentProcessingStatus = "pending" | "running" | "done" | "failed";

const MINUTE_MS = 60_000;
const MAX_BACKOFF_MS = 60 * MINUTE_MS;

/** Delay before the next attempt. `attempts` is the number already made. */
export function documentJobBackoff(attempts: number): number {
  const step = Math.max(1, Math.min(attempts, 10));
  return Math.min(MINUTE_MS * 2 ** (step - 1), MAX_BACKOFF_MS);
}

/**
 * Whether a failed attempt may run again. The attempt counter is incremented
 * when the job is claimed, so `attempts >= maxAttempts` means the budget is
 * spent and the job must be parked, never retried silently.
 */
export function documentJobOutcome(attempts: number, maxAttempts: number): "retry" | "dead" {
  return attempts >= Math.max(1, maxAttempts) ? "dead" : "retry";
}

/** Map an attempt result to the document's user-facing processing status. */
export function nextProcessingState(
  outcome: "retry" | "dead" | "done",
  error: string | null,
): { status: DocumentProcessingStatus; error: string | null } {
  if (outcome === "done") return { status: "done", error: null };
  // A retry is still in flight: the document is pending, not failed, so the
  // UI does not show an error for a transient miss.
  if (outcome === "retry") return { status: "pending", error };
  return { status: "failed", error };
}

export function isDocumentJobKind(value: string): value is DocumentJobKind {
  return value === "extract-text" || value === "reindex";
}

/** Stable key so a re-enqueue of the same work never runs twice. */
export function documentJobKey(input: {
  documentId: string;
  kind: DocumentJobKind;
  version?: number;
}): string {
  return `doc-${input.documentId}-${input.kind}-${input.version ?? 1}`;
}

/** Counts for the engagement-level processing panel. */
export function processingSummary(
  documents: { processingStatus: string }[],
): Record<DocumentProcessingStatus, number> & { total: number } {
  const counts: Record<DocumentProcessingStatus, number> = { pending: 0, running: 0, done: 0, failed: 0 };
  for (const document of documents) {
    const status = document.processingStatus as DocumentProcessingStatus;
    if (status in counts) counts[status] += 1;
  }
  return { ...counts, total: documents.length };
}

// ---------------------------------------------------------------------------
// Chunked upload arithmetic
// ---------------------------------------------------------------------------

/** Default chunk size (5 MB). Small enough for a phone, large enough to matter. */
export const DEFAULT_CHUNK_BYTES = 5 * 1024 * 1024;
/** Largest file a chunked upload may assemble (100 MB by default). */
export const DEFAULT_MAX_CHUNKED_BYTES = 100 * 1024 * 1024;

export function chunkCount(sizeBytes: number, chunkBytes = DEFAULT_CHUNK_BYTES): number {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return 0;
  return Math.ceil(sizeBytes / Math.max(1, chunkBytes));
}

export interface ChunkUploadProgress {
  received: number;
  total: number;
  receivedBytes: number;
  sizeBytes: number;
  percent: number;
  complete: boolean;
}

/** Progress for one upload session. Chunks may arrive out of order. */
export function chunkProgress(input: {
  receivedIndexes: number[];
  sizeBytes: number;
  totalChunks: number;
}): ChunkUploadProgress {
  const received = new Set(input.receivedIndexes.filter((index) => index >= 0 && index < input.totalChunks)).size;
  const total = Math.max(1, input.totalChunks);
  const receivedBytes = Math.round((input.sizeBytes * received) / total);
  return {
    received,
    total,
    receivedBytes: Math.min(receivedBytes, input.sizeBytes),
    // The last chunk can be short; report the declared size, not a guess.
    sizeBytes: input.sizeBytes,
    percent: Math.min(100, Math.round((received / total) * 100)),
    complete: received >= total,
  };
}

/** Validate the metadata a client sends to start a session. */
export function validateUploadSession(input: {
  filename: string;
  sizeBytes: number;
  maxBytes?: number;
}): { ok: true } | { ok: false; reason: string } {
  const maxBytes = input.maxBytes ?? DEFAULT_MAX_CHUNKED_BYTES;
  if (!input.filename || !input.filename.trim()) return { ok: false, reason: "A filename is required." };
  if (!Number.isInteger(input.sizeBytes) || input.sizeBytes <= 0) {
    return { ok: false, reason: "File size must be a positive whole number of bytes." };
  }
  if (input.sizeBytes > maxBytes) {
    return { ok: false, reason: `Files must be ${Math.round(maxBytes / 1024 / 1024)} MB or smaller.` };
  }
  return { ok: true };
}
