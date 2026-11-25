/**
 * Credit and Debit Note Reconciliation Report Template
 * 
 * Template #7 of 10 (Phase 4: Professional Reporting)
 * 
 * Generates a CRN/DBN chain tracking report with net ITC impact.
 */

import { ItcVerdict } from "@/lib/engine/gstr-2b-itc";
import { BlockedItcCategory } from "@/lib/engine/gstr-2b-itc";
import { ReconciledInvoice } from "@/lib/engine/gstr-2b-itc";

/** Credit and Debit Note Reconciliation - Complete Report Schema */
export interface CreditDebitNoteReconciliation {
  reconciliationId: string;
  generatedAt: string; // ISO format date-time
  crnDbnChain: CrnDbnEntry[];
  summary: CrnDbnSummary;
  disclaimers: {
    notStatutoryFiling: string;
    evidenceBasedOnly: string;
  };
}

/** CRN/DBN chain entry */
interface CrnDbnEntry {
  referenceNumber: string; // CRN or DBN
  originalInvoiceNumber: string;
  originalInvoiceDate: string;
  noteType: "CRN" | "DBN";
  noteAmount: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
  linkedInvoiceKey: string;
  verdict: ItcVerdict;
  matchingStatus: "fully-matched" | "partially-matched" | "unmatched";
  netITCImpact: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
}

/** CRN/DBN summary */
interface CrnDbnSummary {
  totalCRNs: number;
  totalDBNs: number;
  totalNotes: number;
  totalITCReclaimed: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
  totalITCReversed: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
  resolutionRate: number; // percentage 0-100
}

/**
 * Generate a Credit and Debit Note Reconciliation report
 * 
 * @param invoices - Array of ReconciledInvoice from the engine
 * @param snapshotId - The snapshot ID for evidence reference
 * @returns Complete CreditDebitNoteReconciliation object
 */
