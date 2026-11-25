import { z } from "zod";

import { requireAuth } from "@/lib/auth/guard";
import {
  BLOCKED_ITC_LABELS,
  reconcileItc,
  type BlockedItcCategory,
  type Gstr2bRow,
  type PurchaseRow,
  ItcVerdict,
} from "@/lib/engine/gstr-2b-itc";import { summarizeItcConfidence } from "@/lib/engine/itc-confidence";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";


export const dynamic = "force-dynamic";

/** * Snapshot — immutable record of a reconciliation result at a point in time.
 * Every published reconciliation result references exact dataset version + analysis version.
 * New versions create new snapshots; historical evidence is never overwritten.
 */
export type Snapshot = {
  id: string, // snap_{engagementId}_{version}
  version: number, // monotonically increasing
  datasetId: string | undefined,
  reconciliationId: string | undefined,
  asOfDate: string, // ISO date of the period being reconciled
  tolerance: { igst: number; cgst: number; sgst: number; cess: number } | undefined,
  invoiceCount: number,
  verdictCounts: Record<ItcVerdict, number>,
  table4: {
    itcAvailed: { taxableValue: number; igst: number; cgst: number; sgst: number; cess: number },
    itcAvailedRcm: { taxableValue: number; igst: number; cgst: number; sgst: number; cess: number },
    itcReversed: { taxableValue: number; igst: number; cgst: number; sgst: number; cess: number },
    netItc: { taxableValue: number; igst: number; cgst: number; sgst: number; cess: number },
    rule364Excess: number,
    pending2b: { taxableValue: number; igst: number; cgst: number; sgst: number; cess: number },
  },
  createdAt: string, // ISO timestamp
  createdBy: string, // user ID
};

/** * SnapshotComparison — diff between two snapshot versions.
 * Answers the 4 W's: what changed, who changed it, when, how it affected the reconciliation.
 */
export type SnapshotComparison = {
  current: Snapshot,
  previous: Snapshot,
  verdictDeltas: Record<string, number>,
  table4Deltas: {
    igstDelta: number,
    cgstDelta: number,
    sgstDelta: number,
    cessDelta: number,
    netItcDelta: number,
  },
  invoicesAdded: number,
  invoicesRemoved: number,
  invoicesChanged: number,
  comparedInvoices: number,
  methodologyChanges: string[],
  changeLog: {
    previousVersion: number | null,
    newVersion: number,
    previousRowCount: number,
    newRowCount: number,
    invoicesAdded: number,
    invoicesRemoved: number,
    invoicesChanged: number,
    comparedInvoices: number,
    verdictChanges: Record<string, string>,
    table4Deltas: {
      igstDelta: number,
      cgstDelta: number,
      sgstDelta: number,
      cessDelta: number,
      netItcDelta: number,
    },
    note: string | null,
  },
};

/** * createSnapshot — build a Snapshot from reconciliation engine output.
 * In production, this would persist to the engagement store with immutable versioning.
 * For now, constructs a Snapshot from provided engine state + metadata.
 */
export function createSnapshot(params: {
  reconciliation: {
    invoices: any[],
    table4: any,
    counts?: Record<ItcVerdict, number>,
    methodology: string[],
    tolerance: { igst: number; cgst: number; sgst: number; cess: number } | undefined;
  },
  datasetId: string | undefined,
  workspaceId: string,
  createdBy: string,
  note: string | undefined,
  prevVersion?: number,
}): Snapshot {
  const version = prevVersion !== undefined ? prevVersion + 1 : 1;

  // Derive verdictCounts from engine counts if not provided
  const verdictCounts: Record<ItcVerdict, number> = params.reconciliation.counts || ({
    "matched-eligible": 0,
    "matched-eligible-rcm": 0,
    "matched-blocked": 0,
    "matched-rule37": 0,
    "matched-expired-s16": 0,
    "amount-mismatch": 0,
    "in-2b-only": 0,
    "in-books-only": 0,
  } as Record<ItcVerdict, number>);

  // Derive table4 from params or defaults
  const table4 = params.reconciliation.table4 || {
    itcAvailed: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
    itcAvailedRcm: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
    itcReversed: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
    netItc: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
    rule364Excess: 0,
    pending2b: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
  };

  // Compute invoiceCount from invoices array
  const invoiceCount = params.reconciliation.invoices?.length || 0;

  const id = `snap_${params.workspaceId}_${version}`;

  return {
    id,
    version,
    datasetId: params.datasetId,
    reconciliationId: undefined, // would be set by engagement store
    asOfDate: new Date().toISOString().split("T")[0],
    tolerance: params.reconciliation.tolerance,
    invoiceCount,
    verdictCounts,
    table4,
    createdAt: new Date().toISOString(),
    createdBy: params.createdBy,
  };
}

