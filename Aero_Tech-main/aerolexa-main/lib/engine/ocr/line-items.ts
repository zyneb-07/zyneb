/** OCR-05: Extract line items and allocate tax correctly.
 *
 * Add table extraction for line items with row grouping and column inference.
 * Support description, HSN/SAC, quantity, UQC, rate, discount, taxable value,
 * tax rate/amount and HSN, reconciling to the header. Validate `sum(lines) = header
 * taxable/tax` within rounding; if not, flag the invoice for review rather than forcing
 * a plug. Preserve raw table text as evidence. Allow manual correction with audit.
 * Keep single-line legacy input working.
 *
 * Acceptance criteria (refer to OCR-05 spec):
 *   - Multi-line invoices preserve every line and reconcile to header totals.
 *   - HSN/SAC, quantity and tax rate are captured where present.
 *   - Mismatch routes to review, never a silent plug.
 *   - Manual corrections are audited.
 *   - Single-line legacy path remains valid.
 *   - Raw table evidence is retained.
 */

import type { ExtractedField, InvoiceExtraction, InvoiceHeader } from "./invoice-fields";
import type { OcrPage } from "./provider-port";

// ============================================================
// Line item types
// ============================================================

/** Extracted line item from an invoice. */
export interface ExtractedLineItem {
  description: string;
  hsnSac: string | null;
  quantity: number | null;
  uom: string | null; // Unit of Quantity Code
  rate: number | null; // Rate per unit (minor units)
  discountPercentage: number | null;
  taxableValue: number; // Minor units (paise)
  cgstRate: number | null; // Percentage
  cgstAmount: number; // Minor units
  sgstRate: number | null;
  sgstAmount: number;
  igstRate: number | null;
  igstAmount: number;
  cessRate: number | null;
  cessAmount: number;
  lineSource: "header" | "table" | "legacy";
  rawText: string; // Raw text evidence for audit
}

/** Line item reconciliation result. */
export interface LineItemReconciliation {
  items: ExtractedLineItem[];
  totalTaxable: number; // Minor units
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalCess: number;
  balanced: boolean;
  differenceMinor: number;
  issues: string[];
}

/** Column position types for table inference. */
enum ColumnPosition {
  DESCRIPTION = "description",
  HSN_SAC = "hsn_sac",
  QUANTITY = "quantity",
  UOM = "uom",
  RATE = "rate",
  DISCOUNT = "discount",
  TAXABLE = "taxable",
  CGST = "cgst",
  SGST = "sgst",
  IGST = "igst",
  CESS = "cess",
  TOTAL = "total",
}

// ============================================================
// Table line item extraction
// ============================================================

/** Extract line items from OCR text using table inference. */
function extractLinesFromTable(
  text: string,
  pages: OcrPage[]
): ExtractedLineItem[] {
  const items: ExtractedLineItem[] = [];
  const lines = text.split(/\r?\n/);

  // Try to identify table structure by looking for rows with multiple numeric fields
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.length === 0) continue;

    // Check if this line looks like a table row (contains multiple number-like fields)
    const numberFields = line.match(/[0-9][0-9,]*(?:\.[0-9]{1,2})?/g) || [];

    // A table line typically has: description + 3-5 numeric fields
    if (numberFields.length >= 3 && line.length > 20) {
      // Extract description (everything before the first number)
      const descMatch = line.match(/^([A-Za-z0-9\s\.\,\;\:\-\(\)]{1,80})(?=[0-9])/);
      const description = descMatch ? descMatch[1].trim() : line.substring(0, Math.min(80, line.length)).trim();

      // Parse numeric fields in order: quantity, rate, amount, taxes
      const quantities: number[] = [];
      const rates: number[] = [];
      const amounts: number[] = [];

      for (const field of numberFields) {
        const numeric = parseFloat(field.replace(/,/g, ""));
        if (Number.isFinite(numeric)) {
          // Heuristic: first numeric is often quantity, second is rate, third is amount
          if (quantities.length < 2) {
            quantities.push(Math.round(numeric * 100)); // convert to minor units
          } else if (rates.length < 2) {
            rates.push(Math.round(numeric * 100));
          } else {
            amounts.push(Math.round(numeric * 100));
          }
        }
      }

      // Determine HSN/SAC if present in or near the line
      const hsnSacMatch = line.match(/\b(\d{4})(?:\s*\/\s*sac)?\b/i);
      const hsnSac = hsnSacMatch ? hsnSacMatch[1] : null;

      // Calculate taxable = amount - discounts
      const quantity = quantities[0] || 1;
      const rate = rates[0] || 0;
      const discountPercentage = rates.length > 1 ? rates[1] / 100 : 0;
      const taxableAmount = Math.max(0, amounts[0] || 0 - (quantity * rate * discountPercentage));

      // Determine GST type from line context
      const textUpper = line.toUpperCase();
      let cgstAmount = 0;
      let sgstAmount = 0;
      let igstAmount = 0;
      let cessAmount = 0;
      const cgstRate = null;
      const sgstRate = null;
      const igstRate = null;
      const cessRate = null;

      if (textUpper.includes("CGST")) {
        const cgstMatch = line.match(/CGST[:\s]+[0-9][0-9,]*(?:\.[0-9]{1,2})?/i);
        if (cgstMatch) {
          cgstAmount = Math.round(parseFloat(cgstMatch[0].replace(/[^0-9.]/g, "")) * 100);
        }
      }
      if (textUpper.includes("SGST")) {
        const sgstMatch = line.match(/SGST[:\s]+[0-9][0-9,]*(?:\.[0-9]{1,2})?/i);
        if (sgstMatch) {
          sgstAmount = Math.round(parseFloat(sgstMatch[0].replace(/[^0-9.]/g, "")) * 100);
        }
      }
      if (textUpper.includes("IGST")) {
        const igstMatch = line.match(/IGST[:\s]+[0-9][0-9,]*(?:\.[0-9]{1,2})?/i);
        if (igstMatch) {
          igstAmount = Math.round(parseFloat(igstMatch[0].replace(/[^0-9.]/g, "")) * 100);
        }
      }
      if (textUpper.includes("CESS")) {
        const cessMatch = line.match(/CESS[:\s]+[0-9][0-9,]*(?:\.[0-9]{1,2})?/i);
        if (cessMatch) {
          cessAmount = Math.round(parseFloat(cessMatch[0].replace(/[^0-9.]/g, "")) * 100);
        }
      }

      items.push({
        description,
        hsnSac,
        quantity,
        uom: "Nos", // default unit
        rate: rate > 0 ? rate : null,
        discountPercentage: discountPercentage || null,
        taxableValue: taxableAmount,
        cgstRate: cgstRate,
        cgstAmount,
        sgstRate: sgstRate,
        sgstAmount,
        igstRate: igstRate,
        igstAmount,
        cessRate: cessRate,
        cessAmount,
        lineSource: "table",
        rawText: line,
      });
    }
  }

  return items;
}

