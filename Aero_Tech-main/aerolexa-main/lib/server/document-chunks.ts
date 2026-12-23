/**
 * Chunked uploads for large client documents.
 *
 * A phone on a weak link drops a 100 MB connection long before the last byte.
 * This module splits the file into fixed-size chunks, stores each independently
 * and assembles them only when every chunk is present:
 *
 *   start   — validate the metadata, return the session id + chunk size;
 *   append  — store one chunk (any order, one write each);
 *   status  — probe which chunks exist so the client can resume;
 *   complete— assemble, verify the declared size, then hand the bytes to the
 *             normal portal upload path (same scan, dedupe, version, audit).
 *
 * Chunk bytes live under a token hash, so another portal link cannot address
 * them, and every call re-resolves the link (a revoked link stops working at
 * once). Nothing is written to the engagement until `complete` succeeds, so an
 * abandoned session leaves no document behind.
 */

import { randomBytes } from "node:crypto";

import { ApiError } from "@/lib/auth/guard";
import {
  DEFAULT_CHUNK_BYTES,
  DEFAULT_MAX_CHUNKED_BYTES,
  chunkCount,
  chunkProgress,
  validateUploadSession,
  type ChunkUploadProgress,
} from "@/lib/engine/document-jobs";
import {
  MAX_PORTAL_UPLOAD_BYTES,
  hashPortalToken,
  resolvePortalToken,
  sanitizeUploadFilename,
  savePortalUpload,
  type PortalUploadResult,
} from "@/lib/server/client-portal";
import { deleteFile, readFile, saveFile } from "@/lib/server/storage";

/** Session metadata sent back to the client. */
export interface ChunkSessionView {
  sessionId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  chunkBytes: number;
  totalChunks: number;
  maxBytes: number;
}

interface ChunkManifest extends ChunkSessionView {
  tokenHash: string;
  createdAt: string;
}

/** Largest file a chunked upload accepts, env-overridable for big firms. */
export function maxChunkedUploadBytes(): number {
  const raw = Number(process.env.MAX_CHUNKED_UPLOAD_BYTES);
  if (Number.isFinite(raw) && raw > MAX_PORTAL_UPLOAD_BYTES) return raw;
  return DEFAULT_MAX_CHUNKED_BYTES;
}

function chunkSize(): number {
  const raw = Number(process.env.CHUNK_UPLOAD_BYTES);
  if (Number.isFinite(raw) && raw >= 64 * 1024) return raw;
  return DEFAULT_CHUNK_BYTES;
}

function sessionPrefix(tokenHash: string, sessionId: string): string {
  return `tmp/portal-uploads/${tokenHash}/${sessionId}`;
}

function manifestKey(tokenHash: string, sessionId: string): string {
  return `${sessionPrefix(tokenHash, sessionId)}/manifest.json`;
}

function chunkKey(tokenHash: string, sessionId: string, index: number): string {
  return `${sessionPrefix(tokenHash, sessionId)}/chunk-${index}.part`;
}

function assertSessionId(value: string): string {
  if (!/^[a-f0-9]{32}$/.test(value)) {
    throw new ApiError(404, "NOT_FOUND", "Upload session not found.");
  }
  return value;
}

async function readManifest(raw: string, sessionId: string): Promise<{ tokenHash: string; manifest: ChunkManifest }> {
  // Re-resolving rejects an expired or revoked link before any byte is read.
  await resolvePortalToken(raw);
  const tokenHash = hashPortalToken(raw);
  let manifest: ChunkManifest;
  try {
    const bytes = await readFile(manifestKey(tokenHash, assertSessionId(sessionId)));
    manifest = JSON.parse(bytes.toString("utf8")) as ChunkManifest;
  } catch {
    throw new ApiError(404, "NOT_FOUND", "Upload session not found.");
  }
  if (manifest.tokenHash !== tokenHash || manifest.sessionId !== sessionId) {
    throw new ApiError(404, "NOT_FOUND", "Upload session not found.");
  }
  return { tokenHash, manifest };
}

/** Probe which chunk indexes are stored. */
async function receivedChunks(tokenHash: string, sessionId: string, totalChunks: number): Promise<number[]> {
  const received: number[] = [];
  for (let index = 0; index < totalChunks; index += 1) {
    try {
      await readFile(chunkKey(tokenHash, sessionId, index));
      received.push(index);
    } catch {
      // Missing chunk: the client may still send it.
    }
  }
  return received;
}

