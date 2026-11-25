import { ApiError, assertWorkspaceAccess, type AuthContext } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import {
  buildReconciliationDashboard,
  type ReconciliationDashboard,
  type ReconciliationInvoiceInput,
} from "@/lib/server/gst-reconciliation-dashboard";

/**
 * Canonical GST reconciliation result.
 *
 * The dashboard model remains the UI adapter. This block is the single
 * machine-readable shape every API/UI consumer can compare. `gstr2b.available`
 * is explicit: the current register stores match state, not a full portal 2B
 * snapshot, so the service does not invent a 2B total.
 */
export interface GstReconciliationEvidenceRow {
  invoiceId: string;
  invoiceNumber: string;
  state: "matched" | "partially-matched" | "unmatched";
  tax: number;
  confidence: number;
  reason: string | null;
}

export interface GstReconciliationResult {
  period: string;
  bookId: string;
  books: {
    taxableValue: number;
    tax: number;
    total: number;
  };
  gstr2b: {
    available: boolean;
    matchedTax: number;
    matchedCount: number;
  };
  matched: {
    count: number;
    tax: number;
  };
  unmatched: {
    count: number;
    tax: number;
    reasons: string[];
  };
  itc: {
    eligibleTax: number;
    ineligibleTax: number;
  };
  confidence: number;
  evidenceRows: GstReconciliationEvidenceRow[];
}

export function canonicalFromDashboard(
  bookId: string,
  period: string,
  dashboard: ReconciliationDashboard,
): GstReconciliationResult {
  const matchedInvoices = dashboard.invoices.filter(
    (invoice) => invoice.state === "matched" || invoice.state === "partially-matched",
  );
  const unmatchedInvoices = dashboard.invoices.filter((invoice) => invoice.state === "unmatched");
  const eligibleTax = dashboard.invoices
    .filter((invoice) => invoice.itcEligibility === "eligible")
    .reduce((sum, invoice) => sum + invoice.totalTax, 0);
  const ineligibleTax = dashboard.invoices
    .filter((invoice) => invoice.itcEligibility !== "eligible")
    .reduce((sum, invoice) => sum + invoice.totalTax, 0);

  return {
    period,
    bookId,
    books: {
      taxableValue: dashboard.summary.taxableValue,
      tax: dashboard.summary.totalGstLiability,
      total: dashboard.summary.taxableValue + dashboard.summary.totalGstLiability,
    },
    gstr2b: {
      available: false,
      matchedTax: matchedInvoices.reduce((sum, invoice) => sum + invoice.totalTax, 0),
      matchedCount: matchedInvoices.length,
    },
    matched: {
      count: matchedInvoices.length,
      tax: matchedInvoices.reduce((sum, invoice) => sum + invoice.totalTax, 0),
    },
    unmatched: {
      count: unmatchedInvoices.length,
      tax: unmatchedInvoices.reduce((sum, invoice) => sum + invoice.totalTax, 0),
      reasons: [...new Set(unmatchedInvoices.map((invoice) => invoice.mismatchReason).filter(Boolean))] as string[],
    },
    itc: { eligibleTax, ineligibleTax },
    confidence: dashboard.summary.confidenceScore,
    evidenceRows: dashboard.invoices.map((invoice) => ({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      state: invoice.state,
      tax: invoice.totalTax,
      confidence: invoice.state === "matched" ? 1 : invoice.state === "partially-matched" ? 0.5 : 0,
      reason: invoice.mismatchReason ?? null,
    })),
  };
}

export interface LoadedGstReconciliation {
  book: { id: string; name: string } | null;
  period: string;
  dashboard: ReconciliationDashboard;
  canonical: GstReconciliationResult;
}

export async function loadGstReconciliation(
  ctx: AuthContext,
  input: { bookId?: string | null; period?: string | null } = {},
): Promise<LoadedGstReconciliation> {
  const requestedBookId = input.bookId ?? null;
  const period = input.period ?? "all";

  const book = await prisma.book.findFirst({
    where: {
      workspaceId: ctx.workspace.id,
      ...(requestedBookId ? { id: requestedBookId } : {}),
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true },
  });

  // The lookup is already workspace-scoped; the guard receives the workspace
  // id explicitly because the projection does not select the column.
  assertWorkspaceAccess(ctx, book ? { workspaceId: ctx.workspace.id } : null, "Book");

  if (requestedBookId && !book) {
    // The lookup is already workspace-scoped, so a missing row is either a
    // typo or another tenant's book. Both are a 404, never a data leak.
    throw new ApiError(404, "NOT_FOUND", "Book not found in this workspace.");
  }

  const rows = book
    ? await prisma.gstInvoice.findMany({
        where: { bookId: book.id, ...(input.period ? { period: input.period } : {}) },
        orderBy: [{ invoiceDate: "desc" }, { invoiceNumber: "desc" }],
        take: 500,
      })
    : [];

  const dashboardRows: ReconciliationInvoiceInput[] = rows.map((row) => ({
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    invoiceDate: row.invoiceDate,
    period: row.period,
    supplierGstin: row.supplierGstin,
    recipientGstin: row.recipientGstin,
    taxableValue: row.taxableValue,
    cgstAmount: row.cgstAmount,
    sgstAmount: row.sgstAmount,
    igstAmount: row.igstAmount,
    cessAmount: row.cessAmount,
    matched2a2b: row.matched2a2b,
    itcEligibility: row.itcEligibility,
    mismatchReason: row.mismatchReason,
    irn: row.irn,
  }));

  const dashboard = buildReconciliationDashboard(dashboardRows);
  return {
    book,
    period,
    dashboard,
    canonical: canonicalFromDashboard(book?.id ?? "none", period, dashboard),
  };
}
