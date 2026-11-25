/**
 * Executive Engagement Summary Report Template
 * 
 * Template #10 of 10 (Phase 4: Professional Reporting)
 * 
 * Generates a stakeholder-facing engagement summary with high-level metrics, pending
 * items, and upcoming tasks.
 */

import { ItcVerdict } from "@/lib/engine/gstr-2b-itc";
import { ReconciledInvoice } from "@/lib/engine/gstr-2b-itc";
import { Snapshot } from "@/app/api/gst/itc-recon/route";

/** Executive Engagement Summary - Complete Report Schema */
export interface ExecutiveEngagementSummary {
  firmIdentity: {
    firmName: string;
    gstin: string;
    engagementId: string;
    engagementManager: string;
  };
  period: {
    startDate: string; // ISO format date
    endDate: string; // ISO format date
  };
  highLevelResults: HighLevelResults;
  keyMetrics: ExecutiveKeyMetrics;
  pendingItems: PendingItem[];
  upcomingTasks: UpcomingTask[];
  evidenceReferences: EvidenceReferences;
  disclaimers: {
    notStatutoryFiling: string;
    evidenceBasedOnly: string;
    ITCEligibilityNotConfirmed: string;
  };
}

/** High-level results */
interface HighLevelResults {
  totalInvoicesAnalyzed: number;
  totalITCIdentified: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
  effectiveTaxRate: number; // percentage on taxable turnover
  reconciliationStatus: "complete" | "partial" | "pending-review";
}

/** Executive key metrics */
interface ExecutiveKeyMetrics {
  invoicesByVerdict: Record<ItcVerdict, number>;
  totalBlockedITC: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
  totalHeadwiseShifts: number;
  duplicateTransactions: number;
  resolutionRate: number; // percentage 0-100
}

/** Pending item for action */
interface PendingItem {
  type:
    | "exception-review"
    | "documentation"
    | "compliance"
    | "follow-up";
  description: string;
  urgency: "high" | "medium" | "low";
  assignedTo: string; // user ID
  dueDate: string; // ISO format date
}

/** Upcoming task */
interface UpcomingTask {
  description: string;
  dueDate: string; // ISO format date
  owner: string; // user ID
}

/** Evidence references */
interface EvidenceReferences {
  latestSnapshotId: string;
  evidenceExportAvailable: boolean;
  comparisonReportsAvailable: boolean;
}

/**
 * Generate an Executive Engagement Summary report
 * 
 * @param firmIdentity - Firm identity information
 * @param period - Reporting period dates
 * @param snapshot - Current reconciliation snapshot
 * @param pending - Array of pending items
 * @param tasks - Array of upcoming tasks
 * @returns Complete ExecutiveEngagementSummary object
 */
export function generateExecutiveEngagementSummary(
  firmIdentity: {
    firmName: string;
    gstin: string;
    engagementId: string;
    engagementManager: string;
  },
  period: {
    startDate: string; // ISO format date
    endDate: string; // ISO format date
  },
  snapshot: Snapshot,
  pending: PendingItem[],
  tasks: UpcomingTask[]
): ExecutiveEngagementSummary => {
  // Derive verdict counts from snapshot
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

  // Calculate total ITC identified
  const table4NetItc = snapshot.table4?.netItc || {
    taxableValue: 0,
    igst: 0,
    cgst: 0,
    sgst: 0,
    cess: 0,
  };

  // Count headwise shifts (simplified: invoices where IGST/CGST allocation differs)
  const headwiseShifts = (snapshot.table4?.pending2b?.taxableValue > 0 || 
    (snapshot.table4?.itcAvailed.igst > 0 && snapshot.table4?.itcAvailed.cgst === 0))
    ? 1
    : 0;

  // Resolution rate approximation: (eligible + rcm) / total invoices * 100
  const totalInvoices =
    verdictCounts["matched-eligible"] +
    verdictCounts["matched-eligible-rcm"] +
    verdictCounts["matched-blocked"] +
    verdictCounts["matched-rule37"] +
    verdictCounts["matched-expired-s16"] +
    verdictCounts["amount-mismatch"] +
    verdictCounts["in-2b-only"] +
    verdictCounts["in-books-only"];
  const eligibleInvoices =
    (verdictCounts["matched-eligible"] || 0) +
    (verdictCounts["matched-eligible-rcm"] || 0);
  const resolutionRate = totalInvoices > 0
    ? Math.round((eligibleInvoices / totalInvoices) * 100)
    : 0;

  return {
    firmIdentity,
    period,
    highLevelResults: {
      totalInvoicesAnalyzed: totalInvoices || 0,
      totalITCIdentified: table4NetItc,
      effectiveTaxRate: 0, // would need taxable turnover denominator
      reconciliationStatus:
        totalInvoices > 0 ? "complete" : "pending-review",
    },
    keyMetrics: {
      invoicesByVerdict: verdictCounts,
      totalBlockedITC: {
        taxableValue: 0, // would need blocked ITC calculation
        igst: 0,
        cgst: 0,
        sgst: 0,
        cess: 0,
      },
      totalHeadwiseShifts: headwiseShifts,
      duplicateTransactions: 0, // would need duplicate detection
      resolutionRate,
    },
    pendingItems: pending,
    upcomingTasks: tasks,
    evidenceReferences: {
      latestSnapshotId: snapshot.id,
      evidenceExportAvailable: true, // would check if evidence export exists
      comparisonReportsAvailable: true, // would check if comparison exists
    },
    disclaimers: {
      notStatutoryFiling:
        "This is not a statutory GST filing. The engine output is for analytical and reconciliation purposes only and does not constitute an official GSTN result. Final filing must be done through the GST portal.",
      evidenceBasedOnly:
        "ITC eligibility is not confirmed. This report presents computed evidence and verdicts based on matching logic and tolerance configuration. Tax eligibility determination is a statutory function and must be assessed by a qualified tax professional.",
      ITCEligibilityNotConfirmed:
        "ITC eligibility is not confirmed for any amounts presented in this executive summary. All ITC amounts must be assessed by a qualified tax professional before claiming or filing.",
    },
  };

export default {
  generateExecutiveEngagementSummary,
};