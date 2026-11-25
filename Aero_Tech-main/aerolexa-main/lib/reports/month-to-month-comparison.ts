/**
 * Month-to-Month Comparison Report Template
 * 
 * Template #8 of 10 (Phase 4: Professional Reporting)
 * 
 * Generates a prior-period vs. current-period comparison with Table 4 deltas and
 * verdict count changes.
 */

import { ItcVerdict } from "@/lib/engine/gstr-2b-itc";
import { ReconciledInvoice } from "@/lib/engine/gstr-2b-itc";
import { Snapshot } from "@/app/api/gst/itc-recon/route";

/** Month-to-Month Comparison - Complete Report Schema */
export interface MonthToMonthComparison {
  currentPeriod: PeriodSummary;
  previousPeriod: PeriodSummary;
  comparisonDeltas: ComparisonDeltas;
  insights: ReportInsights;
  disclaimers: {
    notStatutoryFiling: string;
    evidenceBasedOnly: string;
  };
}

/** Period summary (current or previous) */
interface PeriodSummary {
  periodStart: string; // ISO format date
  periodEnd: string; // ISO format date
  snapshotId: string;
  table4: Table4Figures;
  verdictCounts: Record<ItcVerdict, number>;
  keyMetrics: PeriodKeyMetrics;
}

/** Table 4 figures for a period */
interface Table4Figures {
  itcAvailed: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
  itcAvailedRcm: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
  itcReversed: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
  netItc: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
  rule364Excess: number;
  pending2b: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
}

/** Period key metrics */
interface PeriodKeyMetrics {
  totalInvoices: number;
  totalITC: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
  effectiveTaxRate: number; // percentage on taxable turnover
}

/** Comparison deltas between two periods */
interface ComparisonDeltas {
  table4Deltas: Table4Deltas;
  verdictDeltas: Record<string, number>;
  invoiceDeltas: {
    added: number;
    removed: number;
    changed: number;
  };
  methodologyChanges: string[];
}

/** Table 4 delta figures */
interface Table4Deltas {
  itcAvailed: {
    taxableValueDelta: number;
    igstDelta: number;
    cgstDelta: number;
    sgstDelta: number;
    cessDelta: number;
  };
  itcAvailedRcm: {
    taxableValueDelta: number;
    igstDelta: number;
    cgstDelta: number;
    sgstDelta: number;
    cessDelta: number;
  };
  itcReversed: {
    taxableValueDelta: number;
    igstDelta: number;
    cgstDelta: number;
    sgstDelta: number;
    cessDelta: number;
  };
  netItc: {
    taxableValueDelta: number;
    igstDelta: number;
    cgstDelta: number;
    sgstDelta: number;
    cessDelta: number;
  };
  rule364ExcessDelta: number;
  pending2b: {
    taxableValueDelta: number;
    igstDelta: number;
    cgstDelta: number;
    sgstDelta: number;
    cessDelta: number;
  };
}

/** Report insights */
interface ReportInsights {
  improvingTrends: string[];
  deterioratingTrends: string[];
  notableChanges: string[];
}

/**
 * Generate a Month-to-Month Comparison report from two snapshots
 * 
 * @param currentSnapshot - Current period snapshot
 * @param previousSnapshot - Previous period snapshot
 * @returns Complete MonthToMonthComparison object
 */
