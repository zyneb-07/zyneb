/**
 * Tax Discrepancies Report Template
 * 
 * Template #4 of 10 (Phase 4: Professional Reporting)
 * 
 * Generates a detailed report of amount mismatches and headwise shifts (IGST/CGST
 * shifts that keep the total tax the same but change the allocation).
 */

import { ItcVerdict } from "@/lib/engine/gstr-2b-itc";
import { BlockedItcCategory } from "@/lib/engine/gstr-2b-itc";
import { BLOCKED_ITC_LABELS } from "@/lib/reports/tax-discrepancies";
import { ReconciledInvoice } from "@/lib/engine/gstr-2b-itc";

/** Tax Discrepancies - Complete Report Schema */
export interface TaxDiscrepancies {
  reconciliationId: string;
  generatedAt: string; // ISO format date-time
  amountMismatches: AmountMismatch[];
  headwiseShifts: HeadwiseShift[];
  summary: TaxDiscrepancySummary;
  disclaimers: {
    notStatutoryFiling: string;
    evidenceBasedOnly: string;
    headwiseShiftAnalysis: string;
  };
}

/** Individual amount mismatch record */
interface AmountMismatch {
  key: string;
  invoiceNumber: string;
  supplierName: string | null;
  twoBAmount: TaxAmounts;
  booksAmount: TaxAmounts;
  taxDifference: TaxDifference;
  reasons: string[];
  blockedCategory: BlockedItcCategory | null;
  suggestedAction: "accept" | "reject" | "override" | "review";
}

/** Tax amounts for a single side (2B or books) */
interface TaxAmounts {
  taxableValue: number; // rupees
  igst: number; // rupees
  cgst: number; // rupees
  sgst: number; // rupees
  cess: number; // rupees
}

/** Tax difference breakdown */
interface TaxDifference {
  total: number; // rupees
  igst: number; // rupees
  cgst: number; // rupees
  sgst: number; // rupees
  cess: number; // rupees
}

/** Headwise shift detection */
interface HeadwiseShift {
  key: string;
  invoiceNumber: string;
  description: "IGST↔CGST shift with same total tax";
  igstDifference: number; // positive = IGST reduced, CGST increased
  cgstDifference: number; // positive = CGST reduced, IGST increased
  netEffect: "no-change-in-total" | "increase" | "decrease";
}

/** Tax discrepancy summary */
interface TaxDiscrepancySummary {
  totalAmountMismatches: number;
  totalHeadwiseShifts: number;
  netTaxEffect: TaxDifference;
  affectedInvoices: number;
  byVerdict: Record<ItcVerdict, number>;
}

/**
 * Generate a Tax Discrepancies report from reconciliation engine output
 * 
 * @param invoices - Array of ReconciledInvoice from the engine
 * @param snapshotId - The snapshot ID for evidence reference
 * @returns Complete TaxDiscrepancies object
 */
