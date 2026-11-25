/**
 * Detailed Invoice Matching Report Template
 * 
 * Template #2 of 10 (Phase 4: Professional Reporting)
 * 
 * Generates a per-invoice verdict report with source comparison for all invoices
 * in a reconciliation run.
 */

import { ItcVerdict, type ItcVerdict as ItcVerdictType } from "@/lib/engine/gstr-2b-itc";
import { BlockedItcCategory, type BlockedItcCategory as BlockedItcCategoryType } from "@/lib/engine/gstr-2b-itc";
import { ReconciledInvoice } from "@/lib/engine/gstr-2b-itc";
import { Snapshot } from "@/app/api/gst/itc-recon/route";

/**
 * Blocked ITC category human labels
 */
export const BLOCKED_ITC_LABELS: Record<BlockedItcCategory, string> = {
  "motor-vehicle-seating-13-or-less": "Motor vehicle ≤13 seats (s17(5)(a))",
  "vessels-aircraft": "Vessels / aircraft (s17(5)(ab))",
  "food-and-beverages": "Food & beverages, outdoor catering (s17(5)(b)(i))",
  "beauty-treatment": "Beauty treatment, cosmetic surgery (s17(5)(b)(ii))",
  "membership-of-club": "Club / health & fitness membership (s17(5)(b)(iii))",
  "life-health-insurance": "Life / health insurance (s17(5)(b)(iv))",
  "travel-benefits-employees": "Employee travel benefits (s17(5)(b)(v))",
  "works-contract-immovable": "Works contract for immovable property (s17(5)(c))",
  "construction-immovable": "Construction of immovable property (s17(5)(d))",
  "composition-dealer": "From a composition dealer (s17(5)(e))",
  "non-resident-import": "Non-resident taxable person import (s17(5)(f))",
  "personal-consumption": "Personal consumption (s17(5)(g))",
  "gifts-free-samples": "Gifts / free samples (s17(5)(h))",
  "lost-stolen-destroyed": "Goods lost, stolen, destroyed, written off (s17(5)(i))",
  "tax-paid-u/s-74-129-130": "Tax paid u/s 74/129/130 (s17(5)(j))",
  csr: "CSR expenditure (s17(5)(k))",
  "goods-services-rental-repair-subcontracted": "Goods/services where owner's ITC is blocked (s17(5)(l))",
};

/**
 * Detailed Invoice Matching - Complete Report Schema
 */
export interface DetailedInvoiceMatching {
  reconciliationId: string;
  generatedAt: string; // ISO format date-time
  invoices: Array<DetailedInvoice>;
  summary: InvoiceMatchingSummary;
  disclaimers: {
    notStatutoryFiling: string;
    evidenceBasedOnly: string;
  };
}

interface DetailedInvoice {
  key: string;
  gstin: string;
  supplierName: string | null;
  invoiceNumber: string;
  invoiceDate: string;
  docType: "INV" | "CRN" | "DBN";
  verdict: ItcVerdictType;
  twoB: {
    invoiceNumber: string;
    invoiceDate: string;
    taxableValue: number; // rupees
    igst: number; // rupees
    cgst: number; // rupees
    sgst: number; // rupees
    cess: number; // rupees
  };
  books: {
    invoiceNumber: string;
    taxableValue: number; // rupees
    igst: number; // rupees
    cgst: number; // rupees
    sgst: number; // rupees
    cess: number; // rupees
    reason?: string; // s16(2)(aa) or other reason
  };
  taxDifference: {
    total: number; // rupees
    igst: number; // rupees
    cgst: number; // rupees
    sgst: number; // rupees
    cess: number; // rupees
  };
  blockedCategory: BlockedItcCategoryType | null;
  blockedLabel: string | null;
  reasons: string[]; // engine-determined matching reasons
  s16Ref2aa: string | null; // s16(2)(aa) reference if in-books-only
  s17Ref: string | null; // s17(5) reference if blocked
  matchKey: string; // engine match key
  consumed2b: boolean; // whether the 2B line was consumed in matching
}

/** Summary of invoice matching results */
interface InvoiceMatchingSummary {
  total: number;
  byVerdict: Record<ItcVerdictType, number>;
  blocked: number;
  eligible: number; // matched-eligible + matched-eligible-rcm
  totalTaxValue: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
  ITCIfClaimed: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
}

/**
 * Generate a Detailed Invoice Matching report from engine output
 * 
 * @param invoices - Array of ReconciledInvoice from the engine
 * @param snapshotId - The snapshot ID for evidence reference
 * @returns Complete DetailedInvoiceMatching object
 */
