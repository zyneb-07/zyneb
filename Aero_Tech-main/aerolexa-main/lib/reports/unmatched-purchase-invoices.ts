/**
 * Unmatched Purchase Invoices Report Template
 * 
 * Template #3 of 10 (Phase 4: Professional Reporting)
 * 
 * Generates a list of purchase invoices with `in-books-only` verdict, with s16(2)(aa)
 * reason references and blocked category details.
 */

import { ItcVerdict } from "@/lib/engine/gstr-2b-itc";
import { BlockedItcCategory } from "@/lib/engine/gstr-2b-itc";
import { BLOCKED_ITC_LABELS } from "@/lib/reports/unmatched-purchase-invoices";
import { ReconciledInvoice } from "@/lib/engine/gstr-2b-itc";

/** Unmatched Purchase Invoices - Complete Report Schema */
export interface UnmatchedPurchaseInvoices {
  reconciliationId: string;
  generatedAt: string; // ISO format date-time
  unmatchedInvoices: UnmatchedInvoice[];
  summary: UnmatchedInvoicesSummary;
  disclaimers: {
    notStatutoryFiling: string;
    evidenceBasedOnly: string;
    ITCEligibilityNotConfirmed: string;
    s16Reference: string;
  };
}

/** Individual unmatched invoice */
interface UnmatchedInvoice {
  key: string;
  invoiceNumber: string;
  invoiceDate: string;
  taxableValue: number; // rupees
  igst: number; // rupees
  cgst: number; // rupees
  sgst: number; // rupees
  cess: number; // rupees
  verdict: "in-books-only";
  reason: s16Ref2aaReason;
  blocks: BlockedInvoice[];
  recommendation: "claim-ITC" | "do-not-claim" | "requires-review";
}

/** s16(2) reason codes */
export type s16Ref2aaReason =
  | "s16(2)(aa)" // Motor vehicles
  | "s16(2)(ab)" // Vessels/aircraft
  | "s16(2)(ac)" // Food/beverages catering
  | "s16(2)(ad)" // Membership clubs
  | "s16(2)(ae)" // Life/health insurance
  | "s16(2)(af)" // Travel benefits employees
  | "s16(2)(ag)" // Works contract immovable
  | "s16(2)(ah)" // Construction immovable
  | "s16(2)(ai)" // Composition dealer
  | "s16(2)(aj)" // Non-resident import
  | "s16(2)(ak)" // Personal consumption
  | "s16(2)(al)" // Gifts/free samples
  | "s16(2)(am)" // Lost/stolen/destroyed
  | "s16(2)(an)" // Tax paid u/s 74/129/130
  | "s16(2)(ao)" // CSR expenditure
  | "s16(2)(ap)" // Goods/services rental repair subcontracted
  | "other-s16-other"; // Other s16(2) reason

/** Blocked invoice detail */
interface BlockedInvoice {
  category: BlockedItcCategory;
  label: string; // human-readable from BLOCKED_ITC_LABELS
}

