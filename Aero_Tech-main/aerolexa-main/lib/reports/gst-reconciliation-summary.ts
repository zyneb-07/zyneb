/**
 * GST Reconciliation Summary Report Template
 * 
 * Template #1 of 10 (Phase 4: Professional Reporting)
 * 
 * Generates a B2B-ready GST reconciliation summary with all required fields,
 * Table 4 figures, verdict breakdowns, exceptions, and disclaimers.
 */

import { ItcVerdict } from "@/lib/engine/gstr-2b-itc";
import { BlockedItcCategory } from "@/lib/engine/gstr-2b-itc";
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
 * GST Reconciliation Summary - Complete Report Schema
 */
export interface GstReconciliationSummary {
  clientIdentity: {
    firmName: string;
    gstin: string;
    address: string;
  };
  reportingPeriod: {
    startDate: string; // ISO format date
    endDate: string; // ISO format date
    s16Deadline: string; // ISO format date
  };
  preparationDate: string; // ISO format date-time
  datasetVersions: {
    gstr2bVersion: string;
    purchaseRegisterVersion: string;
    analysisVersion: string;
  };
  reconciliationMethodology: {
    tolerance: {
      igst: number; // in paise
      cgst: number; // in paise
      sgst: number; // in paise
      cess: number; // in paise
    };
    headwiseShiftDetection: boolean;
    matchingAlgorithm: string;
  };
  keyResults: {
    totalInvoices: number;
    totalITC: {
      taxableValue: number; // in rupees
      igst: number; // in rupees
      cgst: number; // in rupees
      sgst: number; // in rupees
      cess: number; // in rupees
    };
    netITC: {
      taxableValue: number; // in rupees
      igst: number; // in rupees
      cgst: number; // in rupees
      sgst: number; // in rupees
      cess: number; // in rupees
    };
    verdictCounts: Record<ItcVerdict, number>;
    table4: {
      itcAvailed: {
        taxableValue: number; // in rupees
        igst: number; // in rupees
        cgst: number; // in rupees
        sgst: number; // in rupees
        cess: number; // in rupees
      };
      itcAvailedRcm: {
        taxableValue: number; // in rupees
        igst: number; // in rupees
        cgst: number; // in rupees
        sgst: number; // in rupees
        cess: number; // in rupees
      };
      itcReversed: {
        taxableValue: number; // in rupees
        igst: number; // in rupees
        cgst: number; // in rupees
        sgst: number; // in rupees
        cess: number; // in rupees
      };
      netItc: {
        taxableValue: number; // in rupees
        igst: number; // in rupees
        cgst: number; // in rupees
        sgst: number; // in rupees
        cess: number; // in rupees
      };
      rule364Excess: number; // in rupees
      pending2b: {
        taxableValue: number; // in rupees
        igst: number; // in rupees
        cgst: number; // in rupees
        sgst: number; // in rupees
        cess: number; // in rupees
      };
    };
  };
  exceptions: {
    amountMismatch: number;
    inBooksOnly: number;
    matchedBlocked: number;
    headwiseShifts: number;
  };
  evidenceReferences: {
    snapshotId: string;
    evidenceExportId: string;
    comparisonLinks: string[]; // e.g., ["snap_eng_1_2 vs snap_eng_1_1"]
  };
  approvalInfo: {
    approvedBy: string; // user ID
    approvedAt: string; // ISO format date-time
    reviewerComments: string | null;
  };
  disclaimers: {
    notStatutoryFiling: string;
    evidenceBasedOnly: string;
    dataResidency?: string | null;
  };
}

/**
 * Generate a GST Reconciliation Summary report from engine state + snapshot
 * 
 * @param snapshot - The reconciliation snapshot (immutable version record)
 * @param firms - Firm identity information
 * @param period - Reporting period dates
 * @param methodology - Reconciliation methodology details
 * @returns Complete GstReconciliationSummary object ready for PDF/XLSX/HTML export
 */