export function generateDetailedInvoiceMatching(
  invoices: ReconciledInvoice[],
  snapshotId: string
): DetailedInvoiceMatching => {
  // Build per-invoice detailed records
  const detailedInvoices = invoices.map((invoice) => {
    const blockedLabel = invoice.blockedCategory
      ? BLOCKED_ITC_LABELS[invoice.blockedCategory as BlockedItcCategory] || invoice.blockedCategory
      : null;

    // Determine s16 reference based on verdict
    let s16Ref2aa: string | null = null;
    if (invoice.verdict === "in-books-only") {
      // Would typically come from the engine's reason field
      s16Ref2aa = "s16(2)(aa) - Input tax blocked under section 16(2)(aa)";
    }

    // Determine s17 reference based on blocked category
    let s17Ref: string | null = null;
    if (invoice.blockedCategory) {
      s17Ref = `s17(5) - ITC blocked under category: ${invoice.blockedCategory}`;
    }

    return {
      key: invoice.key,
      gstin: invoice.gstin,
      supplierName: invoice.supplierName,
      invoiceNumber: invoice.invoiceNumber,
      invoiceDate: invoice.invoiceDate,
      docType: invoice.docType,
      verdict: invoice.verdict as ItcVerdictType,
      twoB: {
        invoiceNumber: invoice.twoB?.invoiceNumber || "",
        invoiceDate: invoice.twoB?.invoiceDate || "",
        taxableValue: invoice.twoB?.taxableValue || 0,
        igst: invoice.twoB?.igst || 0,
        cgst: invoice.twoB?.cgst || 0,
        sgst: invoice.twoB?.sgst || 0,
        cess: invoice.twoB?.cess || 0,
      },
      books: {
        invoiceNumber: invoice.books?.invoiceNumber || "",
        taxableValue: invoice.books?.taxableValue || 0,
        igst: invoice.books?.igst || 0,
        cgst: invoice.books?.cgst || 0,
        sgst: invoice.books?.sgst || 0,
        cess: invoice.books?.cess || 0,
        reason: invoice.reasons?.includes("blocked") ? "s16(2)(aa)" : undefined,
      },
      taxDifference: {
        total: invoice.taxDifference?.total || 0,
        igst: invoice.taxDifference?.igst || 0,
        cgst: invoice.taxDifference?.cgst || 0,
        sgst: invoice.taxDifference?.sgst || 0,
        cess: invoice.taxDifference?.cess || 0,
      },
      blockedCategory: invoice.blockedCategory as BlockedItcCategoryType | null,
      blockedLabel: blockedLabel,
      reasons: invoice.reasons || [],
      s16Ref2aa,
      s17Ref,
      matchKey: invoice.matchKey || "",
      consumed2b: invoice.consumed2b ?? false,
    };
  });

  // Calculate summary statistics
  const byVerdict: Record<ItcVerdictType, number> = {
    "matched-eligible": 0,
    "matched-eligible-rcm": 0,
    "matched-blocked": 0,
    "matched-rule37": 0,
    "matched-expired-s16": 0,
    "amount-mismatch": 0,
    "in-2b-only": 0,
    "in-books-only": 0,
  };

  let blocked = 0;
  let eligible = 0;

  for (const invoice of invoices) {
    const verdict = invoice.verdict as ItcVerdictType;
    byVerdict[verdict] = (byVerdict[verdict] || 0) + 1;

    if (verdict === "matched-eligible" || verdict === "matched-eligible-rcm") {
      eligible += 1;
    }

    if (verdict === "matched-blocked") {
      blocked += 1;
    }
  }

  // Calculate total tax values
  const totalTaxValue = {
    taxableValue: 0,
    igst: 0,
    cgst: 0,
    sgst: 0,
    cess: 0,
  };

  const ITCIfClaimed = {
    taxableValue: 0,
    igst: 0,
    cgst: 0,
    sgst: 0,
    cess: 0,
  };

  for (const invoice of invoices) {
    // Add twoB taxable value to total
    totalTaxValue.taxableValue += invoice.twoB?.taxableValue || 0;
    totalTaxValue.igst += invoice.twoB?.igst || 0;
    totalTaxValue.cgst += invoice.twoB?.cgst || 0;
    totalTaxValue.sgst += invoice.twoB?.sgst || 0;
    totalTaxValue.cess += invoice.twoB?.cess || 0;

    // If eligible for ITC, add to ITCIfClaimed
    const verdict = invoice.verdict as ItcVerdictType;
    if (verdict === "matched-eligible" || verdict === "matched-eligible-rcm") {
      ITCIfClaimed.taxableValue += invoice.twoB?.taxableValue || 0;
      ITCIfClaimed.igst += invoice.twoB?.igst || 0;
      ITCIfClaimed.cgst += invoice.twoB?.cgst || 0;
      ITCIfClaimed.sgst += invoice.twoB?.sgst || 0;
      ITCIfClaimed.cess += invoice.twoB?.cess || 0;
    }
  }

  return {
    reconciliationId: snapshotId,
    generatedAt: new Date().toISOString(),
    invoices: detailedInvoices,
    summary: {
      total: invoices.length,
      byVerdict,
      blocked,
      eligible,
      totalTaxValue,
      ITCIfClaimed,
      // Alias for compatibility
      total: invoices.length,
    },
    disclaimers: {
      notStatutoryFiling:
        "This is not a statutory GST filing. The engine output is for analytical and reconciliation purposes only and does not constitute an official GSTN result. Final filing must be done through the GST portal.",
      evidenceBasedOnly:
        "ITC eligibility is not confirmed. This report presents computed evidence and verdicts based on matching logic and tolerance configuration. Tax eligibility determination is a statutory function and must be assessed by a qualified tax professional.",
    },
  };

export default {
  generateDetailedInvoiceMatching,
};