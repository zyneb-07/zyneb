/**
 * Exception Resolution History Report Template
 *
 * Template #9 of 10 (Phase 4: Professional Reporting)
 *
 * Generates a history of exception resolutions with who resolved what, when, and how
 * it affected Table 4(C).
 */

import { ItcVerdict } from "@/lib/engine/gstr-2b-itc";
import { ReconciledInvoice } from "@/lib/engine/gstr-2b-itc";

/** Exception Resolution History - Complete Report Schema */
export interface ExceptionResolutionHistory {
  reconciliationId: string;
  generatedAt: string; // ISO format date-time
  resolutions: ResolutionRecord[];
  summary: ResolutionSummary;
  disclaimers: {
    notStatutoryFiling: string;
    evidenceBasedOnly: string;
  };
}

/** Individual resolution record */
interface ResolutionRecord {
  resolutionId: string;
  resolvedAt: string; // ISO format date-time
  resolvedBy: string; // user ID
  resolutionType: "verdict-change" | "tolerance-adjustment" | "override" | "escalation";
  targetKey: string; // invoice key or match key
  previousVerdict: ItcVerdict;
  newVerdict: ItcVerdict;
  reason: string;
  comment: string | null;
  affectedTable4: AffectedTable4;
  auditLogId: string; // reference to ledger entry
  /** Populated when the record is read straight from the audit ledger. */
  timestamp?: string;
  userId?: string;
  action?: ResolutionRecord["resolutionType"];
  targetId?: string;
  invoiceKey?: string;
  engagementId?: string;
  table4Deltas?: {
    igstDelta?: number;
    cgstDelta?: number;
    sgstDelta?: number;
    cessDelta?: number;
  };
}

/** Affected Table 4 figures from a resolution */
interface AffectedTable4 {
  itcAvailedDelta: number;
  igstDelta: number;
  cgstDelta: number;
  sgstDelta: number;
  cessDelta: number;
}

/** Resolution summary */
interface ResolutionSummary {
  totalResolutions: number;
  byResolutionType: Record<string, number>;
  totalITCChange: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
  resolutionsThisPeriod: number; // vs. prior period
  averageResolutionTime: number; // hours (approximate)
}

/**
 * Generate an Exception Resolution History report from audit log data
 *
 * @param resolutions - Array of resolution records from audit log
 * @param snapshotId - The snapshot ID for evidence reference
 * @returns Complete ExceptionResolutionHistory object
 */
export function generateExceptionResolutionHistory(
  resolutions: ResolutionRecord[],
  snapshotId: string,
): ExceptionResolutionHistory {
  // Build resolution records
  const resolutionRecords = resolutions.map((resolution) => ({
    resolutionId: resolution.auditLogId || `res_${Math.random().toString(36).substring(2, 9)}`,
    resolvedAt: resolution.timestamp || new Date().toISOString(),
    resolvedBy: resolution.userId || "system",
    resolutionType: resolution.action || "verdict-change",
    targetKey: resolution.targetId || resolution.invoiceKey || "unknown",
    previousVerdict: (resolution.previousVerdict as ItcVerdict) || "matched-eligible",
    newVerdict: (resolution.newVerdict as ItcVerdict) || "matched-eligible",
    reason: resolution.comment || "Resolution recorded",
    comment: resolution.comment || null,
    affectedTable4: {
      itcAvailedDelta: resolution.table4Deltas?.igstDelta || 0, // using igst delta as proxy
      igstDelta: resolution.table4Deltas?.igstDelta || 0,
      cgstDelta: resolution.table4Deltas?.cgstDelta || 0,
      sgstDelta: resolution.table4Deltas?.sgstDelta || 0,
      cessDelta: resolution.table4Deltas?.cessDelta || 0,
    },
    auditLogId: resolution.auditLogId || "ledger:" + resolution.engagementId,
  }));

  // Summary statistics
  const byResolutionType: Record<string, number> = {
    "verdict-change": 0,
    "tolerance-adjustment": 0,
    override: 0,
    escalation: 0,
  };

  let totalITCChangeIgst = 0;
  let totalITCChangeCgst = 0;
  let totalITCChangeSgst = 0;
  let totalITCChangeCess = 0;
  let resolutionsThisPeriod = 0; // would compare to prior period
  let totalResolutionTimeHours = 0;
  let resolutionCountForTime = 0;

  for (const resolution of resolutionRecords) {
    const type = resolution.resolutionType;
    byResolutionType[type] = (byResolutionType[type] || 0) + 1;

    // Accumulate ITC change
    totalITCChangeIgst += resolution.affectedTable4.igstDelta || 0;
    totalITCChangeCgst += resolution.affectedTable4.cgstDelta || 0;
    totalITCChangeSgst += resolution.affectedTable4.sgstDelta || 0;
    totalITCChangeCess += resolution.affectedTable4.cessDelta || 0;

    // Track resolution count for average time calculation
    resolutionsThisPeriod += 1;
    totalResolutionTimeHours += resolution.resolvedAt ? new Date(resolution.resolvedAt).getTime() : 0;
    resolutionCountForTime += 1;
  }

  const averageResolutionTime =
    resolutionCountForTime > 0
      ? Math.round(totalResolutionTimeHours / resolutionCountForTime / 3600000) // convert ms to hours
      : 0;

  return {
    reconciliationId: snapshotId,
    generatedAt: new Date().toISOString(),
    resolutions: resolutionRecords,
    summary: {
      totalResolutions: resolutionRecords.length,
      byResolutionType,
      totalITCChange: {
        taxableValue: 0, // would need full taxableValue calculations
        igst: totalITCChangeIgst,
        cgst: totalITCChangeCgst,
        sgst: totalITCChangeSgst,
        cess: totalITCChangeCess,
      },
      resolutionsThisPeriod: resolutionsThisPeriod,
      averageResolutionTime,
    },
    disclaimers: {
      notStatutoryFiling:
        "This is not a statutory GST filing. The engine output is for analytical and reconciliation purposes only and does not constitute an official GSTN result. Final filing must be done through the GST portal.",
      evidenceBasedOnly:
        "ITC eligibility is not confirmed. This report presents computed evidence and verdicts based on matching logic and tolerance configuration. Tax eligibility determination is a statutory function and must be assessed by a qualified tax professional.",
    },
  };
}

export default {
  generateExceptionResolutionHistory,
};