export function generateGstReconciliationSummary(
  snapshot: Snapshot,
  firms: {
    firmName: string;
    gstin: string;
    address: string;
  },
  period: {
    startDate: string; // ISO date
    endDate: string; // ISO date
    s16Deadline: string; // ISO date
  },
  methodology: {
    tolerance: {
      igst: number; // paise
      cgst: number; // paise
      sgst: number; // paise
      cess: number; // paise
    };
    headwiseShiftDetection: boolean;
    matchingAlgorithm: string;
  },
  approvalInfo: {
    approvedBy: string;
    reviewerComments?: string;
  }
): GstReconciliationSummary => {
  // Derive verdictCounts from snapshot - extract from verdictCounts field
  // The snapshot has verdictCounts: Record<ItcVerdict, number>
  const verdictCounts: Record<ItcVerdict, number> = snapshot.verdictCounts || {
    "matched-eligible": 0,
    "matched-eligible-rcm": 0,
    "matched-blocked": 0,
    "matched-rule37": 0,
    "matched-expired-s16": 0,
    "amount-mismatch": 0,
    "in-2b-only": 0,
    "in-books-only": 0,
  };

  // Derive Table 4 figures from snapshot
  const table4 = snapshot.table4 || {
    itcAvailed: {
      taxableValue: 0,
      igst: 0,
      cgst: 0,
      sgst: 0,
      cess: 0,
    },
    itcAvailedRcm: {
      taxableValue: 0,
      igst: 0,
      cgst: 0,
      sgst: 0,
      cess: 0,
    },
    itcReversed: {
      taxableValue: 0,
      igst: 0,
      cgst: 0,
      sgst: 0,
      cess: 0,
    },
    netItc: {
      taxableValue: 0,
      igst: 0,
      cgst: 0,
      sgst: 0,
      cess: 0,
    },
    rule364Excess: 0,
    pending2b: {
      taxableValue: 0,
      igst: 0,
      cgst: 0,
      sgst: 0,
      cess: 0,
    },
  };

  // Calculate totalITC from netITC or sum of eligible verdicts
  const totalITC = {
    taxableValue: table4.netItc.taxableValue,
    igst: table4.netItc.igst,
    cgst: table4.netItc.cgst,
    sgst: table4.netItc.sgst,
    cess: table4.netItc.cess,
  };

  // Calculate exceptions count
  const amountMismatch = verdictCounts["amount-mismatch"] || 0;
  const inBooksOnly = verdictCounts["in-books-only"] || 0;
  const matchedBlocked = verdictCounts["matched-blocked"] || 0;
  const headwiseShifts = (table4.pending2b.taxableValue > 0 || 
    (table4.itcAvailed.igst > 0 && table4.itcAvailed.cgst === 0) ||
    (table4.itcAvailed.cgst > 0 && table4.itcAvailed.igst === 0))
    ? 1
    : 0;

  return {
    clientIdentity: {
      firmName: firms.firmName,
      gstin: firms.gstin,
      address: firms.address,
    },
    reportingPeriod: {
      startDate: period.startDate,
      endDate: period.endDate,
      s16Deadline: period.s16Deadline,
    },
    preparationDate: new Date().toISOString(),
    datasetVersions: {
      gstr2bVersion: "GSTR-2B Current",
      purchaseRegisterVersion: "Firm's Purchase Register",
      analysisVersion: snapshot.version.toString(),
    },
    reconciliationMethodology: {
      tolerance: methodology.tolerance,
      headwiseShiftDetection: methodology.headwiseShiftDetection,
      matchingAlgorithm: methodology.matchingAlgorithm,
    },
    keyResults: {
      totalInvoices: verdictCounts["matched-eligible"] + 
                     verdictCounts["matched-eligible-rcm"] + 
                     verdictCounts["matched-blocked"] + 
                     verdictCounts["matched-rule37"] + 
                     verdictCounts["matched-expired-s16"] + 
                     amountMismatch + 
                     inBooksOnly,
      totalITC,
      netITC: table4.netItc,
      verdictCounts,
      table4,
      // Derive exceptions
      exceptions: {
        amountMismatch,
        inBooksOnly,
        matchedBlocked,
        headwiseShifts,
      },
      evidenceReferences: {
        snapshotId: snapshot.id,
        evidenceExportId: `evidence_${snapshot.id}`,
        comparisonLinks: [], // Would be populated from comparison API
      },
      approvalInfo: {
        approvedBy: approvalInfo.approvedBy,
        reviewerComments: approvalInfo.reviewerComments ?? null,
      },
      disclaimers: {
        notStatutoryFiling:
          "This is not a statutory GST filing. The engine output is for analytical and reconciliation purposes only and does not constitute an official GSTN result. Final filing must be done through the GST portal.",
        evidenceBasedOnly:
          "ITC eligibility is not confirmed. This report presents computed evidence and verdicts based on matching logic and tolerance configuration. Tax eligibility determination is a statutory function and must be assessed by a qualified tax professional.",
        dataResidency: undefined, // Would be set based on data storage location
      },
    },
    // Alias for compatibility
    exceptions: {
      amountMismatch,
      inBooksOnly,
      matchedBlocked,
      headwiseShifts,
    },
  };
};