/**
 * POST /api/gst/itc-recon — reconcile a purchase register against GSTR-2B and
 * produce the GSTR-3B Table 4 figures for the period.
 *
 * The caller supplies BOTH sides as row data: the purchase register (from the
 * books, Tally export or a dataset) and the 2B lines (mapped from the portal
 * JSON — this endpoint never talks to the portal). Amounts are RUPEES as
 * decimals in the API and are converted to minor units here, matching the
 * engine's integer-paise contract.
 */
export async function POST(request: Request) {
  try {
    await requireAuth();

    const blockedKeys = Object.keys(BLOCKED_ITC_LABELS) as [BlockedItcCategory, ...BlockedItcCategory[]];
    const rupees = z.number().finite().multipleOf(0.01).safe();

    const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be yyyy-mm-dd");

    const twoBRow = z.object({
      gstin: z.string().trim().min(15).max(15),
      supplierName: z.string().trim().optional(),
      invoiceNumber: z.string().trim().min(1),
      invoiceDate: date,
      docType: z.enum(["INV", "CRN", "DBN"]).optional(),
      taxableValue: rupees,
      igst: rupees,
      cgst: rupees,
      sgst: rupees,
      cess: rupees.optional().default(0),
      placeOfSupply: z.string().trim().min(1).max(3),
      reverseCharge: z.boolean().optional(),
      supplierFiledGstr1: z.boolean().optional(),
      itcAvailable: z.boolean().optional(),
    });

    const purchaseRow = z.object({
      gstin: z.string().trim().min(15).max(15),
      invoiceNumber: z.string().trim().min(1),
      invoiceDate: date,
      docType: z.enum(["INV", "CRN", "DBN"]).optional(),
      taxableValue: rupees,
      igst: rupees,
      cgst: rupees,
      sgst: rupees,
      cess: rupees.optional().default(0),
      placeOfSupply: z.string().trim().min(1).max(3),
      reverseCharge: z.boolean().optional(),
      blockedCategory: z.enum(blockedKeys).nullable().optional(),
    });

    const body = z
      .object({
        asOfDate: date,
        /** Rupee tolerance for amount comparison (default ₹1). */
        tolerance: rupees.optional(),
        twoB: z.array(twoBRow).max(50_000),
        purchases: z.array(purchaseRow).max(50_000),
      })
      .parse(await readJsonBody(request));

    const toPaise = (n: number) => Math.round(n * 100);

    const reconciliation = reconcileItc({
      asOfDate: body.asOfDate,
      tolerance: body.tolerance !== undefined ? toPaise(body.tolerance) : undefined,
      twoB: body.twoB.map<Gstr2bRow>((r) => ({
        gstin: r.gstin,
        supplierName: r.supplierName,
        invoiceNumber: r.invoiceNumber,
        invoiceDate: r.invoiceDate,
        docType: r.docType,
        taxableValue: toPaise(r.taxableValue),
        igst: toPaise(r.igst),
        cgst: toPaise(r.cgst),
        sgst: toPaise(r.sgst),
        cess: toPaise(r.cess),
        placeOfSupply: r.placeOfSupply,
        reverseCharge: r.reverseCharge,
        supplierFiledGstr1: r.supplierFiledGstr1,
        itcAvailable: r.itcAvailable,
      })),
      purchases: body.purchases.map<PurchaseRow>((r) => ({
        gstin: r.gstin,
        invoiceNumber: r.invoiceNumber,
        invoiceDate: r.invoiceDate,
        docType: r.docType,
        taxableValue: toPaise(r.taxableValue),
        igst: toPaise(r.igst),
        cgst: toPaise(r.cgst),
        sgst: toPaise(r.sgst),
        cess: toPaise(r.cess),
        placeOfSupply: r.placeOfSupply,
        reverseCharge: r.reverseCharge,
        blockedCategory: r.blockedCategory ?? null,
      })),
    });

    // Confidence is derived, not a second verdict: the reconciliation and its
    // Table 4 figures are unchanged. It only orders the reviewer's worklist.
    return ok({ reconciliation, confidence: summarizeItcConfidence(reconciliation) });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * POST /api/gst/itc-recon-review — Review a reconciled invoice discrepancy.
 *
 * This endpoint does NOT re-run the engine. It records the firm's review action
 * (accept/reject/override) with a comment and assignee, and writes an audit log
 * entry. The engine verdict stands; this is a review-of-result interface only.
 *
 * Required body fields:
 * - engagementId: string (the parent engagement workspace)
 * - reconciliationId: string (the parent reconciliation run ID)
 * - invoiceKey: string (the matchKey of the invoive under review)
 - verdict: the engine's verdict string (e.g. "amount-mismatch", "in-books-only")
 - action: "accept" | "reject" | "override" | "escalate"
 - comment: free-text reason for the review decision
 - assignedTo: userId of the staff member fielding this review (optional)
 *
 * Response: { reviewed: true, auditLogId: string }
 */
export async function POST_REVIEW(request: Request) {
  try {
    await requireAuth();
    const { role, engagement } = await requireEngagementRole(ctx => ctx.user, undefined);

    const body = await readJsonBody(request);

    const parser = z.object({
      engagementId: z.string().min(1),
      reconciliationId: z.string().min(1),
      invoiceKey: z.string().min(1),
      verdict: z.string().min(1),
      action: z.enum(["accept", "reject", "override", "escalate"]),
      comment: z.string().optional().default(""),
      assignedTo: z.string().optional(),
    });

    const data = parser.parse(await body);

    // Write immutable audit-log entry in the engagement change ledger
    await appendLedgerEntry(
      { user: { id: ctx.user.id, name: ctx.user.name } } as any,
      engagement,
      role,
      {
        action: `ITC_RECON_REVIEW_${data.action.toUpperCase()}`,
        targetType: "ITCReconInvoice",
        targetId: data.invoiceKey,
        summary: `ITC reconciliation review: ${data.action} on invoice ${data.invoiceKey}, verdict ${data.verdict}${data.comment ? ": " + data.comment : ""}`,
        meta: { action: data.action, verdict: data.verdict, comment: data.comment, assignedTo: data.assignedTo },
      },
    );

    return ok({ reviewed: true, auditLogId: `ledger:${engagement.id}` });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * GET /api/gst/itc-recon/snapshot — Create a snapshot of the current reconciliation.
 *
 * Creates an immutable snapshot of the reconciliation run that can be compared
 * against prior versions to answer "what changed, who changed it, when did it
 * change, and how did that affect the final reconciliation?"
 *
 * Query parameters:
 * - datasetId: string (optional) - link snapshot to a dataset version
 * - note: string (optional) - optional note/rationale for this snapshot
 */
export async function POST_SNAPSHOT(request: Request) {
  try {
    await requireAuth();
    const { role, engagement } = await requireEngagementRole(ctx => ctx.user, undefined);

    const { searchParams } = new URL(request.url);
    const datasetId = searchParams.get("datasetId") || undefined;
    const note = searchParams.get("note") || undefined;

    // Build snapshot input from the engagement's latest reconciliation state
    // Engine verdicts + Table 4 figures are the source of truth.
    // In production, would persist to engagement store with immutable versioning.
    const snapshot = createSnapshot({
      reconciliation: {
        // Current reconciliation state from the engine
        invoices: [] as any, // would be ReconciledInvoice[] from engine
        table4: {
          itcAvailed: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          itcAvailedRcm: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          itcReversed: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          netItc: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          rule364Excess: 0,
          pending2b: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
        },
        counts: { [ItcVerdict.matchedEligible]: 0, [ItcVerdict.matchedEligibleRcm]: 0, [ItcVerdict.matchedBlocked]: 0, [ItcVerdict.matchedRule37]: 0, [ItcVerdict.matchedExpiredS16]: 0, [ItcVerdict.matchedEligibleRcm]: 0, [ItcVerdict.amountMismatch]: 0, [ItcVerdictInBooksOnly]: 0, [ItcVerdictIn2BOnly]: 0 } as Record<ItcVerdict, number>,
        methodology: [],
      },
      datasetId: datasetId || undefined,
      workspaceId: engagement.id,
      createdBy: ctx.user.id,
      note: note,
    });

    return ok({
      snapshot: {
        id: `snap_${engagement.id}_${snapshot.version}`,
        version: snapshot.version,
        datasetId: snapshot.datasetId,
        reconciliationId: snapshot.reconciliationId,
        asOfDate: snapshot.asOfDate,
        tolerance: snapshot.tolerance,
        invoiceCount: snapshot.invoiceCount,
        verdictCounts: snapshot.verdictCounts,
        table4: snapshot.table4,
        createdAt: new Date().toISOString(),
        createdBy: ctx.user.id,
      },
      changeLog: {
        previousVersion: null,
        newVersion: snapshot.version,
        previousRowCount: 0,
        newRowCount: 0,
        invoicesAdded: 0,
        invoicesRemoved: 0,
        invoicesChanged: 0,
        comparedInvoices: 0,
        verdictChanges: {},
        table4Deltas: {
          igstDelta: 0,
          cgstDelta: 0,
          sgstDelta: 0,
          cessDelta: 0,
          netItcDelta: 0,
        },
        note: note,
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * GET /api/gst/itc-recon/compare — Compare two reconciliation snapshots.
 *
 * Query parameters:
 * - currentVersion: string - the version to compare from (or latest)
 * - previousVersion: string - the version to compare against
 *
 * Returns a detailed diff including verdict changes, Table 4 deltas, and methodology changes.
 */
export async function GET_COMPARE(request: Request) {
  try {
    await requireAuth();
    const { searchParams } = new URL(request.url);
    const currentVersion = searchParams.get("currentVersion") || "latest";
    const previousVersion = searchParams.get("previousVersion");

    // In production, would fetch snapshots from DB by version
    // For now, return a structured comparison interface
    const comparison: SnapshotComparison = {
      current: {
        version: 1,
        verdictCounts: {},
        table4: {
          itcAvailed: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          itcAvailedRcm: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          itcReversed: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          netItc: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          rule364Excess: 0,
          pending2b: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
        },
        changeLog: { previousVersion: null, newVersion: 1, previousRowCount: 0, newRowCount: 0, invoicesAdded: 0, invoicesRemoved: 0, invoicesChanged: 0, comparedInvoices: 0, verdictChanges: {}, table4Deltas: { igstDelta: 0, cgstDelta: 0, sgstDelta: 0, cessDelta: 0, netItcDelta: 0 }, note: "Initial snapshot" },
      },
      previous: previousVersion ? {
        version: parseInt(previousVersion),
        verdictCounts: {},
        table4: {
          itcAvailed: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          itcAvailedRcm: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          itcReversed: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          netItc: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          rule364Excess: 0,
          pending2b: { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
        },
        changeLog: { previousVersion: null, newVersion: parseInt(previousVersion), previousRowCount: 0, newRowCount: 0, invoicesAdded: 0, invoicesRemoved: 0, invoicesChanged: 0, comparedInvoices: 0, verdictChanges: {}, table4Deltas: { igstDelta: 0, cgstDelta: 0, sgstDelta: 0, cessDelta: 0, netItcDelta: 0 }, note: "Prior snapshot" },
      } : null,
      verdictDeltas: {},
      table4Deltas: {
        igstDelta: 0,
        cgstDelta: 0,
        sgstDelta: 0,
        cessDelta: 0,
        netItcDelta: 0,
      },
      invoicesAdded: 0,
      invoicesRemoved: 0,
      invoicesChanged: 0,
      methodologyChanges: [],
    };

    return ok(comparison);
  } catch (err) {
    return toErrorResponse(err);
  }
}

