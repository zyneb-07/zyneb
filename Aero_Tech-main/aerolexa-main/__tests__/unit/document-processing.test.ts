/**
 * P5.0 P3 optimization — oracle tests for the pure rules.
 *
 *   jobs    — retry backoff, retry-versus-dead, processing status
 *   chunks  — chunk count, progress, session validation
 *   search  — the cached index returns the same ranking as a one-off search
 */

import {
  chunkCount,
  chunkProgress,
  documentJobBackoff,
  documentJobKey,
  documentJobOutcome,
  nextProcessingState,
  processingSummary,
  validateUploadSession,
  DEFAULT_CHUNK_BYTES,
} from "@/lib/engine/document-jobs";
import { buildDocumentIndex, searchDocumentIndex, searchDocuments } from "@/lib/engine/document-search";

describe("document job retry rules", () => {
  it("backs off exponentially and caps at one hour", () => {
    expect(documentJobBackoff(1)).toBe(60_000);
    expect(documentJobBackoff(2)).toBe(120_000);
    expect(documentJobBackoff(3)).toBe(240_000);
    expect(documentJobBackoff(20)).toBe(3_600_000);
  });

  it("parks the job when the attempt budget is spent", () => {
    expect(documentJobOutcome(1, 5)).toBe("retry");
    expect(documentJobOutcome(4, 5)).toBe("retry");
    expect(documentJobOutcome(5, 5)).toBe("dead");
    expect(documentJobOutcome(6, 5)).toBe("dead");
  });

  it("maps an outcome to the document processing status", () => {
    expect(nextProcessingState("done", null)).toEqual({ status: "done", error: null });
    expect(nextProcessingState("retry", "timeout").status).toBe("pending");
    expect(nextProcessingState("dead", "timeout").status).toBe("failed");
  });

  it("keeps one idempotency key per document revision and kind", () => {
    const a = documentJobKey({ documentId: "d1", kind: "extract-text", version: 1 });
    const b = documentJobKey({ documentId: "d1", kind: "extract-text", version: 1 });
    const next = documentJobKey({ documentId: "d1", kind: "extract-text", version: 2 });
    expect(a).toBe(b);
    expect(next).not.toBe(a);
  });

  it("counts processing states", () => {
    const summary = processingSummary([
      { processingStatus: "done" },
      { processingStatus: "done" },
      { processingStatus: "failed" },
      { processingStatus: "pending" },
      { processingStatus: "weird" },
    ]);
    expect(summary).toMatchObject({ done: 2, failed: 1, pending: 1, running: 0, total: 5 });
  });
});

describe("chunked upload arithmetic", () => {
  it("splits a file into whole chunks, allowing a short last chunk", () => {
    expect(chunkCount(0)).toBe(0);
    expect(chunkCount(1)).toBe(1);
    expect(chunkCount(DEFAULT_CHUNK_BYTES)).toBe(1);
    expect(chunkCount(DEFAULT_CHUNK_BYTES + 1)).toBe(2);
  });

  it("reports progress from any chunk order and ignores stray indexes", () => {
    const progress = chunkProgress({ receivedIndexes: [2, 0, 9], sizeBytes: 300, totalChunks: 3 });
    expect(progress.received).toBe(2);
    expect(progress.percent).toBe(67);
    expect(progress.complete).toBe(false);

    const done = chunkProgress({ receivedIndexes: [0, 1, 2], sizeBytes: 300, totalChunks: 3 });
    expect(done.complete).toBe(true);
    expect(done.percent).toBe(100);
  });

  it("rejects an empty name or a file over the limit", () => {
    expect(validateUploadSession({ filename: "", sizeBytes: 10 }).ok).toBe(false);
    expect(validateUploadSession({ filename: "bank.pdf", sizeBytes: 0 }).ok).toBe(false);
    expect(validateUploadSession({ filename: "bank.pdf", sizeBytes: 10, maxBytes: 5 }).ok).toBe(false);
    expect(validateUploadSession({ filename: "bank.pdf", sizeBytes: 10, maxBytes: 10 }).ok).toBe(true);
  });
});

describe("indexed document search", () => {
  const documents = [
    { id: "a", filename: "GSTR-2B-March.pdf", category: "gst-return", text: "input tax credit summary" },
    { id: "b", filename: "bank-statement.pdf", category: "bank", text: "invoices paid by neft" },
    { id: "c", filename: "ledger.xlsx", note: "trial balance", category: "ledger" },
  ];

  it("returns the same ranking as a one-off search", () => {
    for (const query of ["gstr", "invoices", "bank sta", "balance"]) {
      expect(searchDocumentIndex(buildDocumentIndex(documents), query)).toEqual(
        searchDocuments(documents, query),
      );
    }
  });

  it("tokenises each document once and counts the terms", () => {
    const index = buildDocumentIndex(documents);
    expect(index.entries).toHaveLength(3);
    expect(index.termCount).toBeGreaterThan(10);
  });
});