/** Start a session. Validates the link, filename type and declared size. */
export async function startChunkedUpload(
  raw: string,
  input: { filename: string; mimeType: string; sizeBytes: number },
): Promise<ChunkSessionView> {
  await resolvePortalToken(raw);

  const filename = sanitizeUploadFilename(input.filename);
  const extension = filename.split(".").pop()?.toLowerCase() ?? "";
  if (!new Set(["pdf", "png", "jpg", "jpeg", "csv", "xlsx", "docx", "doc"]).has(extension)) {
    throw new ApiError(400, "UNSUPPORTED_FILE", "Upload a PDF, image, CSV, XLSX or Word document.");
  }

  const maxBytes = maxChunkedUploadBytes();
  const check = validateUploadSession({ filename, sizeBytes: input.sizeBytes, maxBytes });
  if (!check.ok) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", check.reason);
  }

  const chunkBytes = chunkSize();
  const totalChunks = chunkCount(input.sizeBytes, chunkBytes);
  const sessionId = randomBytes(16).toString("hex");
  const tokenHash = hashPortalToken(raw);

  const manifest: ChunkManifest = {
    sessionId,
    tokenHash,
    filename,
    mimeType: (input.mimeType || "application/octet-stream").toLowerCase().split(";")[0]!.trim(),
    sizeBytes: input.sizeBytes,
    chunkBytes,
    totalChunks,
    maxBytes,
    createdAt: new Date().toISOString(),
  };
  await saveFile(manifestKey(tokenHash, sessionId), JSON.stringify(manifest));

  return {
    sessionId,
    filename,
    mimeType: manifest.mimeType,
    sizeBytes: manifest.sizeBytes,
    chunkBytes,
    totalChunks,
    maxBytes,
  };
}

/** Store one chunk. Index is zero-based. */
export async function appendChunk(
  raw: string,
  sessionId: string,
  index: number,
  bytes: Buffer,
): Promise<ChunkUploadProgress> {
  const { tokenHash, manifest } = await readManifest(raw, sessionId);
  if (!Number.isInteger(index) || index < 0 || index >= manifest.totalChunks) {
    throw new ApiError(400, "VALIDATION", `Chunk index must be between 0 and ${manifest.totalChunks - 1}.`);
  }
  if (bytes.length === 0) throw new ApiError(400, "VALIDATION", "The chunk is empty.");
  if (bytes.length > manifest.chunkBytes) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", `Each chunk must be ${manifest.chunkBytes} bytes or smaller.`);
  }

  await saveFile(chunkKey(tokenHash, sessionId, index), bytes);
  const received = await receivedChunks(tokenHash, sessionId, manifest.totalChunks);
  return chunkProgress({
    receivedIndexes: received,
    sizeBytes: manifest.sizeBytes,
    totalChunks: manifest.totalChunks,
  });
}

/** Progress for resume. */
export async function chunkSessionStatus(raw: string, sessionId: string): Promise<ChunkUploadProgress> {
  const { tokenHash, manifest } = await readManifest(raw, sessionId);
  const received = await receivedChunks(tokenHash, sessionId, manifest.totalChunks);
  return chunkProgress({
    receivedIndexes: received,
    sizeBytes: manifest.sizeBytes,
    totalChunks: manifest.totalChunks,
  });
}

/**
 * Assemble the chunks and run the normal upload path. Temp bytes are removed
 * after the attempt, whatever its result: a completed session is not resumable.
 */
export async function completeChunkedUpload(
  raw: string,
  sessionId: string,
  input: { note?: string | null; requestId?: string | null } = {},
): Promise<PortalUploadResult> {
  const { tokenHash, manifest } = await readManifest(raw, sessionId);

  const parts: Buffer[] = [];
  const missing: number[] = [];
  for (let index = 0; index < manifest.totalChunks; index += 1) {
    try {
      parts.push(await readFile(chunkKey(tokenHash, sessionId, index)));
    } catch {
      missing.push(index);
    }
  }

  if (missing.length > 0) {
    throw new ApiError(
      409,
      "UPLOAD_INCOMPLETE",
      `Upload is incomplete: ${missing.length} of ${manifest.totalChunks} chunk(s) are missing.`,
    );
  }

  const bytes = Buffer.concat(parts);
  const cleanup = async () => {
    for (let index = 0; index < manifest.totalChunks; index += 1) {
      await deleteFile(chunkKey(tokenHash, sessionId, index)).catch(() => undefined);
    }
    await deleteFile(manifestKey(tokenHash, sessionId)).catch(() => undefined);
  };

  if (bytes.length !== manifest.sizeBytes) {
    await cleanup();
    throw new ApiError(
      400,
      "FILE_SIZE_MISMATCH",
      `Assembled ${bytes.length} bytes, but ${manifest.sizeBytes} were declared.`,
    );
  }

  try {
    const upload = await savePortalUpload(raw, {
      bytes,
      filename: manifest.filename,
      mimeType: manifest.mimeType,
      note: input.note ?? null,
      requestId: input.requestId ?? null,
      maxBytes: manifest.maxBytes,
    });
    return upload;
  } finally {
    await cleanup();
  }
}
