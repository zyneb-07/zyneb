"use client";

/**
 * GST Reconciliation Dashboard.
 *
 * Reads `/api/gst/reconciliation`: matched / partially matched / unmatched
 * invoices, GST demand from unmatched claims, ITC credit utilisation, and the
 * confidence score. Amounts arrive in paise and are formatted as rupees here.
 * An invoice without an IRN can request an internal e-invoice reference, which
 * is labelled as internal (not GSTN-issued) by the API.
 */

import React, { useCallback, useEffect, useState } from "react";

import { CapabilityBadge, CapabilityNotice } from "@/components/compliance/capability-badge";
import { PageHeader } from "@/components/layout/page-header";
import { useDscCertificateValidation } from "@/components/dsc-certificate-status";
import type { CapabilityMeta } from "@/lib/compliance/capability";

type InvoiceState = "matched" | "partially-matched" | "unmatched";

interface DashboardInvoice {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  period: string;
  gstin: string;
  taxableValue: number;
  totalTax: number;
  totalAmount: number;
  state: InvoiceState;
  matched2a2b: boolean;
  itcEligibility: string;
  mismatchReason: string | null;
  irn: string | null;
}

interface DashboardPayload {
  book: { id: string; name: string } | null;
  meta?: { capability: CapabilityMeta };
  period: string;
  generatedAt: string;
  invoices: DashboardInvoice[];
  summary: {
    totalInvoices: number;
    matchedCount: number;
    partiallyMatchedCount: number;
    unmatchedCount: number;
    taxableValue: number;
    totalGstLiability: number;
    totalGstCredit: number;
    netLiability: number;
    reconciliationAccuracy: number;
    confidenceScore: number;
    pendingDscSignOff: number;
  };
  demand: { unmatchedInvoices: number; unmatchedTax: number; mismatchReasons: string[] };
  creditUtilization: {
    eligibleTax: number;
    matchedTax: number;
    utilizationPercent: number;
    blockedTax: number;
  };
}

const EMPTY: DashboardPayload = {
  book: null,
  period: "all",
  generatedAt: "",
  invoices: [],
  summary: {
    totalInvoices: 0,
    matchedCount: 0,
    partiallyMatchedCount: 0,
    unmatchedCount: 0,
    taxableValue: 0,
    totalGstLiability: 0,
    totalGstCredit: 0,
    netLiability: 0,
    reconciliationAccuracy: 0,
    confidenceScore: 0,
    pendingDscSignOff: 0,
  },
  demand: { unmatchedInvoices: 0, unmatchedTax: 0, mismatchReasons: [] },
  creditUtilization: { eligibleTax: 0, matchedTax: 0, utilizationPercent: 0, blockedTax: 0 },
};

