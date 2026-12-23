import { describe, expect, it, jest } from "@jest/globals";

// The real converter loads pdf.js through a native ESM import that Jest's CJS
// runtime cannot load. Mock it here; the real rendering path was verified with
// a separate Node script against a generated PDF.
const pdfToPngMock = jest.fn(async () => [
  {
    kind: "content" as const,
    pageNumber: 1,
    name: "buffer_page_1.png",
    width: 1190,
    height: 1684,
    rotation: 0 as const,
    content: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("fake-rendered-page")]),
    path: "",
  },
]);
jest.mock("pdf-to-png-converter", () => ({ pdfToPng: pdfToPngMock }));

import { __resetServerEnvForTests } from "@/lib/env";
import {
  ocrPdfText,
  renderPdfPagesToPng,
  resolveOcrProvider,
  type ResolvedOcrProvider,
} from "@/lib/engine/ocr/adapters";
import { renderTextPdf } from "@/lib/server/pdf-document";
import { NoOpOcrProvider, type OcrProvider } from "@/lib/engine/ocr/provider-port";
import { prepareInvoiceCaptureText } from "@/lib/server/mobile-capture";

import { withEnvAsync } from "../helpers/temp-env";

const OCR_TEXT = `Sharma Traders Pvt Ltd
GSTIN: 27ABCDE1234F1Z5
Tax Invoice No: INV-204
Date: 05/04/2026
Taxable Value: 12,500.00
Total: 14,750.00`;

function resolvedWith(provider: OcrProvider, overrides: Partial<ResolvedOcrProvider> = {}): ResolvedOcrProvider {
  return {
    enabled: true,
    providerName: "tesseract",
    provider,
    supportsPdf: false,
    maxFileBytes: 1024 * 1024,
    maxPages: 2,
    timeoutMs: 1_000,
    ...overrides,
  };
}

describe("server OCR provider resolution", () => {
  it("is disabled by default and returns the NoOp provider", async () => {
    await withEnvAsync({ OCR_ENABLED: "false", OCR_PROVIDER: "" }, async () => {
      __resetServerEnvForTests();
      const resolved = resolveOcrProvider();
      expect(resolved.enabled).toBe(false);
      expect(resolved.providerName).toBe("disabled");
      expect(resolved.provider).toBeInstanceOf(NoOpOcrProvider);
      expect(resolved.supportsPdf).toBe(false);
    });
  });

  it("enables local tesseract (including local PDF rendering) when OCR_ENABLED=true", async () => {
    await withEnvAsync({ OCR_ENABLED: "true", OCR_PROVIDER: "tesseract" }, async () => {
      __resetServerEnvForTests();
      const resolved = resolveOcrProvider();
      expect(resolved.enabled).toBe(true);
      expect(resolved.providerName).toBe("tesseract");
      expect(resolved.supportsPdf).toBe(true);
    });
  });

  it("refuses an external HTTP provider without recorded consent", async () => {
    await withEnvAsync(
      {
        OCR_ENABLED: "true",
        OCR_PROVIDER: "http",
        OCR_HTTP_URL: "https://ocr.example/extract",
        OCR_CONSENT_RECORDED: "false",
      },
      async () => {
        __resetServerEnvForTests();
        // The boot-time env check refuses the external provider first.
        expect(() => resolveOcrProvider()).toThrow(/OCR_CONSENT_RECORDED/);
      },
    );
  });

  it("enables the HTTP provider (and PDFs) when consent is recorded", async () => {
    await withEnvAsync(
      {
        OCR_ENABLED: "true",
        OCR_PROVIDER: "http",
        OCR_HTTP_URL: "https://ocr.example/extract",
        OCR_CONSENT_RECORDED: "true",
      },
      async () => {
        __resetServerEnvForTests();
        const resolved = resolveOcrProvider();
        expect(resolved.enabled).toBe(true);
        expect(resolved.providerName).toBe("http");
        expect(resolved.supportsPdf).toBe(true);
      },
    );
  });

  it("returns null from ocrPdfText when OCR is off", async () => {
    await withEnvAsync({ OCR_ENABLED: "false" }, async () => {
      __resetServerEnvForTests();
      await expect(ocrPdfText(Buffer.from("%PDF-1.4 fake"))).resolves.toBeNull();
    });
  });
});

