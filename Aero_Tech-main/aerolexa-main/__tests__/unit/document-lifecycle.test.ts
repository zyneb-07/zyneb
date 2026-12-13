/**
 * P5.0 document lifecycle — oracle tests for the pure rules.
 *
 *   scan      — what a clamscan result means and when it blocks an upload
 *   retention — floor-aware state and purge planning
 *   audit     — hash chain integrity
 *   search    — ranking, prefix matching and snippets
 */

import {
  parseClamScanOutput,
  shouldBlockUpload,
  type MalwareScanResult,
} from "@/lib/engine/document-scan";
import {
  documentRetentionView,
  planDocumentPurge,
} from "@/lib/engine/document-retention";
import { computeDocumentAuditHash, verifyDocumentAuditChain } from "@/lib/engine/document-audit";
import { searchDocuments, tokenize } from "@/lib/engine/document-search";

describe("malware scan results", () => {
  it("reports a clean scan", () => {
    const result = parseClamScanOutput(0, "file.pdf: OK");
    expect(result.status).toBe("clean");
    expect(result.infected).toBe(false);
  });

  it("extracts the virus name from an infected scan", () => {
    const result = parseClamScanOutput(1, "file.pdf: Win.Test.EICAR_HDB-1 FOUND");
    expect(result.status).toBe("infected");
    expect(result.infected).toBe(true);
    expect(result.virusName).toBe("Win.Test.EICAR_HDB-1");
  });

  it("never reports a missing scanner as clean", () => {
    expect(parseClamScanOutput(null, "spawn clamscan ENOENT").status).toBe("unavailable");
    expect(parseClamScanOutput(2, "database error").status).toBe("error");
  });

  it("blocks an infected file, and an unscanned file only when a scan is required", () => {
    const infected = parseClamScanOutput(1, "x: Virus FOUND");
    const unavailable = parseClamScanOutput(null, "ENOENT");
    expect(shouldBlockUpload(infected, { enabled: true, required: false })).toBe(true);
    expect(shouldBlockUpload(unavailable, { enabled: true, required: false })).toBe(false);
    expect(shouldBlockUpload(unavailable, { enabled: true, required: true })).toBe(true);
  });

  it("does not block anything when scanning is disabled", () => {
    const infected = parseClamScanOutput(1, "x: Virus FOUND");
    expect(shouldBlockUpload(infected as MalwareScanResult, { enabled: false, required: true })).toBe(false);
  });
});

describe("document retention", () => {
  const now = new Date("2026-12-13T00:00:00.000Z");

  it("is active before the retention instant and due after it", () => {
    const active = documentRetentionView(
      { uploadedAt: "2026-01-01T00:00:00.000Z", retentionUntil: "2027-01-01T00:00:00.000Z", legalHold: false },
      now,
    );
    expect(active.state).toBe("active");
    expect(active.purgeEligible).toBe(false);

    const due = documentRetentionView(
      { uploadedAt: "2024-01-01T00:00:00.000Z", retentionUntil: "2025-01-01T00:00:00.000Z", legalHold: false },
      now,
    );
    expect(due.state).toBe("due");
    expect(due.purgeEligible).toBe(true);
  });

  it("a legal hold always wins", () => {
    const held = documentRetentionView(
      { uploadedAt: "2020-01-01T00:00:00.000Z", retentionUntil: "2021-01-01T00:00:00.000Z", legalHold: true },
      now,
    );
    expect(held.state).toBe("legal-hold");
    expect(held.purgeEligible).toBe(false);
  });

  it("plans only eligible documents and explains every hold-back", () => {
    const plan = planDocumentPurge([
      {
        id: "doc-1",
        retention: documentRetentionView(
          { uploadedAt: "2024-01-01T00:00:00.000Z", retentionUntil: "2025-01-01T00:00:00.000Z", legalHold: false },
          now,
        ),
      },
      {
        id: "doc-2",
        retention: documentRetentionView(
          { uploadedAt: "2024-01-01T00:00:00.000Z", retentionUntil: "2025-01-01T00:00:00.000Z", legalHold: true },
          now,
        ),
      },
    ]);
    expect(plan.eligible).toEqual(["doc-1"]);
    expect(plan.blocked["doc-2"]).toMatch(/legal hold/i);
  });
});

describe("document audit chain", () => {
  const base = {
    organizationId: "org-1",
    engagementId: "eng-1",
    documentId: "doc-1",
    actorId: "user-1",
    action: "RECEIVED",
    outcome: "success",
    detail: "{}",
    contentHash: "abc",
    createdAt: "2026-12-13T00:00:00.000Z",
  };

  it("links each entry to the previous one", () => {
    const first = computeDocumentAuditHash({ ...base, previousHash: null });
    const second = computeDocumentAuditHash({ ...base, previousHash: first, action: "SCANNED_CLEAN" });

    const rows = [
      { ...base, previousHash: null, entryHash: first },
      { ...base, previousHash: first, entryHash: second, action: "SCANNED_CLEAN" },
    ];
    expect(verifyDocumentAuditChain(rows)).toBe(-1);
  });

  it("detects an edited or removed entry", () => {
    const first = computeDocumentAuditHash({ ...base, previousHash: null });
    const second = computeDocumentAuditHash({ ...base, previousHash: first, action: "SCANNED_CLEAN" });

    const tampered = [
      { ...base, previousHash: null, entryHash: first },
      { ...base, previousHash: first, entryHash: second, action: "PURGED" },
    ];
    expect(verifyDocumentAuditChain(tampered)).toBe(1);
  });
});

describe("document search", () => {
  const documents = [
    {
      id: "a",
      filename: "GSTR-2B_September.xlsx",
      note: "Received from client",
      category: "gstr-2b",
      text: "input tax credit statement for September",
    },
    {
      id: "b",
      filename: "bank_statement_april.pdf",
      note: "HDFC current account",
      category: "bank-statement",
      text: "opening balance closing balance",
    },
    {
      id: "c",
      filename: "invoice_042.pdf",
      note: null,
      category: "invoice",
      text: "GSTIN 27AAABC1234A1Z5 total 45000",
    },
  ];

  it("tokenizes punctuation away", () => {
    expect(tokenize("GSTR-2B, Sept/2025")).toEqual(["gstr", "2b", "sept", "2025"]);
  });

  it("ranks a filename match above extracted text", () => {
    const result = searchDocuments(documents, "bank statement");
    expect(result.matches[0]!.id).toBe("b");
    expect(result.matches[0]!.score).toBeGreaterThan(result.matches[1]?.score ?? 0);
  });

  it("matches prefixes so a partial word still finds the document", () => {
    const result = searchDocuments(documents, "gstr");
    expect(result.matches.map((match) => match.id)).toEqual(["a"]);
  });

  it("searches note and text, and boosts a document matching every term", () => {
    const result = searchDocuments(documents, "HDFC balance");
    expect(result.matches[0]!.id).toBe("b");
    expect(result.matches[0]!.matchedTerms).toEqual(["hdfc", "balance"]);
  });

  it("returns no match for an absent term and a snippet otherwise", () => {
    expect(searchDocuments(documents, "nonexistent").matches).toHaveLength(0);
    const result = searchDocuments(documents, "input tax");
    expect(result.matches[0]!.snippet).toContain("input tax");
  });
});
