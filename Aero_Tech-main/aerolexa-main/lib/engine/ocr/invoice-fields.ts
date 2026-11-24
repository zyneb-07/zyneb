/** OCR-02: Extract invoice header fields from images with measurable accuracy.
 *
 * Build a layered extractor: layout-aware text blocks, labelled-field candidates,
 * vendor templates, then generic regex. Extract invoice number, date, supplier/recipient
 * GSTIN, taxable value, CGST/SGST/IGST/cess, total, HSN/SAC, vendor name and place of
 * supply. Validate arithmetic (taxable + taxes = total within rounding) and GSTIN
 * checksum. Return per-field confidence and issues. Never choose the first number on a
 * line when multiple candidates exist without a reason. Keep deterministic behaviour
 * for the same text.
 *
 * Acceptance criteria (refer to OCR-02 spec):
 *   - Each extracted field has a value, confidence and source span.
 *   - Arithmetic mismatch is detected and routed to review.
 *   - GSTIN checksum is validated.
 *   - Ambiguous candidates are not silently chosen.
 *   - Same text yields the same extraction.
 *   - Accuracy is measured on the benchmark from OCR-10.
 */

import { z } from "zod";

import type { OcrPage, OcrBlock } from "./provider-port";

// ============================================================
// Extracted field types
// ============================================================

/** Extracted invoice header field with confidence and source information. */
export interface ExtractedField {
  name: string;
  value: string | number | null;
  confidence: number;
  sourceSpan: { page: number; blockIds: string[] };
  issues: string[];
  requiresReview: boolean;
}

/** Complete invoice extraction result. */
export interface InvoiceExtraction {
  overallConfidence: number;
  fields: ExtractedField[];
  rawText: string;
  overallIssues: string[];
  isValid: boolean;
  extractionHash: string;
}

/** Field extraction result. */
export interface FieldExtractionResult {
  field: ExtractedField;
  requiresReview: boolean;
  suggestedAction: "accept" | "review" | "manual";
}

/** Invoice header structure. */
export interface InvoiceHeader {
  invoiceNumber: string | null;
  invoiceDate: string | null;
  supplierGstin: string | null;
  recipientGstin: string | null;
  taxableValue: number | null;
  cgstAmount: number | null;
  sgstAmount: number | null;
  igstAmount: number | null;
  cessAmount: number | null;
  totalAmount: number | null;
  hsnSac: string | null;
  vendorName: string | null;
  placeOfSupply: string | null;
}

/** GSTIN validation result. */
export interface GstinValidationResult {
  structuralValid: boolean;
  portalStatus: "active" | "cancelled" | "suspended" | "not_found" | "unavailable";
  legalName: string | null;
  nameMismatch: boolean;
  verifiedAt: string;
  source: "structural" | "portal" | "none";
}

/** Arithmetic validation result. */
export interface ArithmeticValidation {
  balanced: boolean;
  differenceMinor: number;
  percentageDifference: number;
  withinRounding: boolean;
  issues: string[];
}

// ============================================================
// Field extraction patterns
// ============================================================

function validateGstinChecksum(gstin: string): boolean {
  if (!gstin || gstin.length !== 15) return false;
  const gstinWithoutCheckDigit = gstin.slice(0, 14);
  const checkDigit = gstin[14];

  let sum = 0;
  const weights = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
  for (let i = 0; i < 13; i++) {
    const digit = parseInt(gstinWithoutCheckDigit[i], 10);
    if (isNaN(digit)) return false;
    const multiplied = digit * weights[i];
    sum += multiplied > 9 ? multiplied - 9 : multiplied;
  }
  const computedCheckDigit = sum % 10;
  const expectedCheckDigit = computedCheckDigit === 0 ? 0 : 10 - computedCheckDigit;
  return String(expectedCheckDigit) === checkDigit;
}

function formatMinor(minor: number): string {
  return (minor / 100).toFixed(2);
}

function fromMinorUnits(minor: number): number {
  return minor / 100;
}