describe("local scanned-PDF OCR", () => {
  it("renders PDF pages with bounded options and returns PNG buffers", async () => {
    pdfToPngMock.mockClear();
    const pdf = renderTextPdf({
      blocks: [{ text: "Account statement" }],
    });
    const pages = await renderPdfPagesToPng(pdf, { maxPages: 2, maxFileBytes: 1024 * 1024 });
    expect(pages).toHaveLength(1);
    expect(pages[0]?.pageNumber).toBe(1);
    expect(pages[0]?.png.subarray(0, 8).toString("latin1")).toBe("\x89PNG\r\n\x1a\n");
    const call = pdfToPngMock.mock.calls[0] as unknown[] | undefined;
    const options = call?.[1] as { pagesToProcess?: number[]; returnPageContent?: boolean } | undefined;
    expect(options?.pagesToProcess).toEqual([1, 2]);
    expect(options?.returnPageContent).toBe(true);
  });

  it("rejects a PDF over the file-size limit", async () => {
    await expect(
      renderPdfPagesToPng(Buffer.alloc(64, 1), { maxPages: 1, maxFileBytes: 32 }),
    ).rejects.toMatchObject({ name: "OcrLimitError" });
  });

  it("renders pages locally and OCRs each page with tesseract", async () => {
    const seen: string[] = [];
    const fake: OcrProvider = {
      async extract(buffer) {
        seen.push(buffer.subarray(0, 4).toString("latin1"));
        const text = seen.length === 1 ? "Page one text" : "Page two text";
        return {
          pages: [{ page: 1, text, blocks: [], confidence: 88 }],
          overallConfidence: 88,
          provider: "tesseract",
          modelVersion: "test@1",
          language: "eng",
          hasText: true,
        };
      },
    };
    const text = await ocrPdfText(Buffer.from("%PDF-1.4 fake"), {
      resolve: () => resolvedWith(fake, { supportsPdf: true }),
      render: async () => [
        { pageNumber: 1, png: Buffer.from("PNG1"), width: 10, height: 10 },
        { pageNumber: 2, png: Buffer.from("PNG2"), width: 10, height: 10 },
      ],
    });
    expect(text).toBe("Page one text\nPage two text");
    expect(seen).toEqual(["PNG1", "PNG2"]);
  });
});

describe("prepareInvoiceCaptureText", () => {
  it("uses device OCR text and marks no server OCR", async () => {
    const out = await prepareInvoiceCaptureText({ ocrText: OCR_TEXT });
    expect(out.text).toBe(OCR_TEXT);
    expect(out.ocr).toBeNull();
  });

  it("rejects a photo when server OCR is disabled (422 OCR_REQUIRED)", async () => {
    const disabled: ResolvedOcrProvider = {
      enabled: false,
      providerName: "disabled",
      provider: new NoOpOcrProvider(),
      supportsPdf: false,
      maxFileBytes: 1024,
      maxPages: 1,
      timeoutMs: 1_000,
    };
    await expect(
      prepareInvoiceCaptureText(
        { imageBase64: Buffer.from("fake-image").toString("base64"), mimeType: "image/png" },
        () => disabled,
      ),
    ).rejects.toMatchObject({ status: 422, code: "OCR_REQUIRED" });
  });

  it("runs the configured provider and returns provenance", async () => {
    const fake: OcrProvider = {
      async extract() {
        return {
          pages: [{ page: 1, text: OCR_TEXT, blocks: [], confidence: 91 }],
          overallConfidence: 91,
          provider: "tesseract",
          modelVersion: "test@1",
          language: "eng",
          hasText: true,
        };
      },
    };
    const out = await prepareInvoiceCaptureText(
      { imageBase64: Buffer.from("fake-image").toString("base64"), mimeType: "image/png" },
      () => resolvedWith(fake),
    );
    expect(out.text).toContain("INV-204");
    expect(out.ocr).toEqual({
      provider: "tesseract",
      modelVersion: "test@1",
      language: "eng",
      confidence: 91,
      pageCount: 1,
    });
  });

  it("rejects an unsupported mime type without calling the provider", async () => {
    const fake: OcrProvider = {
      async extract() {
        throw new Error("should not be called");
      },
    };
    await expect(
      prepareInvoiceCaptureText(
        { imageBase64: Buffer.from("x").toString("base64"), mimeType: "application/pdf" },
        () => resolvedWith(fake),
      ),
    ).rejects.toMatchObject({ status: 422, code: "OCR_UNSUPPORTED_MIME" });
  });

  it("rejects an image over the configured size limit", async () => {
    const fake: OcrProvider = {
      async extract() {
        throw new Error("should not be called");
      },
    };
    await expect(
      prepareInvoiceCaptureText(
        { imageBase64: Buffer.alloc(2048, 1).toString("base64"), mimeType: "image/jpeg" },
        () => resolvedWith(fake, { maxFileBytes: 1024 }),
      ),
    ).rejects.toMatchObject({ status: 413, code: "OCR_FILE_TOO_LARGE" });
  });

  it("rejects a provider result with no text", async () => {
    const fake: OcrProvider = {
      async extract() {
        return {
          pages: [{ page: 1, text: "   ", blocks: [], confidence: 10 }],
          overallConfidence: 10,
          provider: "tesseract",
          modelVersion: "test@1",
          language: "eng",
          hasText: false,
        };
      },
    };
    await expect(
      prepareInvoiceCaptureText(
        { imageBase64: Buffer.from("x").toString("base64"), mimeType: "image/png" },
        () => resolvedWith(fake),
      ),
    ).rejects.toMatchObject({ status: 422, code: "OCR_NO_TEXT" });
  });
});