export function generateCreditDebitNoteReconciliation(
  invoices: ReconciledInvoice[],
  snapshotId: string
): CreditDebitNoteReconciliation => {
  // Filter to invoices with CRN/DBN references
  const noteLinkedInvoices = invoices.filter(
    (invoice) => invoice.invoiceNumber && invoice.matchKey
  );

  // Build CRN/DBN chain entries
  const crnDbnChain = noteLinkedInvoices.map((invoice) => {
    // Determine note type based on verdict or other markers
    const noteType: "CRN" | "DBN" = invoice.verdict === "matched-rule37" ? "DBN" : "CRN";

    const noteTaxableValue = invoice.twoB?.taxableValue || 0;
    const noteIgst = invoice.twoB?.igst || 0;
    const noteCgst = invoice.twoB?.cgst || 0;
    const noteSgst = invoice.twoB?.sgst || 0;
    const noteCess = invoice.twoB?.cess || 0;

    const linkedKey = invoice.matchKey || invoice.key;
    const verdict = invoice.verdict as ItcVerdict;
    const matchingStatus:
      | "fully-matched"
      | "partially-matched"
      | "unmatched" =
      invoice.verdict === "matched-eligible" || invoice.verdict === "matched-eligible-rcm"
        ? "fully-matched"
        : invoice.verdict === "matched-blocked"
        ? "partially-matched"
        : "unmatched";

    // Calculate net ITC impact
    const netTaxableValue = (invoice.twoB?.taxableValue || 0) - (invoice.books?.taxableValue || 0);
    const netIgst = (invoice.twoB?.igst || 0) - (invoice.books?.igst || 0);
    const netCgst = (invoice.twoB?.cgst || 0) - (invoice.books?.cgst || 0);
    const netSgst = (invoice.twoB?.sgst || 0) - (invoice.books?.sgst || 0);
    const netCess = (invoice.twoB?.cess || 0) - (invoice.books?.cess || 0);

    return {
      referenceNumber: invoice.invoiceNumber,
      originalInvoiceNumber: invoice.invoiceNumber,
      originalInvoiceDate: invoice.invoiceDate,
      noteType,
      noteAmount: {
        taxableValue: noteTaxableValue,
        igst: noteIgst,
        cgst: noteCgst,
        sgst: noteSgst,
        cess: noteCess,
      },
      linkedInvoiceKey: linkedKey,
      verdict,
      matchingStatus,
      netITCImpact: {
        taxableValue: netTaxableValue,
        igst: netIgst,
        cgst: netCgst,
        sgst: netSgst,
        cess: netCess,
      },
    };
  });

  // Summary statistics
  const totalCRNs = crnDbnChain.filter((e) => e.noteType === "CRN").length;
  const totalDBNs = crnDbnChain.filter((e) => e.noteType === "DBN").length;
  const totalNotes = crnDbnChain.length;

  // Total ITC reclaimed (from matched-eligible verdicts)
  const totalITCReclaimedIgst = crnDbnChain
    .filter((e) => e.verdict === "matched-eligible")
    .reduce((sum, e) => sum + e.netITCImpact.igst, 0);
  const totalITCReclaimedCgst = crnDbnChain
    .filter((e) => e.verdict === "matched-eligible")
    .reduce((sum, e) => sum + e.netITCImpact.cgst, 0);
  const totalITCReclaimedSgst = crnDbnChain
    .filter((e) => e.verdict === "matched-eligible")
    .reduce((sum, e) => sum + e.netITCImpact.sgst, 0);
  const totalITCReclaimedCess = crnDbnChain
    .filter((e) => e.verdict === "matched-eligible")
    .reduce((sum, e) => sum + e.netITCImpact.cess, 0);

  // Total ITC reversed (from matched-blocked, amount-mismatch, in-books-only verdicts)
  const totalITCReversedIgst = crnDbnChain
    .filter(
      (e) =>
        e.verdict === "matched-blocked" ||
        e.verdict === "amount-mismatch" ||
        e.verdict === "in-books-only"
    )
    .reduce((sum, e) => sum + e.netITCImpact.igst, 0);
  const totalITCReversedCgst = crnDbnChain
    .filter(
      (e) =>
        e.verdict === "matched-blocked" ||
        e.verdict === "amount-mismatch" ||
        e.verdict === "in-books-only"
    )
    .reduce((sum, e) => sum + e.netITCImpact.cgst, 0);
  const totalITCReversedSgst = crnDbnChain
    .filter(
      (e) =>
        e.verdict === "matched-blocked" ||
        e.verdict === "amount-mismatch" ||
        e.verdict === "in-books-only"
    )
    .reduce((sum, e) => sum + e.netITCImpact.sgst, 0);
  const totalITCReversedCess = crnDbnChain
    .filter(
      (e) =>
        e.verdict === "matched-blocked" ||
        e.verdict === "amount-mismatch" ||
        e.verdict === "in-books-only"
    )
    .reduce((sum, e) => sum + e.netITCImpact.cess, 0);

  // Resolution rate: (fully-matched + partially-matched) / total * 100
  const resolved = crnDbnChain.filter(
    (e) => e.matchingStatus === "fully-matched" || e.matchingStatus === "partially-matched"
  ).length;
  const resolutionRate = totalNotes > 0 ? Math.round((resolved / totalNotes) * 100) : 0;

  return {
    reconciliationId: snapshotId,
    generatedAt: new Date().toISOString(),
    crnDbnChain,
    summary: {
      totalCRNs,
      totalDBNs,
      totalNotes,
      totalITCReclaimed: {
        taxableValue: 0, // would need full taxableValue calculations
        igst: totalITCReclaimedIgst,
        cgst: totalITCReclaimedCgst,
        sgst: totalITCReclaimedSgst,
        cess: totalITCReclaimedCess,
      },
      totalITCReversed: {
        taxableValue: 0,
        igst: totalITCReversedIgst,
        cgst: totalITCReversedCgst,
        sgst: totalITCReversedSgst,
        cess: totalITCReversedCess,
      },
      resolutionRate,
    },
    disclaimers: {
      notStatutoryFiling:
        "This is not a statutory GST filing. The engine output is for analytical and reconciliation purposes only and does not constitute an official GSTN result. Final filing must be done through the GST portal.",
      evidenceBasedOnly:
        "ITC eligibility is not confirmed. This report presents computed evidence and verdicts based on matching logic and tolerance configuration. Tax eligibility determination is a statutory function and must be assessed by a qualified tax professional.",
    },
  };

export default {
  generateCreditDebitNoteReconciliation,
};