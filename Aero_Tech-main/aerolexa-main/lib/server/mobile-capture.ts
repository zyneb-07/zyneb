/**
 * Mobile invoice capture.
 *
 * The mobile app runs OCR on the device and posts the extracted text here. The
 * server does not run image OCR (no OCR engine is bundled, and uploading a photo
 * to a third party is a data-protection decision, not a hidden default), so a
 * photo without text is rejected with a clear 422 rather than guessed at.
 *
 * Extraction is deterministic and conservative: every field it fills is parsed
 * from the text, missing fields are reported, and the caller decides whether a
 * draft needs review. Amounts are converted to minor units (paise) so they fit
 * the GST register unchanged.
 */

import { ApiError, type AuthContext } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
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
  ocrText: string;
  bookId?: string;
  placeOfSupply?: string;
  invoiceType?: string;
  supplyType?: string;
  period?: string;
}

export interface MobileCaptureResult {
  invoice: Awaited<ReturnType<typeof createGstInvoice>>;
  extraction: InvoiceExtraction;
  needsReview: boolean;
  bookId: string;
}

/**
 * Turn device OCR text into a draft GST invoice stored in the register.
 * Rejects (422) instead of creating a draft with invented identity or amounts.
 */
export async function captureMobileInvoice(
  ctx: AuthContext,
  input: MobileCaptureInput,
): Promise<MobileCaptureResult> {
  const text = (input.ocrText ?? "").trim();
  if (!text) {
    throw new ApiError(
      422,
      "OCR_REQUIRED",
      "Send the OCR text extracted on the device. The server does not run image OCR; a photo without text cannot be captured.",
    );
  }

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
  };
}