export function generateTaxDiscrepancies(
  invoices: ReconciledInvoice[],
  snapshotId: string
): TaxDiscrepancies => {
  // Identify amount mismatches (where total tax differs between 2B and books)
  const amountMismatches = invoices
    .filter(
      (invoice) =>
        invoice.verdict === "amount-mismatch" ||
        (invoice.taxDifference &&
          invoice.taxDifference.total > 0)
    )
    .map((invoice) => {
      const twoBAmount = invoice.twoB || { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 };
      const booksAmount = invoice.books || { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 };
      const taxDifference = invoice.taxDifference || {
        total: 0,
        igst: 0,
        cgst: 0,
        sgst: 0,
        cess: 0,
      };

      // Extract blocked category if any
      const blockedCategory = invoice.blockedCategory
        ? (invoice.blockedCategory as BlockedItcCategory)
        : null;

      // Determine suggested action based on verdict and blocks
      let suggestedAction: "accept" | "reject" | "override" | "review" = "review";
      if (invoice.verdict === "amount-mismatch") {
        suggestedAction = "review";
      } else if (invoice.verdict === "matched-blocked") {
        suggestedAction = "review";
      } else if (invoice.verdict === "matched-eligible") {
        suggestedAction = "accept";
      } else if (invoice.verdict === "in-books-only") {
        suggestedAction = "review";
      }

      return {
        key: invoice.key,
        invoiceNumber: invoice.invoiceNumber,
        supplierName: invoice.supplierName,
        twoBAmount,
        booksAmount,
        taxDifference,
        reasons: invoice.reasons || [],
        blockedCategory,
        suggestedAction,
      };
    });

  // Identify headwise shifts (CGST↔IGST shifts where total tax is the same)
  const headwiseShifts = invoices
    .filter(
      (invoice) =>
        invoice.verdict !== "amount-mismatch" &&
        invoice.taxDifference?.total === 0 &&
        Math.abs((invoice.twoB?.igst || 0) - (invoice.books?.igst || 0)) > 0
    )
    .map((invoice) => {
      const twoGst = invoice.twoB?.igst || 0;
      const booksGst = invoice.books?.igst || 0;
      const igstDifference = twoGst - booksGst; // positive = IGST reduced in books
      const cgstDifference =
        (invoice.twoB?.cgst || 0) - (invoice.books?.cgst || 0); // positive = CGST reduced in books

      let netEffect: "no-change-in-total" | "increase" | "decrease" = "no-change-in-total";
      if (taxDifference?.total > 0) netEffect = "increase";
      else if (taxDifference?.total < 0) netEffect = "decrease";

      return {
        key: invoice.key,
        invoiceNumber: invoice.invoiceNumber,
        description:
          "IGST↔CGST shift with same total tax",
        igstDifference,
        cgstDifference,
        netEffect,
      };
    });

  // Summary statistics
  const byVerdict: Record<ItcVerdict, number> = {
    "matched-eligible": 0,
    "matched-eligible-rcm": 0,
    "matched-blocked": 0,
    "matched-rule37": 0,
    "matched-expired-s16": 0,
    "amount-mismatch": 0,
    "in-2b-only": 0,
    "in-books-only": 0,
  };

  let totalAmountMismatches = 0;
  let totalHeadwiseShifts = 0;
  let netTaxEffectTotal = 0;
  let netIgst = 0;
  let netCgst = 0;
  let netSgst = 0;
  let netCess = 0;
  let affectedInvoices = 0;

  for (const invoice of invoices) {
    const verdict = invoice.verdict as ItcVerdict;
    byVerdict[verdict] = (byVerdict[verdict] || 0) + 1;

    if (invoice.verdict === "amount-mismatch") {
      totalAmountMismatches += 1;
      affectedInvoices += 1;
      netTaxEffectTotal += (invoice.taxDifference?.total || 0);
      netIgst += invoice.taxDifference?.igst || 0;
      netCgst += invoice.taxDifference?.cgst || 0;
      netSgst += invoice.taxDifference?.sgst || 0;
      netCess += invoice.taxDifference?.cess || 0;
    }

    if (
      invoice.verdict !== "amount-mismatch" &&
      invoice.taxDifference?.total === 0 &&
      Math.abs((invoice.twoB?.igst || 0) - (invoice.books?.igst || 0)) > 0
    ) {
      totalHeadwiseShifts += 1;
      affectedInvoices += 1;
    }
  }

  return {
    reconciliationId: snapshotId,
    generatedAt: new Date().toISOString(),
    amountMismatches,
    headwiseShifts,
    summary: {
      totalAmountMismatches,
      totalHeadwiseShifts,
      netTaxEffect: {
        total: netTaxEffectTotal,
        igst: netIgst,
        cgst: netCgst,
        sgst: netSgst,
        cess: netCess,
      },
      affectedInvoices,
      byVerdict,
    },
    disclaimers: {
      notStatutoryFiling:
        "This is not a statutory GST filing. The engine output is for analytical and reconciliation purposes only and does not constitute an official GSTN result. Final filing must be done through the GST portal.",
      evidenceBasedOnly:
        "ITC eligibility is not confirmed. This report presents computed evidence and verdicts based on matching logic and tolerance configuration. Tax eligibility determination is a statutory function and must be assessed by a qualified tax professional.",
      headwiseShiftAnalysis:
        "Headwise shift analysis detects CGST↔IGST allocation shifts even when total tax amounts are identical. A shift from IGST to CGST (or vice versa) does not change the total tax liability but changes the ITC classification. Such shifts may affect input tax credit eligibility and must be reviewed by a qualified tax professional.",
    },
  };
};

export default {
  generateTaxDiscrepancies,
};