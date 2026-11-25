import { PageHeader } from "@/components/layout/page-header";
import { ReviewsWorkspace } from "@/components/practice/reviews-workspace";
import { requirePageAuth } from "@/lib/auth/guard";

export const metadata = { title: "Reviews" };

/**
 * Reviewer + preparer workspace (Phase 6, Sprint 3).
 *
 * Shows the signed-in user's review workload across their firm's engagements:
 * what is assigned to them and what they have submitted. All authorisation and
 * workflow validation happens in the API/service layer.
 */
export default async function ReviewsPage() {
  const _ctx = await requirePageAuth();

  return (
    <div>
      <PageHeader
        title="Reviews"
        description="Internal review and approval for engagement work — what is waiting on you, what you have submitted, and what needs correcting. Approvals here are internal workflow decisions, not statutory attestations."
      />
      <div className="mt-6">
        <ReviewsWorkspace />
      </div>
    </div>
  );
}