export function generateMonthToMonthComparison(
  currentSnapshot: Snapshot,
  previousSnapshot: Snapshot
): MonthToMonthComparison => {
  // Derive period summaries from snapshots
  const currentPeriod: PeriodSummary = {
    periodStart: currentSnapshot.asOfDate || new Date().toISOString().split("T")[0],
    periodEnd: currentSnapshot.asOfDate || new Date().toISOString().split("T")[0],
    snapshotId: currentSnapshot.id,
    table4: currentSnapshot.table4 || {
      itcAvailed: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
      itcAvailedRcm: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
      itcReversed: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
      netItc: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
      rule364Excess: 0,
      pending2b: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
    },
    verdictCounts: currentSnapshot.verdictCounts || {
      "matched-eligible": 0,
      "matched-eligible-rcm": 0,
      "matched-blocked": 0,
      "matched-rule37": 0,
      "matched-expired-s16": 0,
      "amount-mismatch": 0,
      "in-2b-only": 0,
      "in-books-only": 0,
    },
    keyMetrics: {
      totalInvoices: 0,
      totalITC: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
      effectiveTaxRate: 0,
    },
  };

  const previousPeriod: PeriodSummary = {
    periodStart: previousSnapshot.asOfDate || new Date().toISOString().split("T")[0],
    periodEnd: previousSnapshot.asOfDate || new Date().toISOString().split("T")[0],
    snapshotId: previousSnapshot.id,
    table4: previousSnapshot.table4 || {
      itcAvailed: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
      itcAvailedRcm: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
      itcReversed: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
      netItc: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
      rule364Excess: 0,
      pending2b: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
    },
    verdictCounts: previousSnapshot.verdictCounts || {
      "matched-eligible": 0,
      "matched-eligible-rcm": 0,
      "matched-blocked": 0,
      "matched-rule37": 0,
      "matched-expired-s16": 0,
      "amount-mismatch": 0,
      "in-2b-only": 0,
      "in-books-only": 0,
    },
    keyMetrics: {
      totalInvoices: 0,
      totalITC: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
      effectiveTaxRate: 0,
    },
  };

  // Calculate deltas
  const table4Deltas: Table4Deltas = {
    itcAvailed: {
      taxableValueDelta:
        (currentPeriod.table4.itcAvailed.taxableValue ||
          0) -
        (previousPeriod.table4.itcAvailed.taxableValue || 0),
      igstDelta:
        (currentPeriod.table4.itcAvailed.igst || 0) -
        (previousPeriod.table4.itcAvailed.igst || 0),
      cgstDelta:
        (currentPeriod.table4.itcAvailed.cgst || 0) -
        (previousPeriod.table4.itcAvailed.cgst || 0),
      sgstDelta:
        (currentPeriod.table4.itcAvailed.sgst || 0) -
        (previousPeriod.table4.itcAvailed.sgst || 0),
      cessDelta:
        (currentPeriod.table4.itcAvailed.cess || 0) -
        (previousPeriod.table4.itcAvailed.cess || 0),
    },
    itcAvailedRcm: {
      taxableValueDelta:
        (currentPeriod.table4.itcAvailedRcm.taxableValue || 0) -
        (previousPeriod.table4.itcAvailedRcm.taxableValue || 0),
      igstDelta:
        (currentPeriod.table4.itcAvailedRcm.igst || 0) -
        (previousPeriod.table4.itcAvailedRcm.igst || 0),
      cgstDelta:
        (currentPeriod.table4.itcAvailedRcm.cgst || 0) -
        (previousPeriod.table4.itcAvailedRcm.cgst || 0),
      sgstDelta:
        (currentPeriod.table4.itcAvailedRcm.sgst || 0) -
        (previousPeriod.table4.itcAvailedRcm.sgst || 0),
      cessDelta:
        (currentPeriod.table4.itcAvailedRcm.cess || 0) -
        (previousPeriod.table4.itcAvailedRcm.cess || 0),
    },
    itcReversed: {
      taxableValueDelta:
        (currentPeriod.table4.itcReversed.taxableValue || 0) -
        (previousPeriod.table4.itcReversed.taxableValue || 0),
      igstDelta:
        (currentPeriod.table4.itcReversed.igst || 0) -
        (previousPeriod.table4.itcReversed.igst || 0),
      cgstDelta:
        (currentPeriod.table4.itcReversed.cgst || 0) -
        (previousPeriod.table4.itcReversed.cgst || 0),
      sgstDelta:
        (currentPeriod.table4.itcReversed.sgst || 0) -
        (previousPeriod.table4.itcReversed.sgst || 0),
      cessDelta:
        (currentPeriod.table4.itcReversed.cess || 0) -
        (previousPeriod.table4.itcReversed.cess || 0),
    },
    netItc: {
      taxableValueDelta:
        (currentPeriod.table4.netItc.taxableValue || 0) -
        (previousPeriod.table4.netItc.taxableValue || 0),
      igstDelta:
        (currentPeriod.table4.netItc.igst || 0) -
        (previousPeriod.table4.netItc.igst || 0),
      cgstDelta:
        (currentPeriod.table4.netItc.cgst || 0) -
        (previousPeriod.table4.netItc.cgst || 0),
      sgstDelta:
        (currentPeriod.table4.netItc.sgst || 0) -
        (previousPeriod.table4.netItc.sgst || 0),
      cessDelta:
        (currentPeriod.table4.netItc.cess || 0) -
        (previousPeriod.table4.netItc.cess || 0),
    },
    rule364ExcessDelta:
      (currentPeriod.table4.rule364Excess || 0) -
      (previousPeriod.table4.rule364Excess || 0),
    pending2b: {
      taxableValueDelta:
        (currentPeriod.table4.pending2b.taxableValue || 0) -
        (previousPeriod.table4.pending2b.taxableValue || 0),
      igstDelta:
        (currentPeriod.table4.pending2b.igst || 0) -
        (previousPeriod.table4.pending2b.igst || 0),
      cgstDelta:
        (currentPeriod.table4.pending2b.cgst || 0) -
        (previousPeriod.table4.pending2b.cgst || 0),
      sgstDelta:
        (currentPeriod.table4.pending2b.sgst || 0) -
        (previousPeriod.table4.pending2b.sgst || 0),
      cessDelta:
        (currentPeriod.table4.pending2b.cess || 0) -
        (previousPeriod.table4.pending2b.cess || 0),
    },
  };

  // Verdict deltas
  const verdictDeltas: Record<string, number> = {};
  const currentVerdicts = currentSnapshot.verdictCounts || {};
  const previousVerdicts = previousSnapshot.verdictCounts || {};

  const allVerdictKeys = [
    "matched-eligible",
    "matched-eligible-rcm",
    "matched-blocked",
    "matched-rule37",
    "matched-expired-s16",
    "amount-mismatch",
    "in-2b-only",
    "in-books-only",
  ];

  for (const key of allVerdictKeys) {
    verdictDeltas[key] =
      (currentVerdicts[key as ItcVerdict] || 0) -
      (previousVerdicts[key as ItcVerdict] || 0);
  }

  // Invoice deltas (added/removed/changed)
  // Simple count-based delta since we don't have invoice-Level comparison without storage
  const currentInvoiceCount = currentSnapshot.invoiceCount || 0;
  const previousInvoiceCount = previousSnapshot.invoiceCount || 0;

  const invoiceAdded = Math.max(0, currentInvoiceCount - previousInvoiceCount);
  const invoiceRemoved = Math.max(0, previousInvoiceCount - currentInvoiceCount);
  const invoiceChanged =
    currentInvoiceCount > 0 && previousInvoiceCount > 0
      ? Math.min(currentInvoiceCount, previousInvoiceCount) // approximate changed count
      : 0;

  // Methodology changes (detected from tolerance or other params)
  const methodologyChanges: string[] = [];
  if (
    currentSnapshot.tolerance?.igst !== previousSnapshot.tolerance?.igst
  ) {
    methodologyChanges.push(
      `Tolerance IGST changed from ${previousSnapshot.tolerance?.igst} to ${
        currentSnapshot.tolerance?.igst
      } paise`
    );
  }
  if (
    currentSnapshot.tolerance?.cgst !== previousSnapshot.tolerance?.cgst
  ) {
    methodologyChanges.push(
      `Tolerance CGST changed from ${previousSnapshot.tolerance?.cgst} to ${
        currentSnapshot.tolerance?.cgst
      } paise`
    );
  }
  if (
    currentSnapshot.tolerance?.sgst !== previousSnapshot.tolerance?.sgst
  ) {
    methodologyChanges.push(
      `Tolerance SGST changed from ${previousSnapshot.tolerance?.sgst} to ${
        currentSnapshot.tolerance?.sgst
      } paise`
    );
  }
  if (
    currentSnapshot.tolerance?.cess !== previousSnapshot.tolerance?.cess
  ) {
    methodologyChanges.push(
      `Tolerance CESS changed from ${previousSnapshot.tolerance?.cess} to ${
        currentSnapshot.tolerance?.cess
      } paise`
    );

  // Insights
  const improvingTrends: string[] = [];
  const deterioratingTrends: string[] = [];
  const notableChanges: string[] = [];

  // Example insight logic
  if (currentPeriod.keyMetrics.totalITC.taxableValue > 0) {
    const changePercent =
      ((currentPeriod.keyMetrics.totalITC.taxableValue -
        previousPeriod.keyMetrics.totalITC.taxableValue) /
        Math.max(previousPeriod.keyMetrics.totalITC.taxableValue, 1)) *
      100;
    if (changePercent > 5) {
      deterioratingTrends.push(
        `ITC increased by ${changePercent.toFixed(1)}% vs. prior period`
      );
    } else if (changePercent < -5) {
      improvingTrends.push(
        `ITC decreased by ${Math.abs(changePercent).toFixed(1)}% vs. prior period`
      );
    } else {
      notableChanges.push(
        `ITC change within tolerance (±${changePercent.toFixed(1)}%) vs. prior period`
      );
    }
  }

  // Methodology change note
  if (methodologyChanges.length > 0) {
    notableChanges.push(
      `Methodology changes: ${methodologyChanges.join("; ")}`
    );
  }

  if (invoiceAdded > 0) {
    notableChanges.push(
      `${invoiceAdded} new invoice(s) added vs. prior period`
    );
  }
  if (invoiceRemoved > 0) {
    deterioratingTrends.push(
      `${invoiceRemoved} invoice(s) removed vs. prior period`
    );
  }

  return {
    currentPeriod,
    previousPeriod,
    comparisonDeltas: {
      table4Deltas,
      verdictDeltas,
      invoiceDeltas: {
        added: invoiceAdded,
        removed: invoiceRemoved,
        changed: invoiceChanged,
      },
      methodologyChanges,
    },
    insights: {
      improvingTrends,
      deterioratingTrends,
      notableChanges,
    },
    disclaimers: {
      notStatutoryFiling:
        "This is not a statutory GST filing. The engine output is for analytical and reconciliation purposes only and does not constitute an official GSTN result. Final filing must be done through the GST portal.",
      evidenceBasedOnly:
        "ITC eligibility is not confirmed. This report presents computed evidence and verdicts based on matching logic and tolerance configuration. Tax eligibility determination is a statutory function and must be assessed by a qualified tax professional.",
    },
  };
};

export default {
  generateMonthToMonthComparison,
};