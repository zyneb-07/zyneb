import dynamic from "next/dynamic";

const GstReconWorkspace = dynamic(
  () => import("@/components/ca/gst-recon-workspace").then((m) => m.GstReconWorkspace),
  {
    loading: () => <p className="text-muted">Loading GST reconciliation…</p>,
  },
);

import { PageHeader } from "@/components/layout/page-header";
import { requirePageAuth } from "@/lib/auth/guard";

/**
 * The product wedge, finally exposed: reconcile a purchase register against
 * GSTR-2B and produce GSTR-3B Table 4. Backed by POST /api/gst/itc-recon.
 *
 * The page is a compute surface, not a portal integration: the caller supplies
 * both sides (the 2B rows are mapped from the portal export), and the response
 * carries the engine's methodology. The registers are not persisted. Only the
 * exceptions the reviewer chooses to track are written to the shared queue, as
 * a source reference and the engine's evidence — never the raw rows.
 */
export default async function GstReconPage() {
  await requirePageAuth();
  return (
    <div>
      <PageHeader
        title="GST Reconciliation"
        description="Match a purchase register against GSTR-2B invoice by invoice, then read the GSTR-3B Table 4 figure the engine derives: 4(A) availed, 4(B)(1) reversals and 4(C) net ITC. Both sides are rows you provide — this tool never calls the GST portal."
      />
      <div className="mt-6">
        <GstReconWorkspace />
      </div>
    </div>
  );
}