/**
 * Export the GST Reconciliation Summary as PDF
 * 
 * @param summary - The GstReconciliationSummary object
 * @param options - PDF generation options
 * @returns Promise resolving to PDF buffer
 */
export async function exportGstReconciliationSummaryPdf(
  summary: GstReconciliationSummary,
  options?: {
    title?: string;
    includePageNumbers?: boolean;
    confidential?: boolean;
  }
): Promise<Buffer> {
  // TODO: Implement PDF export using pdfmake or puppeteer
  // This would generate a professional B2B-ready PDF layout
  // For now, throw indicating implementation pending
  throw new Error(
    "PDF export not yet implemented. Use the GstReconciliationSummary schema data for manual PDF generation or implement with pdfmake/puppeteer."
  );
}

/**
 * Export the GST Reconciliation Summary as XLSX
 * 
 * @param summary - The GstReconciliationSummary object
 * @param options - XLSX generation options
 * @returns Promise resolving to XLSX buffer
 */
export async function exportGstReconciliationSummaryXlsx(
  summary: GstReconciliationSummary,
  options?: {
    sheetName?: string;
    includeHeaders?: boolean;
    includeEvidenceReferences?: boolean;
  }
): Promise<Buffer> {
  // TODO: Implement XLSX export using exceljs
  // This would produce a data-friendly spreadsheet with all Table 4 figures,
  // verdict counts, and evidence references
  throw new Error(
    "XLSX export not yet implemented. Use the GstReconciliationSummary schema data for manual XLSX generation or implement with exceljs."
  );
}

/**
 * Export the GST Reconciliation Summary as HTML
 * 
 * @param summary - The GstReconciliationSummary object
 * @param options - HTML generation options
 * @returns Promise resolving to HTML string
 */
export async function exportGstReconciliationSummaryHtml(
  summary: GstReconciliationSummary,
  options?: {
    includeCollapsibleSections?: boolean;
    includeSearch?: boolean;
    printFriendly?: boolean;
  }
): Promise<string> {
  // TODO: Implement HTML export using handlebars/templating
  // This would produce a web-readable, collapsible, searchable HTML report
  throw new Error(
    "HTML export not yet implemented. Use the GstReconciliationSummary schema data for manual HTML generation or implement with a templating engine."
  );
}

export default {
  generateGstReconciliationSummary,
  exportGstReconciliationSummaryPdf,
  exportGstReconciliationSummaryXlsx,
  exportGstReconciliationSummaryHtml,
};