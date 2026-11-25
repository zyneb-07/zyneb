"use client";

import { AlertTriangle, CheckCircle2, ClipboardCheck, Clock3, MessageSquare, RefreshCw, Send } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/form";
import { Badge, Card, CardContent, type BadgeVariant } from "@/components/ui/primitives";

/**
 * Reviewer + preparer workspace for internal engagement review (Sprint 3).
 *
 * Reads the cross-engagement inbox and drives the validated lifecycle through
 * the engagement review API. Every action is authorized server-side; this
 * component only offers the actions the caller's permissions allow.
 */

interface ReviewView {
  id: string;
  engagementId: string;
  artifactType: string;
  artifactId: string;
  status: string;
  versionReference: string | null;
  submittedAt: string | null;
  dueDate: string | null;
  priority: string | null;
  decisionReason: string | null;
  stale: boolean;
}

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  DRAFT: "default",
  SUBMITTED_FOR_REVIEW: "info",
  REVIEW_IN_PROGRESS: "accent",
  CHANGES_REQUESTED: "warning",
  RESUBMITTED: "info",
  APPROVED: "success",
  REJECTED: "critical",
  WITHDRAWN: "outline",
  ARCHIVED: "default",
};

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  SUBMITTED_FOR_REVIEW: "Submitted",
  REVIEW_IN_PROGRESS: "In review",
  CHANGES_REQUESTED: "Changes requested",
  RESUBMITTED: "Resubmitted",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  ARCHIVED: "Archived",
};

const ARTIFACT_LABEL: Record<string, string> = {
  workingPaper: "Working paper",
  deliverable: "Deliverable",
  complianceFiling: "Compliance filing",
  engagementChangeRequest: "Change request",
};

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" });

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? dateFmt.format(d) : "—";
}

async function jsonFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { credentials: "include", ...init });
  const body = (await res.json().catch(() => null)) as
    | { ok?: boolean; data?: T; error?: { message?: string } }
    | null;
  if (!res.ok || !body?.ok) {
    throw new Error(body?.error?.message ?? `Request failed (${res.status}).`);
  }
  return body.data as T;
}