/** Extract invoice number from OCR text. */
function extractInvoiceNumber(text: string, blocks: OcrBlock[]): ExtractedField | null {
  const patterns = [
    /(?:Tax\s+Invoice|Invoice\s*No\.?|Invoice\s*Number)[:\s]+([^\n]{1,50})/i,
    /Invoice[:\s]+([A-Z0-9][A-Z0-9/_.\-]{1,30})/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      const value = match[1].trim();
      if (/^[A-Z0-9][A-Z0-9/_.\-]{0,29}$/.test(value)) {
        const blockIds = blocks
          .filter((b) => b.text.includes(value.substring(0, 50)))
          .map((b) => b.id || `block-${b.confidence}`);
        return {
          name: "invoiceNumber",
          value,
          confidence: 85,
          sourceSpan: { page: 0, blockIds },
          issues: [],
          requiresReview: false,
        };
      }
    }
  }

  // Heuristic: look for standalone invoice-number-like patterns
  const numberMatches = text.match(/\b[A-Z0-9][A-Z0-9/_.\-]{5,30}\b/g);
  if (numberMatches) {
    const candidates = numberMatches
      .filter((n) => /^[A-Z0-9][A-Z0-9/_.\-]{5,30}$/.test(n))
      .sort((a, b) => b.length - a.length);
    if (candidates.length > 0) {
      const best = candidates[0];
      const blockIds: string[] = [];
      return {
        name: "invoiceNumber",
        value: best,
        confidence: 60,
        sourceSpan: { page: 0, blockIds },
        issues: ["Invoice number found via heuristic pattern"],
        requiresReview: true,
      };
    }
  }

  return null;
}

/** Extract invoice date from OCR text. */
function extractInvoiceDate(text: string, blocks: OcrBlock[]): ExtractedField | null {
  // ISO date pattern
  const isoMatch = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (isoMatch) {
    const value = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    const date = new Date(value);
    if (
      date.getFullYear() === parseInt(isoMatch[1]) &&
      date.getMonth() + 1 === parseInt(isoMatch[2]) &&
      date.getDate() === parseInt(isoMatch[3])
    ) {
      const blockIds = blocks
        .filter((b) => b.text.includes(isoMatch[0]))
        .map((b) => b.id || `block-${b.confidence}`);
      return {
        name: "invoiceDate",
        value,
        confidence: 90,
        sourceSpan: { page: 0, blockIds },
        issues: [],
        requiresReview: false,
      };
    }
  }

  // DD/MM/YYYY pattern
  const dmyMatch = text.match(/\b(\d{1,2})[/.\\-](\d{1,2})[/.\\-](\d{4})\b/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10);
    const year = parseInt(dmyMatch[3], 10);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 1900 && year <= 2100) {
      const value = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const blockIds = blocks
        .filter((b) => b.text.includes(dmyMatch[0]))
        .map((b) => b.id || `block-${b.confidence}`);
      const isAmbiguous = month > 12; // if first component > 12, it's likely DD/MM
      return {
        name: "invoiceDate",
        value,
        confidence: isAmbiguous ? 70 : 80,
        sourceSpan: { page: 0, blockIds },
        issues: isAmbiguous ? ["Ambiguous date format - may be MM/DD/YYYY"] : [],
        requiresReview: isAmbiguous,
      };
    }
  }

  // MM/DD/YYYY pattern
  const mdyMatch = text.match(/\b(\d{1,2})[/.\\-](\d{1,2})[/.\\-](\d{4})\b/);
  if (mdyMatch) {
    const month = parseInt(mdyMatch[1], 10);
    const day = parseInt(mdyMatch[2], 10);
    const year = parseInt(mdyMatch[3], 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 1900 && year <= 2100) {
      const value = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const blockIds = blocks
        .filter((b) => b.text.includes(mdyMatch[0]))
        .map((b) => b.id || `block-${b.confidence}`);
      return {
        name: "invoiceDate",
        value,
        confidence: 75,
        sourceSpan: { page: 0, blockIds },
        issues: ["Date format detected, verify correctness"],
        requiresReview: true,
      };
    }
  }

  return null;
}