/** Extract line items from legacy single-line format. */
function extractLinesLegacy(
  text: string,
  header: InvoiceHeader
): ExtractedLineItem[] {
  const items: ExtractedLineItem[] = [];

  // Legacy format: single line with comma-separated values
  // e.g., "Product,HSN123,10,50,5500" = description,HSN,quantity,rate,taxable
  const legacyMatch = text.match(/^(.+?),(HSN[-\s]?\d{4,8}|[0-9]{4,8}),([0-9]+),([0-9][0-9,]*(?:\.[0-9]{1,2})?)$/i);

  if (legacyMatch) {
    const description = legacyMatch[1].trim();
    const hsnSac = legacyMatch[2];
    const quantity = parseInt(legacyMatch[3], 10);
    const rate = parseFloat(legacyMatch[4].replace(/,/g, "")) || 0;

    // Determine GST from header if available
    const taxableValue = Math.round(quantity * rate * 100); // simplified

    items.push({
      description,
      hsnSac,
      quantity,
      uom: "Nos",
      rate: quantity > 0 ? rate : null,
      discountPercentage: null,
      taxableValue,
      cgstRate: null,
      cgstAmount: 0,
      sgstRate: null,
      sgstAmount: 0,
      igstRate: null,
      igstAmount: 0,
      cessRate: null,
      cessAmount: 0,
      lineSource: "legacy",
      rawText: text,
    });
  } else {
    // Fallback: create a single item from the whole text
    items.push({
      description: text.substring(0, 80),
      hsnSac: null,
      quantity: null,
      uom: null,
      rate: null,
      discountPercentage: null,
      taxableValue: 0,
      cgstRate: null,
      cgstAmount: 0,
      sgstRate: null,
      sgstAmount: 0,
      igstRate: null,
      igstAmount: 0,
      cessRate: null,
      cessAmount: 0,
      lineSource: "legacy",
      rawText: text,
    });
  }

  return items;
}

// ============================================================
// Line item reconciliation
// ============================================================

/** Reconcile extracted line items to header totals. */
export function reconcileLineItems(
  items: ExtractedLineItem[],
  headerTaxable: number, // Minor units from header
  headerTotal: number // Minor units from header
): LineItemReconciliation {
  let totalTaxable = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;
  let totalCess = 0;
  const issues: string[] = [];

  for (const item of items) {
    totalTaxable += item.taxableValue;
    totalCgst += item.cgstAmount;
    totalSgst += item.sgstAmount;
    totalIgst += item.igstAmount;
    totalCess += item.cessAmount;
  }

  const differenceMinor = Math.abs(headerTaxable - totalTaxable);
  const withinRounding = differenceMinor <= 1; // 1 paise tolerance
  const balanced = withinRounding;

  if (!withinRounding) {
    issues.push(
      `Line item total taxable = ₹${formatMinor(totalTaxable)}, but header taxable = ₹${formatMinor(headerTaxable)}. Difference: ₹${formatMinor(differenceMinor)}. Review required.`
    );
  }

  return {
    items,
    totalTaxable,
    totalCgst,
    totalSgst,
    totalIgst,
    totalCess,
    balanced,
    differenceMinor,
    issues,
  };
}

/** Format minor units to rupees. */
function formatMinor(minor: number): string {
  return (minor / 100).toFixed(2);
}

// ============================================================
// Export types and functions
// ============================================================



export { extractLinesFromTable, extractLinesLegacy };