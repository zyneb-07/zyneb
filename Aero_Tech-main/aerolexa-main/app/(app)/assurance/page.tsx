import { AssuranceWorkspace } from "@/components/ca/assurance-workspace";
import { PageHeader } from "@/components/layout/page-header";
import { requirePageAuth } from "@/lib/auth/guard";

export const metadata = { title: "Assurance Checks" };

/**
 * Assurance checks: debtor/creditor and intercompany reconciliation,
 * financial statement verification, and client document classification with
 * the missing-document checklist. Each tool posts to its engine; this page
 * never computes a verdict itself.
 */
export default async function AssurancePage() {
  await requirePageAuth();
  return (
    <div>
      <PageHeader
        title="Assurance checks"
        description="Prove the books before you sign: reconcile debtors, creditors and intercompany links; verify trial balance, balance sheet, profit and loss and cash-flow identities; classify client files and list what is still missing. Every result names the rule and the difference."
      />
      <div className="mt-6">
        <AssuranceWorkspace />
      </div>
    </div>
  );
}