/** Extract GSTIN from OCR text. */
function extractGstin(text: string, blocks: OcrBlock[]): ExtractedField | null {
  const gstinPattern = /\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]\b/g;
  const matches = text.match(gstinPattern);

  if (matches && matches.length > 0) {
    if (matches.length === 1) {
      const value = matches[0];
      const checksumValid = validateGstinChecksum(value);
      const blockIds = blocks
        .filter((b) => b.text.includes(matches[0]))
        .map((b) => b.id || `block-${b.confidence}`);
      return {
        name: "supplierGstin",
        value,
        confidence: checksumValid ? 85 : 70,
        sourceSpan: { page: 0, blockIds },
        issues: checksumValid ? [] : ["GSTIN checksum validation failed"],
        requiresReview: !checksumValid,
      };
    }

    // Multiple GSTIN candidates
    const value = matches[0];
    const blockIds = blocks
      .filter((b) => b.text.includes(matches[0]))
      .map((b) => b.id || `block-${b.confidence}`);
    return {
      name: "supplierGstin",
      value,
      confidence: 55,
      sourceSpan: { page: 0, blockIds },
      issues: [`${matches.length} GSTIN candidates found, manual review required`],
      requiresReview: true,
    };
  }

  return null;
}

/** Extract vendor name from OCR text. */
function extractVendorName(text: string, blocks: OcrBlock[]): ExtractedField | null {
  const lines = text.split(/\r?\n/);

  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    const line = lines[i].trim();
    if (line.length >= 3 && line.length <= 80) {
      const isNumber = /^[0-9\s.,]+$/.test(line);
      const gstinMatch = line.match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]\b/);
      if (!isNumber && !gstinMatch) {
        if (/[A-Za-z]{3}/.test(line)) {
          let score = 50;
          score += (10 - i) * 5;
          score += Math.min(line.length, 40) / 10;
          if (/[A-Z]{2,}/.test(line)) score += 10;

          if (score >= 70) {
            const blockIds = blocks
              .filter((b) => b.text.includes(line.substring(0, 30)))
              .map((b) => b.id || `block-${b.confidence}`);
            return {
              name: "vendorName",
              value: line,
              confidence: Math.min(100, score),
              sourceSpan: { page: 0, blockIds },
              issues: [],
              requiresReview: false,
            };
          }
        }
      }
    }
  }

  return null;
}