export function ReviewsWorkspace() {
  const [inbox, setInbox] = useState<{ assignedToMe: ReviewView[]; submittedByMe: ReviewView[]; overdue: ReviewView[] } | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await jsonFetch<{ assignedToMe: ReviewView[]; submittedByMe: ReviewView[]; overdue: ReviewView[] }>(
        "/api/reviews/inbox",
      );
      setInbox(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load reviews.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = useCallback(
    async (review: ReviewView, action: string, extra?: Record<string, unknown>) => {
      setBusyId(review.id);
      setNote(null);
      try {
        await jsonFetch(`/api/organization/engagements/${review.engagementId}/reviews/${review.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, reason: reason.trim() || undefined, ...extra }),
        });
        setNote(`Review ${action === "request-changes" ? "returned for corrections" : action} succeeded.`);
        setReason("");
        setActiveId(null);
        await load();
      } catch (err) {
        setNote(err instanceof Error ? err.message : "Action failed.");
      } finally {
        setBusyId(null);
      }
    },
    [load, reason],
  );

  if (loading) {
    return (
      <Card>
        <CardContent>
          <p className="text-sm text-muted-foreground">Loading review queue…</p>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent>
          <p className="text-sm text-destructive">{error}</p>
          <Button className="mt-3" variant="secondary" onClick={() => void load()}>
            <RefreshCw className="mr-2 h-4 w-4" /> Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const assigned = inbox?.assignedToMe ?? [];
  const submitted = inbox?.submittedByMe ?? [];
  const overdue = inbox?.overdue ?? [];

  return (
    <div className="space-y-6">
      {note && (
        <div className="rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-foreground">{note}</div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard icon={<ClipboardCheck className="h-4 w-4" />} label="Assigned to me" value={assigned.length} />
        <MetricCard icon={<Send className="h-4 w-4" />} label="My submissions" value={submitted.length} />
        <MetricCard icon={<AlertTriangle className="h-4 w-4" />} label="Overdue" value={overdue.length} />
      </div>

      <ReviewSection
        title="Waiting on me"
        description="Reviews assigned to you that are not yet decided."
        reviews={assigned}
        empty="Nothing is waiting for your review."
        renderActions={(review) => (
          <>
            {(review.status === "SUBMITTED_FOR_REVIEW" || review.status === "RESUBMITTED") && (
              <Button size="sm" disabled={busyId === review.id} onClick={() => void act(review, "start")}>
                Start review
              </Button>
            )}
            {review.status === "REVIEW_IN_PROGRESS" && (
              <>
                <Button size="sm" disabled={busyId === review.id} onClick={() => void act(review, "approve")}>
                  <CheckCircle2 className="mr-1 h-4 w-4" /> Approve
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busyId === review.id}
                  onClick={() => setActiveId(activeId === review.id ? null : review.id)}
                >
                  <MessageSquare className="mr-1 h-4 w-4" /> Request changes
                </Button>
              </>
            )}
            {activeId === review.id && (
              <div className="mt-2 w-full">
                <Field label="What needs correcting?">
                  <Textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={3}
                    placeholder="Describe the correction required."
                  />
                </Field>
                <Button
                  size="sm"
                  className="mt-2"
                  disabled={busyId === review.id || reason.trim().length < 3}
                  onClick={() => void act(review, "request-changes")}
                >
                  Send correction request
                </Button>
              </div>
            )}
          </>
        )}
      />

      <ReviewSection
        title="My submissions"
        description="Work you submitted that is still open."
        reviews={submitted}
        empty="You have no open submissions."
        renderActions={(review) => (
          <>
            {review.status === "CHANGES_REQUESTED" && (
              <Button size="sm" disabled={busyId === review.id} onClick={() => void act(review, "resubmit")}>
                Resubmit
              </Button>
            )}
            {(review.status === "SUBMITTED_FOR_REVIEW" || review.status === "CHANGES_REQUESTED") && (
              <Button
                size="sm"
                variant="secondary"
                disabled={busyId === review.id}
                onClick={() => void act(review, "withdraw")}
              >
                Withdraw
              </Button>
            )}
          </>
        )}
      />
    </div>
  );
}

function MetricCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <Card>
      <CardContent>
        <div className="flex items-center gap-2 text-muted-foreground">
          {icon}
          <span className="text-xs uppercase tracking-wide">{label}</span>
        </div>
        <p className="mt-2 text-2xl font-semibold text-foreground">{value}</p>
      </CardContent>
    </Card>
  );
}

function ReviewSection({
  title,
  description,
  reviews,
  empty,
  renderActions,
}: {
  title: string;
  description: string;
  reviews: ReviewView[];
  empty: string;
  renderActions: (review: ReviewView) => React.ReactNode;
}) {
  return (
    <Card>
      <CardContent>
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        {reviews.length === 0 ? (
          <p className="text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ul className="divide-y divide-border">
            {reviews.map((review) => (
              <li key={review.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-foreground">
                      {ARTIFACT_LABEL[review.artifactType] ?? review.artifactType}
                    </span>
                    <Badge variant={STATUS_VARIANT[review.status] ?? "default"}>
                      {STATUS_LABEL[review.status] ?? review.status}
                    </Badge>
                    {review.stale && <Badge variant="warning">Stale version</Badge>}
                    {review.priority && <Badge variant="outline">{review.priority}</Badge>}
                  </div>
                  <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                    <Clock3 className="h-3 w-3" /> Due {fmtDate(review.dueDate)} · Submitted {fmtDate(review.submittedAt)}
                  </p>
                  {review.decisionReason && (
                    <p className="mt-1 text-xs text-muted-foreground">{review.decisionReason}</p>
                  )}
                  <Link
                    href={`/reviews/${review.id}?engagementId=${review.engagementId}`}
                    className="mt-1 inline-block text-xs text-accent underline"
                  >
                    Open review
                  </Link>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">{renderActions(review)}</div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
