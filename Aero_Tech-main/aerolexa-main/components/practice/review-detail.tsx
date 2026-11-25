"use client";

import { AlertTriangle, CheckCircle2, Clock3, MessageSquare, RefreshCw, Send } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/form";
import { Badge, Card, CardContent, CardHeader, CardTitle, type BadgeVariant } from "@/components/ui/primitives";

/**
 * Review detail (Phase 6, Sprint 3).
 *
 * One review: the artifact and the exact version it was captured at, the
 * comment/correction thread, the append-only engagement ledger as a timeline,
 * and the actions the caller's server-computed permissions allow. Nothing here
 * re-implements authorization — the API rejects anything the caller may not do.
 */

interface ReviewView {
  id: string;
  engagementId: string;
  artifactType: string;
  artifactId: string;
  status: string;
  versionReference: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  decidedAt: string | null;
  dueDate: string | null;
  priority: string | null;
  reviewInstructions: string | null;
  decisionReason: string | null;
  stale: boolean;
}

interface CommentView {
  id: string;
  authorId: string | null;
  authorName: string | null;
  text: string;
  category: string;
  severity: string | null;
  createdAt: string;
  isResolved: boolean;
  resolvedAt: string | null;
  authorRoleAtComment: string | null;
}

interface TimelineEntry {
  id: string;
  seq: number;
  action: string;
  summary: string;
  actorPracticeRole: string;
  createdAt: string;
}

interface Permissions {
  canSubmit: boolean;
  canStartReview: boolean;
  canComment: boolean;
  canRespond: boolean;
  canResolveComment: boolean;
  canRequestChanges: boolean;
  canReject: boolean;
  canApprove: boolean;
  canWithdraw: boolean;
  canReopen: boolean;
  canArchive: boolean;
  canViewHistory: boolean;
}

interface DetailResponse {
  review: ReviewView;
  comments: CommentView[];
  timeline: TimelineEntry[];
  permissions: Permissions;
  artifact: { type: string; label: string; versionReference: string; state: string } | null;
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

const CATEGORIES = [
  "DATA_ISSUE",
  "RECONCILIATION_ISSUE",
  "SUPPORTING_EVIDENCE",
  "REPORTING_ISSUE",
  "COMPLIANCE_REVIEW",
  "OTHER",
] as const;

const dateTimeFmt = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function fmt(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? dateTimeFmt.format(d) : "—";
}

async function jsonFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { credentials: "include", ...init });
  const body = (await res.json().catch(() => null)) as
    | { ok?: boolean; data?: T; error?: { message?: string } }
    | null;
  if (!res.ok || !body?.ok) throw new Error(body?.error?.message ?? `Request failed (${res.status}).`);
  return body.data as T;
}

