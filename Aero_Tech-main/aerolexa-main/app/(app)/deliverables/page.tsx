import dynamic from "next/dynamic";

const DeliverablesHub = dynamic(() => import("@/components/deliverables/deliverables-hub").then((m) => m.DeliverablesHub), {
  loading: () => <p className="text-muted">Loading deliverables…</p>,
});

import { PageHeader } from "@/components/layout/page-header";
import { requirePageAuth } from "@/lib/auth/guard";

/**
 * The deliverable register. Assembly, review, sign-off, issuance and UDIN
 * minting already existed behind the engagement API; without this screen the
 * client portal had nothing to publish and partners had no cross-client view.
 */
export default async function DeliverablesPage() {
  await requirePageAuth();

  return (
    <div>
      <PageHeader
        title="Deliverables"
        description="Every client deliverable across the firm — assembled, reviewed, signed off and issued, with the UDIN minted at issuance. Issued client copies are what the client portal publishes."
      />
      <div className="mt-6">
        <DeliverablesHub />
      </div>
    </div>
  );
}
