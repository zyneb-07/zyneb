import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { ReviewDetail } from "@/components/practice/review-detail";
import { requirePageAuth } from "@/lib/auth/guard";

export const metadata = { title: "Review" };

/**
 * Per-review detail (Phase 6, Sprint 3).
 *
 * The review belongs to an engagement, so the engagement id travels with the
 * link. All authorization, workflow validation and version checks happen in the
 * API/service layer; this page only composes the view.
 */
export default async function ReviewDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ reviewId: string }>;
  searchParams: Promise<{ engagementId?: string }>;
}) {
  await requirePageAuth();
  const { reviewId } = await params;
  const { engagementId } = await searchParams;

  return (
    <div>
      <PageHeader
        title="Review"
        description="Inspect the artifact and the exact version under review, work the correction thread, and act within your role. Approvals recorded here are internal workflow decisions, not statutory attestations."
      />
      <div className="mt-6">
        {engagementId ? (
          <ReviewDetail engagementId={engagementId} reviewId={reviewId} />
        ) : (
          <p className="text-sm text-muted">
            This review needs its engagement context. Open it from the{" "}
            <Link className="font-medium text-accent-strong underline-offset-2 hover:underline" href="/reviews">
              reviews workspace
            </Link>
            .
          </p>
        )}
      </div>
    </div>
  );
}
