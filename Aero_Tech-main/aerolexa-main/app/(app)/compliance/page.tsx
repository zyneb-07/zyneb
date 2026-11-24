import dynamic from "next/dynamic";

const ComplianceCalendarWorkspace = dynamic(() => import("@/components/compliance/compliance-calendar").then((m) => m.ComplianceCalendarWorkspace), {
  loading: () => <p className="text-muted">Loading compliance calendar…</p>,
});

import { PageHeader } from "@/components/layout/page-header";
import { ButtonLink } from "@/components/ui/button";
import { requirePageAuth } from "@/lib/auth/guard";

/**
 * The firm's statutory calendar. Individual compute engines existed, but no
 * screen answered the daily question: what is due next week, for which client,
 * and has anyone filed it?
 */
export default async function CompliancePage() {
  const _ctx = await requirePageAuth();

  return (
    <div>
      <PageHeader
        title="Compliance calendar"
        description="Every client's statutory due dates in one place — GST, TDS, advance tax, ITR, tax audit, ROC and professional tax — with the firm's filed state and the acknowledgement on record."
        actions={
          <ButtonLink href="/dashboard?home=analytics" variant="secondary">
            Analytics home
          </ButtonLink>
        }
      />
      <div className="mt-6">
        <ComplianceCalendarWorkspace />
      </div>
    </div>
  );
}
