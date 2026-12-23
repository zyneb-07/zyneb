/**
 * Mobile invoice capture.
 *
 * The mobile app can run OCR on the device and post the extracted text here.
 * A photo without text is accepted ONLY when server OCR is enabled
 * (OCR_ENABLED=true) and the configured provider can read it. By default OCR is
 * off and a photo without text is rejected with a clear 422 rather than
 * guessed at or silently sent to a third party.
 *
 * Extraction is deterministic and conservative: every field it fills is parsed
 * from the text, missing fields are reported, and the caller decides whether a
 * draft needs review. Amounts are converted to minor units (paise) so they fit
 * the GST register unchanged.
 */

import { ApiError, type AuthContext } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import {
  OCR_IMAGE_MIMES,
  OcrConfigError,
  OcrLimitError,
  resolveOcrProvider,
  type OcrImageMime,
  type ResolvedOcrProvider,
} from "@/lib/engine/ocr/adapters";
import { createGstInvoice, type GstInvoiceInput } from "@/lib/server/gst-invoices";

export interface ExtractedInvoiceValues {
  invoiceNumber: string | null;
  invoiceDate: string | null;
  supplierGstin: string | null;
  recipientGstin: string | null;
  taxableValue: number | null;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount: number;
  totalAmount: number | null;
  hsnSac: string | null;
  vendorName: string | null;
}

export interface InvoiceExtraction {
  values: ExtractedInvoiceValues;
  /** 0–100; every point comes from a field that was actually found. */
  confidence: number;
  issues: string[];
}

const GSTIN_PATTERN = /\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]\b/;
const HSN_PATTERN = /\bhsn(?:\s*\/\s*sac)?\s*[:#-]?\s*(\d{4,8})\b/i;
const INVOICE_NUMBER_PATTERN =
  /(?:tax\s+)?invoice\s*(?:no\.?|number|#)?\s*[:.\-]?\s*([A-Z0-9][A-Z0-9/_-]{1,24})/i;
const ISO_DATE_PATTERN = /\b(\d{4})-(\d{2})-(\d{2})\b/;
const DMY_DATE_PATTERN = /\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})\b/;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function parseMoney(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const value = Number(raw.replace(/,/g, ""));
  return Number.isFinite(value) ? Math.round(value * 100) : null;
}

/** Take the last number on the first line matching `label` (skips tax rates). */
function amountOnLine(text: string, label: RegExp): number | null {
  const line = text.split(/\r?\n/).find((candidate) => label.test(candidate));
  if (!line) return null;
  const numbers = line.match(/[0-9][0-9,]*(?:\.[0-9]{1,2})?/g);
  if (!numbers || numbers.length === 0) return null;
  return parseMoney(numbers[numbers.length - 1]);
}