export function ReviewDetail({ engagementId, reviewId }: { engagementId: string; reviewId: string }) {
  const [detail, setDetail] = useState<DetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [commentText, setCommentText] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("DATA_ISSUE");
  const [severity, setSeverity] = useState<"HIGH" | "MEDIUM" | "LOW">("MEDIUM");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");

  const base = `/api/organization/engagements/${engagementId}/reviews/${reviewId}`;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setDetail(await jsonFetch<DetailResponse>(base));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this review.");
    } finally {
      setLoading(false);
    }
  }, [base]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = useCallback(
    async (action: string, extra?: Record<string, unknown>) => {
      setBusy(true);
      setNote(null);
      try {
        await jsonFetch(base, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, reason: reason.trim() || undefined, ...extra }),
        });
        setNote(`Action “${action}” recorded.`);
        setReason("");
        await load();
      } catch (err) {
        setNote(err instanceof Error ? err.message : "Action failed.");
      } finally {
        setBusy(false);
      }
    },
    [base, load, reason],
  );

  const addComment = useCallback(async () => {
    if (commentText.trim().length < 2) return;
    setBusy(true);
    try {
      await jsonFetch(`${base}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: commentText.trim(), category, severity }),
      });
      setCommentText("");
      setNote("Comment added.");
      await load();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Could not add the comment.");
    } finally {
      setBusy(false);
    }
  }, [base, category, commentText, load, severity]);

  const reply = useCallback(
    async (commentId: string) => {
      if (replyText.trim().length < 2) return;
      setBusy(true);
      try {
        await jsonFetch(`${base}/comments/${commentId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: replyText.trim() }),
        });
        setReplyText("");
        setReplyTo(null);
        setNote("Response recorded.");
        await load();
      } catch (err) {
        setNote(err instanceof Error ? err.message : "Could not record the response.");
      } finally {
        setBusy(false);
      }
    },
    [base, load, replyText],
  );

  const resolve = useCallback(
    async (commentId: string) => {
      setBusy(true);
      try {
        await jsonFetch(`${base}/comments/${commentId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ note: "Correction verified by reviewer." }),
        });
        setNote("Correction marked as addressed.");
        await load();
      } catch (err) {
        setNote(err instanceof Error ? err.message : "Could not resolve the comment.");
      } finally {
        setBusy(false);
      }
    },
    [base, load],
  );

  if (loading) {
    return (
      <Card>
        <CardContent>
          <p className="text-sm text-muted-foreground">Loading review…</p>
        </CardContent>
      </Card>
    );
  }

  if (error || !detail) {
    return (
      <Card>
        <CardContent>
          <p className="text-sm text-destructive">{error ?? "Review not found."}</p>
          <Button className="mt-3" variant="secondary" onClick={() => void load()}>
            <RefreshCw className="mr-2 h-4 w-4" /> Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const { review, comments, timeline, permissions, artifact } = detail;
  const canDecide = permissions.canApprove || permissions.canRequestChanges || permissions.canReject;
  const canPrepareActions = permissions.canWithdraw || permissions.canReopen || permissions.canArchive;

  return (
    <div className="space-y-6">
      {note && (
        <div className="rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-foreground">{note}</div>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>{artifact?.label ?? `Artifact ${review.artifactId}`}</CardTitle>
            <div className="flex items-center gap-2">
              {review.priority && <Badge variant="outline">{review.priority}</Badge>}
              <Badge variant={STATUS_VARIANT[review.status] ?? "default"}>
                {STATUS_LABEL[review.status] ?? review.status}
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted">Artifact type</dt>
              <dd>{artifact?.type ?? review.artifactType}</dd>
            </div>
            <div>
              <dt className="text-muted">Artifact state</dt>
              <dd>{artifact?.state ?? "unavailable"}</dd>
            </div>
            <div>
              <dt className="text-muted">Version reviewed</dt>
              <dd className="break-all font-mono text-xs">{review.versionReference ?? "not captured"}</dd>
            </div>
            <div>
              <dt className="text-muted">Current artifact version</dt>
              <dd className="break-all font-mono text-xs">{artifact?.versionReference ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted">Submitted</dt>
              <dd>{fmt(review.submittedAt)}</dd>
            </div>
            <div>
              <dt className="text-muted">Due</dt>
              <dd className="flex items-center gap-1">
                <Clock3 className="h-3.5 w-3.5" /> {fmt(review.dueDate)}
              </dd>
            </div>
          </dl>

          {review.stale && (
            <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              The artifact changed after submission. Approval is blocked until the work is resubmitted at the current
              version.
            </p>
          )}

          {review.reviewInstructions && (
            <div>
              <p className="text-sm text-muted">Review instructions</p>
              <p className="mt-1 whitespace-pre-wrap text-sm">{review.reviewInstructions}</p>
            </div>
          )}

          {review.decisionReason && (
            <div>
              <p className="text-sm text-muted">Decision reason</p>
              <p className="mt-1 whitespace-pre-wrap text-sm">{review.decisionReason}</p>
            </div>
          )}

          {(canDecide || canPrepareActions) && (
            <div className="space-y-3 border-t border-border pt-4">
              <Field label="Reason / note (required for corrections, rejection, reopen)">
                <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
              </Field>
              <div className="flex flex-wrap gap-2">
                {(review.status === "SUBMITTED_FOR_REVIEW" || review.status === "RESUBMITTED") &&
                  permissions.canStartReview && (
                    <Button size="sm" disabled={busy} onClick={() => void act("start")}>
                      Start review
                    </Button>
                  )}
                {review.status === "REVIEW_IN_PROGRESS" && permissions.canApprove && (
                  <Button size="sm" disabled={busy} onClick={() => void act("approve")}>
                    <CheckCircle2 className="mr-1 h-4 w-4" /> Approve
                  </Button>
                )}
                {review.status === "REVIEW_IN_PROGRESS" && permissions.canRequestChanges && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy || reason.trim().length < 3}
                    onClick={() => void act("request-changes")}
                  >
                    Request changes
                  </Button>
                )}
                {review.status === "REVIEW_IN_PROGRESS" && permissions.canReject && (
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busy || reason.trim().length < 3}
                    onClick={() => void act("reject")}
                  >
                    Reject
                  </Button>
                )}
                {review.status === "CHANGES_REQUESTED" && permissions.canRespond && (
                  <Button size="sm" disabled={busy} onClick={() => void act("resubmit")}>
                    Resubmit corrected work
                  </Button>
                )}
                {permissions.canWithdraw &&
                  (review.status === "SUBMITTED_FOR_REVIEW" ||
                    review.status === "CHANGES_REQUESTED" ||
                    review.status === "RESUBMITTED") && (
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => void act("withdraw")}>
                      Withdraw
                    </Button>
                  )}
                {permissions.canReopen && (review.status === "APPROVED" || review.status === "REJECTED") && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy || reason.trim().length < 3}
                    onClick={() => void act("reopen")}
                  >
                    Reopen
                  </Button>
                )}
                {permissions.canArchive && (review.status === "APPROVED" || review.status === "REJECTED" || review.status === "WITHDRAWN") && (
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void act("archive")}>
                    Archive
                  </Button>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Comments and corrections</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {comments.length === 0 && <p className="text-sm text-muted-foreground">No comments yet.</p>}
          <ul className="space-y-3">
            {comments.map((c) => (
              <li key={c.id} className="rounded-md border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm">
                    <MessageSquare className="h-4 w-4" />
                    <span className="font-medium">{c.authorName ?? "Unknown author"}</span>
                    {c.authorRoleAtComment && <span className="text-muted">· {c.authorRoleAtComment}</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    {c.severity && <Badge variant={c.severity === "HIGH" ? "critical" : "outline"}>{c.severity}</Badge>}
                    <Badge variant={c.isResolved ? "success" : "warning"}>
                      {c.isResolved ? "Addressed" : "Open"}
                    </Badge>
                  </div>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm">{c.text}</p>
                <p className="mt-1 text-xs text-muted">
                  {c.category.replace(/_/g, " ").toLowerCase()} · {fmt(c.createdAt)}
                  {c.resolvedAt ? ` · resolved ${fmt(c.resolvedAt)}` : ""}
                </p>
                {!c.isResolved && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {permissions.canRespond && (
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => setReplyTo(replyTo === c.id ? null : c.id)}
                      >
                        Respond
                      </Button>
                    )}
                    {permissions.canResolveComment && (
                      <Button size="xs" variant="ghost" disabled={busy} onClick={() => void resolve(c.id)}>
                        Mark addressed
                      </Button>
                    )}
                  </div>
                )}
                {replyTo === c.id && (
                  <div className="mt-2">
                    <Field label="Your response">
                      <Textarea value={replyText} onChange={(e) => setReplyText(e.target.value)} rows={2} />
                    </Field>
                    <Button
                      size="sm"
                      className="mt-2"
                      disabled={busy || replyText.trim().length < 2}
                      onClick={() => void reply(c.id)}
                    >
                      <Send className="mr-1 h-4 w-4" /> Send response
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>

          {permissions.canComment ? (
            <div className="border-t border-border pt-4">
              <Field label="Add a comment or correction request">
                <Textarea
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  rows={3}
                  placeholder="What needs attention, and why?"
                />
              </Field>
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <Field label="Category">
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as (typeof CATEGORIES)[number])}
                    className="h-9 rounded-md border border-line bg-surface px-2 text-sm"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c.replace(/_/g, " ").toLowerCase()}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Severity">
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as "HIGH" | "MEDIUM" | "LOW")}
                    className="h-9 rounded-md border border-line bg-surface px-2 text-sm"
                  >
                    <option value="HIGH">High — blocks approval</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="LOW">Low</option>
                  </select>
                </Field>
                <Button size="sm" disabled={busy || commentText.trim().length < 2} onClick={() => void addComment()}>
                  Add comment
                </Button>
              </div>
            </div>
          ) : (
            <p className="border-t border-border pt-4 text-sm text-muted-foreground">
              Your role is read-only on this review.
            </p>
          )}
        </CardContent>
      </Card>

      {permissions.canViewHistory && (
        <Card>
          <CardHeader>
            <CardTitle>Review history</CardTitle>
          </CardHeader>
          <CardContent>
            {timeline.length === 0 ? (
              <p className="text-sm text-muted-foreground">No workflow events recorded yet.</p>
            ) : (
              <ol className="space-y-3">
                {timeline.map((entry) => (
                  <li key={entry.id} className="border-l-2 border-border pl-3">
                    <p className="text-xs text-muted">
                      #{entry.seq} · {entry.actorPracticeRole} · {fmt(entry.createdAt)}
                    </p>
                    <p className="text-sm font-medium">{entry.action}</p>
                    <p className="text-sm text-muted-foreground">{entry.summary}</p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