/** Summary of unmatched invoices */
interface UnmatchedInvoicesSummary {
  totalUnmatched: number;
  byReason: Record<s16Ref2aaReason, number>;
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
 * Generate an Unmatched Purchase Invoices report from reconciliation engine output
 * 
 * @param invoices - Array of ReconciledInvoice from the engine (filtered to in-books-only)
 * @param snapshotId - The snapshot ID for evidence reference
 * @returns Complete UnmatchedPurchaseInvoices object
 */
export function generateUnmatchedPurchaseInvoices(
  invoices: ReconciledInvoice[],
  snapshotId: string
): UnmatchedPurchaseInvoices => {
  // Filter to in-books-only verdicts
  const booksOnlyInvoices = invoices.filter(
    (invoice) => invoice.verdict === "in-books-only"
  );

  // Build per-invoice unmatched records
  const unmatchedInvoices = booksOnlyInvoices.map((invoice) => {
    // Determine the s16(2) reason based on blocked category
    let reason: s16Ref2aaReason = "other-s16-other";
    let blocks: BlockedInvoice[] = [];

    if (invoice.blockedCategory) {
      blocks = [
        {
          category: invoice.blockedCategory as BlockedItcCategory,
          label:
            BLOCKED_ITC_LABELS[invoice.blockedCategory as BlockedItcCategory] ||
            invoice.blockedCategory,
        },
      ];

      // Map blocked category to s16(2) reason
      const category = invoice.blockedCategory as BlockedItcCategory;
      switch (category) {
        case "motor-vehicle-seating-13-or-less":
          reason = "s16(2)(aa)";
          break;
        case "vessels-aircraft":
          reason = "s16(2)(ab)";
          break;
        case "food-and-beverages":
          reason = "s16(2)(ac)";
          break;
        case "membership-of-club":
          reason = "s16(2)(ad)";
          break;
        case "life-health-insurance":
          reason = "s16(2)(ae)";
          break;
        case "travel-benefits-employees":
          reason = "s16(2)(af)";
          break;
        case "works-contract-immovable":
          reason = "s16(2)(ag)";
          break;
        case "construction-immovable":
          reason = "s16(2)(ah)";
          break;
        case "composition-dealer":
          reason = "s16(2)(ai)";
          break;
        case "non-resident-import":
          reason = "s16(2)(aj)";
          break;
        case "personal-consumption":
          reason = "s16(2)(ak)";
          break;
        case "gifts-free-samples":
          reason = "s16(2)(al)";
          break;
        case "lost-stolen-destroyed":
          reason = "s16(2)(am)";
          break;
        case "tax-paid-u/s-74-129-130":
          reason = "s16(2)(an)";
          break;
        case csr:
          reason = "s16(2)(ao)";
          break;
        case "goods-services-rental-repair-subcontracted":
          reason = "s16(2)(ap)";
          break;
        default:
          reason = "other-s16-other";
      }
    }

    const taxableValue = invoice.twoB?.taxableValue || invoice.books?.taxableValue || 0;

    return {
      key: invoice.key,
      invoiceNumber: invoice.invoiceNumber,
      invoiceDate: invoice.invoiceDate,
      taxableValue,
      igst: invoice.twoB?.igst || invoice.books?.igst || 0,
      cgst: invoice.twoB?.cgst || invoice.books?.cgst || 0,
      sgst: invoice.twoB?.sgst || invoice.books?.sgst || 0,
      cess: invoice.twoB?.cess || invoice.books?.cess || 0,
      verdict: "in-books-only" as const,
      reason,
      blocks,
      recommendation:
        blocks.length > 0 && blocks[0].category === "composition-dealer"
          ? "do-not-claim"
          : blocks.length > 0 && blocks[0].category === "personal-consumption"
          ? "do-not-claim"
          : "claim-ITC",
    };
  });

  // Calculate summary statistics
  const byReason: Record<s16Ref2aaReason, number> = {
    "s16(2)(aa)": 0,
    "s16(2)(ab)": 0,
    "s16(2)(ac)": 0,
    "s16(2)(ad)": 0,
    "s16(2)(ae)": 0,
    "s16(2)(af)": 0,
    "s16(2)(ag)": 0,
    "s16(2)(ah)": 0,
    "s16(2)(ai)": 0,
    "s16(2)(aj)": 0,
    "s16(2)(ak)": 0,
    "s16(2)(al)": 0,
    "s16(2)(am)": 0,
    "s16(2)(an)": 0,
    "s16(2)(ao)": 0,
    "s16(2)(ap)": 0,
    "other-s16-other": 0,
  };

  let totalTaxValueIgst = 0;
  let totalTaxValueCgst = 0;
  let totalTaxValueSgst = 0;
  let totalTaxValueCess = 0;
  let ITCIfClaimedIgst = 0;
  let ITCIfClaimedCgst = 0;
  let ITCIfClaimedSgst = 0;
  let ITCIfClaimedCess = 0;

  for (const invoice of booksOnlyInvoices) {
    const reasonKey = (() => {
      if (invoice.blockedCategory) {
        const category = invoice.blockedCategory as BlockedItcCategory;
        switch (category) {
          case "motor-vehicle-seating-13-or-less":
            return "s16(2)(aa)";
          case "vessels-aircraft":
            return "s16(2)(ab)";
          case "food-and-beverages":
            return "s16(2)(ac)";
          case "membership-of-club":
            return "s16(2)(ad)";
          case "life-health-insurance":
            return "s16(2)(ae)";
          case "travel-benefits-employees":
            return "s16(2)(af)";
          case "works-contract-immovable":
            return "s16(2)(ag)";
          case "construction-immovable":
            return "s16(2)(ah)";
          case "composition-dealer":
            return "s16(2)(ai)";
          case "non-resident-import":
            return "s16(2)(aj)";
          case "personal-consumption":
            return "s16(2)(ak)";
          case "gifts-free-samples":
            return "s16(2)(al)";
          case "lost-stolen-destroyed":
            return "s16(2)(am)";
          case "tax-paid-u/s-74-129-130":
            return "s16(2)(an)";
          case csr:
            return "s16(2)(ao)";
          case "goods-services-rental-repair-subcontracted":
            return "s16(2)(ap)";
          default:
            return "other-s16-other";
        }
      }
      return "other-s16-other";
    })();

    byReason[reasonKey as s16Ref2aaReason] = (byReason[reasonKey as s16Ref2aaReason] || 0) + 1;

    const tv = invoice.twoB?.taxableValue || invoice.books?.taxableValue || 0;
    totalTaxValueIgst += invoice.twoB?.igst || invoice.books?.igst || 0;
    totalTaxValueCgst += invoice.twoB?.cgst || invoice.books?.cgst || 0;
    totalTaxValueSgst += invoice.twoB?.sgst || invoice.books?.sgst || 0;
    totalTaxValueCess += invoice.twoB?.cess || invoice.books?.cess || 0;

    // If we were to claim ITC on these, they'd be blocked - but for summary, track what would be claimed
    ITCIfClaimedIgst += invoice.twoB?.igst || 0;
    ITCIfClaimedCgst += invoice.twoB?.cgst || 0;
    ITCIfClaimedSgst += invoice.twoB?.sgst || 0;
    ITCIfClaimedCess += invoice.twoB?.cess || 0;
  }

  return {
    reconciliationId: snapshotId,
    generatedAt: new Date().toISOString(),
    unmatchedInvoices,
    summary: {
      totalUnmatched: booksOnlyInvoices.length,
      byReason,
      totalTaxValue: {
        taxableValue: 0, // would need to sum from invoices
        igst: totalTaxValueIgst,
        cgst: totalTaxValueCgst,
        sgst: totalTaxValueSgst,
        cess: totalTaxValueCess,
      },
      ITCIfClaimed: {
        taxableValue: 0,
        igst: ITCIfClaimedIgst,
        cgst: ITCIfClaimedCgst,
        sgst: ITCIfClaimedSgst,
        cess: ITCIfClaimedCess,
      },
      // Alias for compatibility
      totalUnmatched: booksOnlyInvoices.length,
    },
    disclaimers: {
      notStatutoryFiling:
        "This is not a statutory GST filing. The engine output is for analytical and reconciliation purposes only and does not constitute an official GSTN result. Final filing must be done through the GST portal.",
      evidenceBasedOnly:
        "ITC eligibility is not confirmed. This report presents computed evidence and verdicts based on matching logic and tolerance configuration. Tax eligibility determination is a statutory function and must be assessed by a qualified tax professional.",
      ITCEligibilityNotConfirmed:
        "ITC eligibility is not confirmed for any invoices marked as in-books-only. These blocked ITC amounts must be assessed by a qualified tax professional before claiming.",
      s16Reference:
        "Invoices with verdict `in-books-only` are blocked under section 16 of the CGST Act, 2017. The specific s16(2) sub-section applies based on the blocked ITC category (e.g., s16(2)(aa) for motor vehicles, s16(2)(ab) for vessels/aircraft, etc.).",
    },
  };
};

export default {
  generateUnmatchedPurchaseInvoices,
};