/** Extract taxable value from OCR text. */
function extractTaxableValue(text: string, blocks: OcrBlock[]): ExtractedField | null {
  const patterns = [
    /(?:Taxable Value|Taxable|Net Amount)[:\s]+([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /(?:Total Taxable)[:\s]+([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      const rawValue = match[1].replace(/,/g, "");
      const numericValue = parseFloat(rawValue);
      if (Number.isFinite(numericValue)) {
        const minorUnits = Math.round(numericValue * 100);
        const blockIds = blocks
          .filter((b) => b.text.includes(match[0]))
          .map((b) => b.id || `block-${b.confidence}`);
        return {
          name: "taxableValue",
          value: minorUnits,
          confidence: 85,
          sourceSpan: { page: 0, blockIds },
          issues: [],
          requiresReview: false,
        };
      }
    }
  }

  // Heuristic fallback
  const largeNumbers = text.match(/[0-9]{1,3}(?:,[0-9]{2}){2,}[0-9.]/g);
  if (largeNumbers) {
    const numericValues = largeNumbers
      .map((n) => parseFloat(n.replace(/,/g, "")))
      .filter((v) => Number.isFinite(v) && v > 1000 && v < 100000000);
    if (numericValues.length > 0) {
      const best = numericValues.sort((a, b) => b - a)[0];
      return {
        name: "taxableValue",
        value: Math.round(best * 100),
        confidence: 40,
        sourceSpan: { page: 0, blockIds: [] },
        issues: ["Taxable value found via heuristic - verify"],
        requiresReview: true,
      };
    }
  }

  return null;
}

/** Extract total amount from OCR text. */
function extractTotalAmount(text: string, blocks: OcrBlock[]): ExtractedField | null {
  const patterns = [
    /(?:Total|Grand Total|Amount Payable)[:\s]+([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /(?:Grand Total|Total Amount Due)[:\s]+([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      const rawValue = match[1].replace(/,/g, "");
      const numericValue = parseFloat(rawValue);
      if (Number.isFinite(numericValue)) {
        const minorUnits = Math.round(numericValue * 100);
        const blockIds = blocks
          .filter((b) => b.text.includes(match[0]))
          .map((b) => b.id || `block-${b.confidence}`);
        return {
          name: "totalAmount",
          value: minorUnits,
          confidence: 85,
          sourceSpan: { page: 0, blockIds },
          issues: [],
          requiresReview: false,
        };
      }
    }
  }

  // Heuristic: largest number on first page
  const allNumbers = text.match(/[0-9][0-9,]*(?:\.[0-9]{1,2})?/g);
  if (allNumbers && allNumbers.length > 0) {
    const sorted = allNumbers
      .map((n) => ({ text: n, value: parseFloat(n.replace(/,/g, "")) }))
      .filter((item) => Number.isFinite(item.value))
      .sort((a, b) => b.value - a.value || b.text.length - a.text.length);
    if (sorted.length > 0) {
      const best = sorted[0];
      return {
        name: "totalAmount",
        value: Math.round(best.value * 100),
        confidence: 45,
        sourceSpan: { page: 0, blockIds: [] },
        issues: ["Total amount found via heuristic - verify"],
        requiresReview: true,
      };
    }
  }

  return null;
}

/** Extract HSN/SAC from OCR text. */
function extractHsnSac(text: string, blocks: OcrBlock[]): ExtractedField | null {
  // HSN/SAC pattern: \bhsn(?:\s*/\s*sac)?\s*[:#-]?\s*\d{4,8}\b/i
  const hsnPattern = /\bhsn(?:\s*\/\s*sac)?\s*[:#-]?\s*(\d{4,8})\b/i;
  const matches = text.match(hsnPattern);

  if (matches && matches.length > 0) {
    const codeMatch = matches[0].match(/\d{4,8}/);
    if (codeMatch) {
      const code = codeMatch[0];
      const blockIds = blocks
        .filter((b) => b.text.includes(matches[0]))
        .map((b) => b.id || `block-${b.confidence}`);
      return {
        name: "hsnSac",
        value: code,
        confidence: 75,
        sourceSpan: { page: 0, blockIds },
        issues: [],
        requiresReview: false,
      };
    }
  }

  // Standalone HSN code
  const hsnStandalone = text.match(/\b(\d{4})(?:\s*\/\s*sac)?\b/i);
  if (hsnStandalone) {
    return {
      name: "hsnSac",
      value: hsnStandalone[1],
      confidence: 50,
      sourceSpan: { page: 0, blockIds: [] },
      issues: ["HSN/SAC found via heuristic"],
      requiresReview: true,
    };
  }

  return null;
}

/** Extract CGST amount from OCR text. */
function extractCgstAmount(text: string, blocks: OcrBlock[]): ExtractedField | null {
  const pattern = /(?:CGST|Central GST)[:\s]+([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
  const match = text.match(pattern);
  if (match && match[1]) {
    const rawValue = match[1].replace(/,/g, "");
    const numericValue = parseFloat(rawValue);
    if (Number.isFinite(numericValue)) {
      const blockIds = blocks
        .filter((b) => b.text.includes(match[0]))
        .map((b) => b.id || `block-${b.confidence}`);
      return {
        name: "cgstAmount",
        value: Math.round(numericValue * 100),
        confidence: 80,
        sourceSpan: { page: 0, blockIds },
        issues: [],
        requiresReview: false,
      };
    }
  }
  return null;
}

/** Extract SGST amount from OCR text. */
function extractSgstAmount(text: string, blocks: OcrBlock[]): ExtractedField | null {
  const pattern = /(?:SGST|State GST)[:\s]+([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
  const match = text.match(pattern);
  if (match && match[1]) {
    const rawValue = match[1].replace(/,/g, "");
    const numericValue = parseFloat(rawValue);
    if (Number.isFinite(numericValue)) {
      const blockIds = blocks
        .filter((b) => b.text.includes(match[0]))
        .map((b) => b.id || `block-${b.confidence}`);
      return {
        name: "sgstAmount",
        value: Math.round(numericValue * 100),
        confidence: 80,
        sourceSpan: { page: 0, blockIds },
        issues: [],
        requiresReview: false,
      };
    }
  }
  return null;
}

/** Extract IGST amount from OCR text. */
function extractIgstAmount(text: string, blocks: OcrBlock[]): ExtractedField | null {
  const pattern = /(?:IGST|Integrated GST)[:\s]+([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
  const match = text.match(pattern);
  if (match && match[1]) {
    const rawValue = match[1].replace(/,/g, "");
    const numericValue = parseFloat(rawValue);
    if (Number.isFinite(numericValue)) {
      const blockIds = blocks
        .filter((b) => b.text.includes(match[0]))
        .map((b) => b.id || `block-${b.confidence}`);
      return {
        name: "igstAmount",
        value: Math.round(numericValue * 100),
        confidence: 80,
        sourceSpan: { page: 0, blockIds },
        issues: [],
        requiresReview: false,
      };
    }
  }
  return null;
}

/** Extract Cess amount from OCR text. */
function extractCessAmount(text: string, blocks: OcrBlock[]): ExtractedField | null {
  const pattern = /(?:Cess)[:\s]+([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
  const match = text.match(pattern);
  if (match && match[1]) {
    const rawValue = match[1].replace(/,/g, "");
    const numericValue = parseFloat(rawValue);
    if (Number.isFinite(numericValue)) {
      const blockIds = blocks
        .filter((b) => b.text.includes(match[0]))
        .map((b) => b.id || `block-${b.confidence}`);
      return {
        name: "cessAmount",
        value: Math.round(numericValue * 100),
        confidence: 80,
        sourceSpan: { page: 0, blockIds },
        issues: [],
        requiresReview: false,
      };
    }
  }
  return null;
}

// ============================================================
// Main extraction function
// ============================================================

/** Extract invoice header fields from OCR pages. */
export function extractInvoiceFields(
  pages: OcrPage[],
  options?: {
    gstinValidation?: "structural" | "portal" | "none";
  }
): InvoiceExtraction {
  // Default field extraction ordered by typical invoice layout
  const fieldExtractors = [
    { field: "invoiceNumber", extractor: extractInvoiceNumber },
    { field: "invoiceDate", extractor: extractInvoiceDate },
    { field: "supplierGstin", extractor: extractGstin },
    { field: "vendorName", extractor: extractVendorName },
    { field: "taxableValue", extractor: extractTaxableValue },
    { field: "cgstAmount", extractor: extractCgstAmount },
    { field: "sgstAmount", extractor: extractSgstAmount },
    { field: "igstAmount", extractor: extractIgstAmount },
    { field: "cessAmount", extractor: extractCessAmount },
    { field: "totalAmount", extractor: extractTotalAmount },
    { field: "hsnSac", extractor: extractHsnSac },
  ];

  // Extract fields from first page (typically header)
  const extractedFields: ExtractedField[] = [];

  if (pages.length > 0) {
    const pageBlocks = pages[0].blocks;

    for (const { field, extractor } of fieldExtractors) {
      const result = extractor(pages[0].text, pageBlocks);
      if (result) {
        extractedFields.push(result);
      } else {
        // Field not found - mark as requiring review
        extractedFields.push({
          name: field,
          value: null,
          confidence: 0,
          sourceSpan: { page: 0, blockIds: [] },
          issues: ["Field not found in OCR text"],
          requiresReview: true,
        });
      }
    }
  } else {
    // No pages - all fields missing
    for (const { field } of fieldExtractors) {
      extractedFields.push({
        name: field,
        value: null,
        confidence: 0,
        sourceSpan: { page: 0, blockIds: [] },
        issues: ["No OCR pages available"],
        requiresReview: true,
      });
    }
  }

  // Calculate overall confidence
  let totalConfidence = 0;
  let fieldCount = 0;
  const allIssues: string[] = [];

  for (const field of extractedFields) {
    totalConfidence += field.confidence;
    fieldCount++;
    allIssues.push(...field.issues);
    if (field.requiresReview) {
      // Already marked
    }
  }

  const overallConfidence = fieldCount > 0 ? Math.round(totalConfidence / fieldCount) : 0;

  // Arithmetic validation: taxable + taxes should equal total
  const taxableField = extractedFields.find((f) => f.name === "taxableValue");
  const totalField = extractedFields.find((f) => f.name === "totalAmount");
  const cgstField = extractedFields.find((f) => f.name === "cgstAmount");
  const sgstField = extractedFields.find((f) => f.name === "sgstAmount");
  const igstField = extractedFields.find((f) => f.name === "igstAmount");
  const cessField = extractedFields.find((f) => f.name === "cessAmount");

  let balanced = false;
  let differenceMinor = 0;
  let percentageDifference = 0;
  let withinRounding = false;
  const arithmeticIssues: string[] = [];

  if (taxableField && totalField && taxableField.value !== null && totalField.value !== null) {
    const taxableValue = fromMinorUnits(taxableField.value as number);
    const actualTotal = fromMinorUnits(totalField.value as number);

    // Taxes = CGST + SGST + IGST + Cess
    let totalTaxes = 0;
    if (cgstField && cgstField.value !== null) totalTaxes += fromMinorUnits(cgstField.value as number);
    if (sgstField && sgstField.value !== null) totalTaxes += fromMinorUnits(sgstField.value as number);
    if (igstField && igstField.value !== null) totalTaxes += fromMinorUnits(igstField.value as number);
    if (cessField && cessField.value !== null) totalTaxes += fromMinorUnits(cessField.value as number);

    const expectedTotal = taxableValue + totalTaxes;
    differenceMinor = Math.abs(expectedTotal - actualTotal);
    percentageDifference = taxableValue !== 0 ? (differenceMinor / taxableValue) * 100 : 0;
    withinRounding = differenceMinor <= 1; // 1 paise tolerance
    balanced = withinRounding;

    if (!withinRounding) {
      arithmeticIssues.push(
        `Arithmetic mismatch: taxable + taxes = ₹${formatMinor(
          Math.round(expectedTotal * 100)
        )}, but total = ₹${formatMinor(Math.round(actualTotal * 100))}`
      );
    }
  } else {
    arithmeticIssues.push("Unable to validate arithmetic - missing taxable value or total");
    balanced = false;
  }

  // Overall validity
  const criticalFieldsPresent =
    extractedFields.some((f) => f.name === "invoiceNumber" && f.value !== null) &&
    extractedFields.some((f) => f.name === "invoiceDate" && f.value !== null) &&
    extractedFields.some((f) => f.name === "supplierGstin" && f.value !== null) &&
    extractedFields.some((f) => f.name === "taxableValue" && f.value !== null) &&
    extractedFields.some((f) => f.name === "totalAmount" && f.value !== null);

  const isValid = balanced && criticalFieldsPresent;

  // GSTIN structural validation
  const gstinField = extractedFields.find((f) => f.name === "supplierGstin");
  const gstinValue = gstinField?.value as string | undefined;
  const structuralGstinValid = gstinValue ? validateGstinChecksum(gstinValue) : false;

  // Extraction hash for determinism
  const extractionInput = [
    pages.length > 0 ? pages[0].text : "",
    ...extractedFields.map((f) => `${f.name}:${f.value}:${f.confidence}`),
  ].join("|");
  const extractionHash = Buffer.from(extractionInput)
    .toString("base64")
    .substring(0, 32);

  return {
    overallConfidence,
    fields: extractedFields,
    rawText: pages.length > 0 ? pages[0].text : "",
    overallIssues: [...allIssues, ...arithmeticIssues],
    isValid,
    extractionHash,
  };
}

// ============================================================
// Export types and functions
// ============================================================



export { validateGstinChecksum, formatMinor, fromMinorUnits };