function parseDate(text: string): string | null {
  const iso = ISO_DATE_PATTERN.exec(text);
  if (iso) {
    const [, year, month, day] = iso;
    if (year && month && day) return `${year}-${month}-${day}`;
  }

  const dmy = DMY_DATE_PATTERN.exec(text);
  if (!dmy) return null;
  let day = Number(dmy[1]);
  let month = Number(dmy[2]);
  const year = Number(dmy[3]);
  // Indian invoices are dd/mm/yyyy. If the first component cannot be a month,
  // treat the pair as month/day rather than silently inventing a date.
  if (month > 12 && day <= 12) {
    const swap = day;
    day = month;
    month = swap;
  }
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;
  if (!Number.isFinite(year)) return null;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function firstVendorLine(text: string): string | null {
  const line = text
    .split(/\r?\n/)
    .map((candidate) => candidate.trim())
    .find(
      (candidate) =>
        candidate.length >= 3 &&
        candidate.length <= 80 &&
        /[A-Za-z]{3}/.test(candidate) &&
        !/gstin|invoice|tax\s+invoice/i.test(candidate),
    );
  return line ?? null;
}

/** Parse device OCR text into invoice fields. Pure and deterministic. */
export function extractInvoiceFields(text: string): InvoiceExtraction {
  const raw = (text ?? "").trim();
  const gstins = raw.match(new RegExp(GSTIN_PATTERN.source, "g")) ?? [];

  const values: ExtractedInvoiceValues = {
    invoiceNumber: INVOICE_NUMBER_PATTERN.exec(raw)?.[1] ?? null,
    invoiceDate: parseDate(raw),
    supplierGstin: gstins[0] ?? null,
    recipientGstin: gstins[1] ?? null,
    taxableValue: amountOnLine(raw, /taxable\s*(?:value|amount)|sub\s*-?\s*total/i),
    cgstAmount: amountOnLine(raw, /\bcgst\b/i) ?? 0,
    sgstAmount: amountOnLine(raw, /\bsgst\b/i) ?? 0,
    igstAmount: amountOnLine(raw, /\bigst\b/i) ?? 0,
    cessAmount: amountOnLine(raw, /\bcess\b/i) ?? 0,
    totalAmount: amountOnLine(raw, /(?:grand\s+)?total|invoice\s+value/i),
    hsnSac: HSN_PATTERN.exec(raw)?.[1] ?? null,
    vendorName: firstVendorLine(raw),
  };

  const issues: string[] = [];
  let confidence = 0;
  if (values.invoiceNumber) confidence += 25;
  else issues.push("Invoice number not found.");
  if (values.invoiceDate) confidence += 25;
  else issues.push("Invoice date not found.");
  if (values.taxableValue !== null) confidence += 20;
  else issues.push("Taxable value not found.");
  if (values.totalAmount !== null) confidence += 10;
  else issues.push("Total amount not found.");
  if (values.supplierGstin) confidence += 15;
  else issues.push("Supplier GSTIN not found.");
  if (values.hsnSac) confidence += 5;

  return { values, confidence: Math.min(100, confidence), issues };
}

export interface MobileCaptureInput {
  /** OCR text produced on the device from the invoice photo. */
  ocrText?: string;
  /** Base64 invoice photo. Used only when server OCR is enabled. */
  imageBase64?: string;
  /** Mime type of the photo (image/jpeg, image/png, image/webp, image/bmp). */
  mimeType?: string;
  bookId?: string;
  placeOfSupply?: string;
  invoiceType?: string;
  supplyType?: string;
  period?: string;
}

/** Where the capture text came from. Null when the device sent the text. */
export interface MobileOcrMeta {
  provider: string;
  modelVersion: string;
  language: string;
  confidence: number;
  pageCount: number;
}

export interface MobileCaptureResult {
  invoice: Awaited<ReturnType<typeof createGstInvoice>>;
  extraction: InvoiceExtraction;
  needsReview: boolean;
  bookId: string;
  /** OCR provenance when the server read the photo; null for device text. */
  ocr: MobileOcrMeta | null;
}

function decodeImageBase64(raw: string): Buffer {
  const cleaned = raw.replace(/^data:[^,]+,/, "").replace(/\s+/g, "");
  return Buffer.from(cleaned, "base64");
}

/**
 * Resolve the text to extract fields from: device OCR text first, else a photo
 * through the configured server OCR provider. Pure over an injected resolver so
 * the flow can be tested without a live provider.
 */
export async function prepareInvoiceCaptureText(
  input: Pick<MobileCaptureInput, "ocrText" | "imageBase64" | "mimeType">,
  resolve: () => ResolvedOcrProvider = resolveOcrProvider,
): Promise<{ text: string; ocr: MobileOcrMeta | null }> {
  const text = (input.ocrText ?? "").trim();
  if (text) return { text, ocr: null };

  if (!input.imageBase64) {
    throw new ApiError(
      422,
      "OCR_REQUIRED",
      "Send the OCR text extracted on the device. Server OCR is off by default; a photo without text cannot be captured.",
    );
  }

  const mime = (input.mimeType ?? "").trim().toLowerCase();
  if (!OCR_IMAGE_MIMES.includes(mime as OcrImageMime)) {
    throw new ApiError(
      422,
      "OCR_UNSUPPORTED_MIME",
      `Server OCR accepts ${OCR_IMAGE_MIMES.join(", ")}. Got "${mime || "unknown"}".`,
    );
  }

  const buffer = decodeImageBase64(input.imageBase64);
  if (buffer.length === 0) {
    throw new ApiError(400, "OCR_INVALID_IMAGE", "The image payload is empty or not valid base64.");
  }

  try {
    const resolved = resolve();
    if (!resolved.enabled) {
      throw new ApiError(
        422,
        "OCR_REQUIRED",
        "Server OCR is disabled (OCR_ENABLED=false). Send the OCR text from the device, or enable server OCR.",
      );
    }
    if (buffer.length > resolved.maxFileBytes) {
      throw new ApiError(
        413,
        "OCR_FILE_TOO_LARGE",
        `The image is ${buffer.length} bytes; the OCR limit is ${resolved.maxFileBytes} bytes.`,
      );
    }

    const result = await resolved.provider.extract(buffer, mime, {
      maxPages: resolved.maxPages,
      timeoutMs: resolved.timeoutMs,
    });
    const extracted = result.pages
      .map((page) => page.text)
      .join("\n")
      .trim();
    if (!result.hasText || !extracted) {
      throw new ApiError(422, "OCR_NO_TEXT", "No readable text was found in the invoice photo.");
    }

    return {
      text: extracted,
      ocr: {
        provider: result.provider,
        modelVersion: result.modelVersion,
        language: result.language,
        confidence: Math.round(result.overallConfidence),
        pageCount: result.pages.length,
      },
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof OcrConfigError) {
      throw new ApiError(503, "OCR_NOT_CONFIGURED", err.message);
    }
    if (err instanceof OcrLimitError) {
      throw new ApiError(413, "OCR_FILE_TOO_LARGE", err.message);
    }
    throw new ApiError(
      502,
      "OCR_FAILED",
      `Server OCR failed: ${err instanceof Error ? err.message : "unknown provider error"}`,
    );
  }
}

/**
 * Turn device OCR text (or an OCR-enabled photo) into a draft GST invoice stored
 * in the register. Rejects (422) instead of creating a draft with invented
 * identity or amounts.
 */
export async function captureMobileInvoice(
  ctx: AuthContext,
  input: MobileCaptureInput,
): Promise<MobileCaptureResult> {
  const { text, ocr } = await prepareInvoiceCaptureText(input);

  const book = input.bookId
    ? await prisma.book.findFirst({ where: { id: input.bookId, workspaceId: ctx.workspace.id } })
    : await prisma.book.findFirst({
        where: { workspaceId: ctx.workspace.id },
        orderBy: { createdAt: "asc" },
      });
  if (!book) throw new ApiError(404, "NO_BOOK", "Create a book before capturing invoices.");

  const extraction = extractInvoiceFields(text);
  const { values } = extraction;
  const invoiceNumber = values.invoiceNumber ?? "";
  const invoiceDate = values.invoiceDate ?? "";
  const issues = [...extraction.issues];
  if (!invoiceNumber) issues.push("Invoice number is required to create a draft.");
  if (!invoiceDate) issues.push("Invoice date is required to create a draft.");
  if (values.taxableValue === null && values.totalAmount === null) {
    issues.push("Taxable value or total amount is required to create a draft.");
  }
  if (issues.length > 0) {
    throw new ApiError(
      422,
      "OCR_FIELDS_MISSING",
      "The captured text is missing required invoice fields.",
      { extraction, issues },
    );
  }

  const taxTotal = values.cgstAmount + values.sgstAmount + values.igstAmount + values.cessAmount;
  const taxableValue = values.taxableValue ?? Math.max(0, (values.totalAmount ?? 0) - taxTotal);
  const placeOfSupply =
    input.placeOfSupply ?? values.supplierGstin?.slice(0, 2) ?? book.gstin?.slice(0, 2) ?? null;
  if (!placeOfSupply) {
    throw new ApiError(422, "OCR_FIELDS_MISSING", "Place of supply is required to create a draft.", {
      extraction,
    });
  }

  const supplierState = values.supplierGstin?.slice(0, 2);
  const recipientState = values.recipientGstin?.slice(0, 2);
  const supplyType =
    input.supplyType ??
    (supplierState && recipientState && supplierState !== recipientState ? "inter" : "intra");

  const invoiceInput: GstInvoiceInput = {
    invoiceNumber,
    invoiceDate,
    invoiceType: input.invoiceType ?? (values.recipientGstin ? "b2b" : "b2c"),
    supplyType,
    placeOfSupply,
    supplierGstin: values.supplierGstin,
    supplierName: values.vendorName,
    recipientGstin: values.recipientGstin,
    recipientName: null,
    recipientState: null,
    taxableValue,
    cgstAmount: values.cgstAmount,
    sgstAmount: values.sgstAmount,
    igstAmount: values.igstAmount,
    cessAmount: values.cessAmount,
    itcEligibility: "eligible",
    source: "mobile",
    status: "draft",
    period: input.period ?? invoiceDate.slice(0, 7),
    reference: "mobile-capture",
  };

  const invoice = await createGstInvoice(ctx.workspace.id, book.id, invoiceInput, ctx.user.id);

  return {
    invoice,
    extraction,
    needsReview: extraction.confidence < 80,
    bookId: book.id,
    ocr,
  };
}
