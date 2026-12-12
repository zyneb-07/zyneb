/**
 * Client document classification and checklist — oracle tests.
 */

import { buildDocumentChecklist, classifyDocument, CLIENT_DOCUMENT_LABELS } from "@/lib/engine/document-checklist";

describe("classifyDocument", () => {
  it("classifies a GSTR-2B export", () => {
    const result = classifyDocument({ fileName: "GSTR-2B_Sept.xlsx" });
    expect(result.kind).toBe("gstr-2b");
    expect(result.confidence).toBe(1);
    expect(result.evidence.length).toBeGreaterThan(0);
  });

  it("classifies Form 26AS with partial evidence", () => {
    const result = classifyDocument({ fileName: "26AS.pdf" });
    expect(result.kind).toBe("form-26as");
    expect(result.confidence).toBe(0.5);
  });

  it("classifies a bank statement", () => {
    expect(classifyDocument({ fileName: "bank_statement_apr.pdf" }).kind).toBe("bank-statement");
  });

  it("classifies a TDS return before the generic TDS word", () => {
    expect(classifyDocument({ fileName: "TDS 26Q.zip" }).kind).toBe("tds-return");
  });

  it("uses extracted text when the filename is opaque", () => {
    const result = classifyDocument({ fileName: "scan-001.pdf", text: "Annual Information Statement" });
    expect(result.kind).toBe("ais");
  });

  it("returns other with zero confidence for an unknown file", () => {
    const result = classifyDocument({ fileName: "random.pdf" });
    expect(result.kind).toBe("other");
    expect(result.confidence).toBe(0);
    expect(result.label).toBe(CLIENT_DOCUMENT_LABELS.other);
  });
});

describe("buildDocumentChecklist", () => {
  it("lists missing documents with the days late", () => {
    const result = buildDocumentChecklist({
      required: ["gstr-1", "gstr-2b", "bank-statement", "form-26as"],
      received: [
        { kind: "gstr-1", fileName: "gstr1.xlsx", receivedOn: "2025-04-08" },
        { kind: "bank-statement", fileName: "bank.pdf", receivedOn: "2025-04-12" },
      ],
      dueDate: "2025-04-10",
      asOf: "2025-04-20",
    });

    expect(result.counts).toEqual({ required: 4, received: 2, missing: 2, overdue: 2 });
    expect(result.followUps.map((row) => row.kind)).toEqual(["gstr-2b", "form-26as"]);
    expect(result.followUps[0]!.daysLate).toBe(10);
    expect(result.rows.find((row) => row.kind === "gstr-1")!.status).toBe("received");
  });

  it("has no follow-ups when everything arrived", () => {
    const result = buildDocumentChecklist({
      required: ["gstr-1", "gstr-2b"],
      received: [
        { kind: "gstr-1", receivedOn: "2025-04-08" },
        { kind: "gstr-2b", receivedOn: "2025-04-09" },
      ],
      dueDate: "2025-04-10",
      asOf: "2025-04-11",
    });
    expect(result.counts.missing).toBe(0);
    expect(result.followUps).toHaveLength(0);
  });

  it("deduplicates the required list", () => {
    const result = buildDocumentChecklist({
      required: ["ledger", "ledger"],
      received: [],
      dueDate: "2025-04-10",
      asOf: "2025-04-10",
    });
    expect(result.counts.required).toBe(1);
    // Not late on the due date itself.
    expect(result.followUps[0]!.daysLate).toBe(0);
  });

  it("rejects a malformed date", () => {
    expect(() =>
      buildDocumentChecklist({
        required: ["ledger"],
        received: [],
        dueDate: "10-04-2025",
        asOf: "2025-04-10",
      }),
    ).toThrow(/yyyy-mm-dd/);
  });
});