function inr(minorUnits: number): string {
  return `₹${(minorUnits / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

const STATE_STYLES: Record<InvoiceState, string> = {
  matched: "bg-success/12 text-success-foreground",
  "partially-matched": "bg-warning/12 text-warning-foreground",
  unmatched: "bg-danger/12 text-danger-foreground",
};

export default function GstReconciliationDashboard() {
  const dsc = useDscCertificateValidation();
  const [data, setData] = useState<DashboardPayload>(EMPTY);
  const [period, setPeriod] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyInvoice, setBusyInvoice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const query = period ? `?period=${encodeURIComponent(period)}` : "";
      const response = await fetch(`/api/gst/reconciliation${query}`, { cache: "no-store" });
      const payload = (await response.json()) as {
        ok?: boolean;
        data?: DashboardPayload;
        meta?: { capability: CapabilityMeta };
        error?: { message?: string };
      };
      if (!response.ok || !payload.ok || !payload.data) {
        throw new Error(payload.error?.message ?? "Failed to load GST reconciliation data");
      }
      setData({ ...EMPTY, ...payload.data, meta: payload.meta });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load GST reconciliation data");
      setData(EMPTY);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void load();
  }, [load]);

  const generateIrn = async (invoiceId: string) => {
    setBusyInvoice(invoiceId);
    setActionError(null);
    try {
      const response = await fetch("/api/e-invoicing/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: { message?: string } };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error?.message ?? "IRN generation failed");
      }
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "IRN generation failed");
    } finally {
      setBusyInvoice(null);
    }
  };

  const { summary, demand, creditUtilization, invoices } = data;

  return (
    <div>
      <PageHeader
        eyebrow="Compliance"
        title="GST reconciliation"
        description={
          data.book
            ? `${data.book.name} · period ${data.period}`
            : "No client book yet — create one in Books to reconcile GST."
        }
        actions={data.meta?.capability ? <CapabilityBadge capability={data.meta.capability} /> : undefined}
      />
      <div className="flex flex-wrap items-center justify-end gap-3 mb-4">
        <div className="flex items-center gap-2">
          <input
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
            placeholder="yyyy-mm"
            className="border rounded px-2 py-1 text-sm"
            aria-label="GST period"
          />
          <span
            className={`inline-flex items-center gap-2 px-2 py-1 rounded text-xs font-medium ${
              dsc.isConfigured ? "bg-success/12 text-success-foreground" : "bg-surface-2 text-muted"
            }`}
          >
            {dsc.isConfigured ? "DSC Active" : "Mock Fallback"}
            {dsc.isValid && typeof dsc.daysUntilExpiry === "number" && dsc.daysUntilExpiry < 30 && (
              <span className="text-danger-foreground">⚠️ Expires soon</span>
            )}
          </span>
        </div>
      </div>

      {data.meta?.capability && <CapabilityNotice capability={data.meta.capability} className="mb-4" />}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <div className="bg-surface-2 rounded-lg p-3">
          <p className="text-sm text-muted">Total Invoices</p>
          <p className="text-2xl font-bold text-foreground">{summary.totalInvoices}</p>
        </div>
        <div className="bg-surface-2 rounded-lg p-3">
          <p className="text-sm text-muted">Matched</p>
          <p className="text-2xl font-bold text-success-foreground">{summary.matchedCount}</p>
        </div>
        <div className="bg-surface-2 rounded-lg p-3">
          <p className="text-sm text-muted">Unmatched</p>
          <p className="text-2xl font-bold text-warning-foreground">{summary.unmatchedCount}</p>
        </div>
        <div className="bg-surface-2 rounded-lg p-3">
          <p className="text-sm text-muted">Confidence</p>
          <p className="text-2xl font-bold text-info-foreground">{summary.confidenceScore}/100</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
        <div className="bg-surface-2 rounded-lg p-3">
          <p className="text-sm text-muted">GST Demand (unmatched tax)</p>
          <p className="text-xl font-bold text-danger-foreground">{inr(demand.unmatchedTax)}</p>
          <p className="text-xs text-muted">
            {demand.unmatchedInvoices} invoice(s) unmatched
            {demand.mismatchReasons.length > 0 ? ` · ${demand.mismatchReasons.length} mismatch reason(s)` : ""}
          </p>
          {demand.mismatchReasons.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs text-warning-foreground">
              {demand.mismatchReasons.slice(0, 5).map((reason) => (
                <li key={reason}>• {reason}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="bg-surface-2 rounded-lg p-3">
          <p className="text-sm text-muted">ITC Credit Utilisation</p>
          <div className="mt-2 h-2 w-full rounded-full bg-surface-3">
            <div
              className="h-2 rounded-full bg-accent-strong"
              style={{ width: `${Math.min(100, creditUtilization.utilizationPercent)}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-muted">
            {creditUtilization.utilizationPercent.toFixed(1)}% · {inr(creditUtilization.matchedTax)} of{" "}
            {inr(creditUtilization.eligibleTax)} matched
            {creditUtilization.blockedTax > 0 ? ` · ${inr(creditUtilization.blockedTax)} blocked` : ""}
          </p>
        </div>
      </div>

      {summary.totalInvoices > 0 && (
        <div className="mb-4">
          <p className="text-sm text-muted">Reconciliation accuracy</p>
          <div className="mt-2 h-2 w-full rounded-full bg-surface-3">
            <div
              className="h-2 rounded-full bg-green-600"
              style={{ width: `${Math.min(100, summary.reconciliationAccuracy)}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-muted">
            {summary.reconciliationAccuracy.toFixed(1)}% · net liability {inr(summary.netLiability)} ·{" "}
            {summary.pendingDscSignOff} without IRN
          </p>
        </div>
      )}

      {actionError && <p className="mb-3 text-sm text-danger-foreground">{actionError}</p>}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full table-auto text-sm">
          <thead>
            <tr className="bg-surface-2 text-left text-xs text-muted uppercase">
              <th className="py-3">Invoice #</th>
              <th className="py-3">GSTIN</th>
              <th className="py-3">State</th>
              <th className="py-3">GST</th>
              <th className="py-3">IRN / reference</th>
              <th className="py-3">Action</th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((invoice) => (
              <tr key={invoice.id} className="border-b hover:bg-surface-2">
                <td className="py-3 font-medium">{invoice.invoiceNumber}</td>
                <td className="py-3 text-muted">{invoice.gstin || "-"}</td>
                <td className="py-3">
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${STATE_STYLES[invoice.state]}`}>
                    {invoice.state}
                  </span>
                </td>
                <td className="py-3">{inr(invoice.totalTax)}</td>
                <td className="py-3 text-xs text-muted">
                  {invoice.irn ? (
                    <span title={data.meta?.capability?.referenceKind ?? "internal reference"}>
                      {invoice.irn.slice(0, 12)}…
                    </span>
                  ) : (
                    "not generated"
                  )}
                </td>
                <td className="py-3">
                  {invoice.irn ? (
                    <span className="text-xs text-muted">Ready</span>
                  ) : (
                    <button
                      type="button"
                      className="text-xs text-info-foreground hover:underline disabled:text-muted"
                      disabled={busyInvoice === invoice.id}
                      onClick={() => void generateIrn(invoice.id)}
                    >
                      {busyInvoice === invoice.id
                        ? "Generating…"
                        : data.meta?.capability?.status === "live"
                          ? "Generate IRN"
                          : "Generate internal ref"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && invoices.length === 0 && (
          <p className="py-6 text-center text-sm text-muted">
            No GST invoices in the register yet. Capture invoices to start reconciliation.
          </p>
        )}
      </div>

      {loading && <p className="mt-4 text-muted">Loading GST reconciliation data...</p>}
      {error && (
        <div className="mt-4 rounded-lg border border-danger/30 bg-danger/12 p-4">
          <p className="text-sm text-danger-foreground">{error}</p>
          <button type="button" className="mt-2 text-xs text-danger-foreground underline" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
