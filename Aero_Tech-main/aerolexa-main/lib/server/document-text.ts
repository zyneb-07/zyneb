/**
 * Best-effort text extraction for document search.
 *
 * This is not OCR and does not replace the extraction pipeline. It harvests the
 * text a search can use from formats that already carry it, and returns an
 * empty result for formats that need a heavier engine. Every failure is
 * swallowed: a document must never be rejected because search text failed.
 */

import { extractPdfText } from "@/lib/engine/connectors/bank-statement";

const MAX_TEXT_LENGTH = 200_000;

export interface DocumentTextResult {
  text: string;
  /** pdf | docx | spreadsheet | text | none */
  source: string;
  truncated: boolean;
  error: string | null;
}

function finish(text: string, source: string): DocumentTextResult {
  const clean = text.replace(/\u0000/g, " ").replace(/\s+/g, " ").trim();
  const truncated = clean.length > MAX_TEXT_LENGTH;
  return {
    text: truncated ? clean.slice(0, MAX_TEXT_LENGTH) : clean,
    source,
    truncated,
    error: null,
  };
}

export async function extractSearchableText(input: {
  bytes: Buffer;
  filename: string;
  mimeType: string;
}): Promise<DocumentTextResult> {
  const extension = (input.filename.split(".").pop() ?? "").toLowerCase();
  try {
    if (extension === "pdf" || input.mimeType === "application/pdf") {
      return finish(extractPdfText(input.bytes), "pdf");
    }

    if (extension === "docx") {
      const mammoth = (await import("mammoth")) as unknown as {
        extractRawText: (opts: { buffer: Buffer }) => Promise<{ value: string }>;
      };
      const result = await mammoth.extractRawText({ buffer: input.bytes });
      return finish(result.value ?? "", "docx");
    }

    if (extension === "xlsx") {
      const xlsx = await import("xlsx");
      const workbook = xlsx.read(input.bytes, { type: "buffer", sheetRows: 2000 });
      const parts = workbook.SheetNames.map((name) => xlsx.utils.sheet_to_csv(workbook.Sheets[name]!));
      return finish(parts.join("\n"), "spreadsheet");
    }

    if (extension === "csv" || extension === "txt" || input.mimeType.startsWith("text/")) {
      if (input.bytes.includes(0)) return finish("", "none");
      return finish(input.bytes.toString("utf8"), "text");
    }

    return finish("", "none");
  } catch (error) {
    return {
      text: "",
      source: "none",
      truncated: false,
      error: error instanceof Error ? error.message : "text extraction failed",
    };
  }
}
