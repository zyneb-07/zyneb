"use client";

import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CalendarClock,
  CheckCircle2,
  CircleSlash,
  History,
  RotateCcw,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { Badge, Card, CardContent, CardHeader, CardTitle, Skeleton } from "@/components/ui/primitives";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/form";
import { useToast } from "@/components/ui/overlays";
import { useAuth } from "@/lib/auth/context";
import { cn } from "@/lib/utils";

interface Task {
  id: string;
  assignedToId?: string | null;
  title: string;
  description?: string | null;
  category?: string | null;
  status: string;
  priority: string;
  dueDate?: string | null;
  startDate?: string | null;
  completedAt?: string | null;
  completionNote?: string | null;
  blockReason?: string | null;
  archivedAt?: string | null;
  cancelledAt?: string | null;
  assignedTo?: { id: string; name: string | null; email: string | null } | null;
  additionalAssignees?: string[] | null;
  client?: { id: string; name: string; gstin?: string } | null;
  engagement?: { id: string; name: string; code: string | null } | null;
  createdBy?: { id: string; name: string | null; email: string | null } | null;
  createdAt: string;
  updatedAt: string;
}

interface ActivityLog {
  id: string;
  action: string;
  actor: string;
  timestamp: string;
  reason?: string | null;
  previousValue?: string | null;
  newValue?: string | null;
}

const COMPLETED_STATUSES = new Set(["COMPLETED", "CANCELLED", "ARCHIVED"]);

const TRANSITIONS: Record<string, string[]> = {
  TODO: ["IN_PROGRESS", "BLOCKED", "CANCELLED"],
  IN_PROGRESS: ["BLOCKED", "COMPLETED", "CANCELLED"],
  BLOCKED: ["IN_PROGRESS", "CANCELLED"],
  COMPLETED: ["TODO"],
  CANCELLED: [],
  ARCHIVED: [],
};

function titleCase(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function statusVariant(status: string): "default" | "info" | "success" | "warning" | "critical" | "outline" {
  switch (status) {
    case "TODO":
      return "default";
    case "IN_PROGRESS":
      return "info";
    case "BLOCKED":
      return "critical";
    case "COMPLETED":
      return "success";
    case "CANCELLED":
      return "outline";
    default:
      return "outline";
  }
}

function priorityVariant(priority: string): "default" | "info" | "warning" | "critical" | "success" {
  switch (priority) {
    case "URGENT":
      return "critical";
    case "HIGH":
      return "warning";
    case "LOW":
      return "success";
    default:
      return "info";
  }
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function formatTimestamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export default function TaskDetailPage() {
  const params = useParams<{ taskId: string }>();
  const taskId = params?.taskId;
  const { data: ctx, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const router = useRouter();

  const [task, setTask] = useState<Task | null>(null);
  const [activity, setActivity] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (authLoading) return;
    if (!ctx?.organization?.id) {
      setError("No organization is attached to this account yet.");
      setLoading(false);
      return;
    }
    if (!taskId) {
      setError("This task could not be identified.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/tasks/${taskId}`, { credentials: "include" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { detail?: string; error?: string } | null;
        throw new Error(body?.detail ?? body?.error ?? "This task could not be loaded.");
      }
      const payload = (await response.json()) as { task: Task };
      setTask(payload.task);
    } catch (err) {
      setError(err instanceof Error ? err.message : "This task could not be loaded.");
      setTask(null);
    } finally {
      setLoading(false);
    }
  }, [authLoading, ctx?.organization?.id, taskId]);

  useEffect(() => {
    void load();
  }, [load]);

  // The activity trail is optional: a missing endpoint must not take the page down.
  useEffect(() => {
    if (!taskId || !ctx?.organization?.id) return;
    let cancelled = false;
    fetch(`/api/tasks/${taskId}/activity`, { credentials: "include" })
      .then(async (response) => (response.ok ? ((await response.json()) as { activities?: ActivityLog[] }) : null))
      .then((payload) => {
        if (!cancelled) setActivity(payload?.activities ?? []);
      })
      .catch(() => {
        if (!cancelled) setActivity([]);
      });
    return () => {
      cancelled = true;
    };
  }, [taskId, ctx?.organization?.id]);

  const mutate = async (action: string, payload: Record<string, unknown>, method: "POST" | "PATCH") => {
    if (!taskId) return;
    setPendingAction(action);
    try {
      const response = await fetch(`/api/tasks/${taskId}`, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { detail?: string; error?: string } | null;
        throw new Error(body?.detail ?? body?.error ?? "The task could not be updated.");
      }
      const body = (await response.json()) as { task: Task };
      setTask(body.task);
      toast({ title: "Task updated", message: `Status is now ${titleCase(body.task.status)}.`, type: "success" });
    } catch (err) {
      toast({
        title: "Update failed",
        message: err instanceof Error ? err.message : "The task could not be updated.",
        type: "error",
      });
    } finally {
      setPendingAction(null);
    }
  };

  if (authLoading || loading) {
    return (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading task</span>
        <Skeleton className="mb-3 h-4 w-40" />
        <Skeleton className="mb-6 h-9 w-2/3 max-w-xl" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  if (!task) {
    return (
      <div>
        <PageHeader eyebrow="Firm work" title="Task" description="This task is unavailable." />
        <Card>
          <EmptyState
            icon={AlertTriangle}
            title={error ?? "Task not found"}
            description="The task may have been archived or removed, or you may not have access to it."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button variant="secondary" onClick={() => void load()}>
                  Try again
                </Button>
                <ButtonLink href="/tasks/my-tasks" variant="primary">
                  Back to my tasks
                </ButtonLink>
              </div>
            }
          />
        </Card>
      </div>
    );
  }

  const isOverdue = Boolean(task.dueDate) && !COMPLETED_STATUSES.has(task.status) && new Date(task.dueDate!).getTime() < Date.now();
  const canEdit = ctx?.organizationRole === "OWNER" || ctx?.organizationRole === "ADMIN";
  const canComplete =
    (task.assignedToId && task.assignedToId === ctx?.user.id) || canEdit;
  const transitions = TRANSITIONS[task.status] ?? [];
  const canAct = task.status !== "CANCELLED" && task.status !== "ARCHIVED";

  return (
    <div>
      <Link
        href="/tasks/my-tasks"
        className="mb-4 inline-flex items-center gap-1.5 text-caption font-medium text-muted transition-colors hover:text-foreground"
      >
        <ArrowLeft aria-hidden className="size-3.5" />
        My tasks
      </Link>

      <PageHeader
        eyebrow={task.client?.name ?? "Firm work"}
        title={task.title}
        description={task.description ?? "No description was provided for this task."}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={priorityVariant(task.priority)}>{titleCase(task.priority)} priority</Badge>
            <Badge variant={statusVariant(task.status)}>{titleCase(task.status)}</Badge>
            {isOverdue && <Badge variant="critical">Overdue</Badge>}
          </div>
        }
      />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-5">
          {isOverdue && (
            <div className="flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-[0.8125rem] text-danger-foreground">
              <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
              <p>
                This task was due on {formatDate(task.dueDate)} and is still {titleCase(task.status).toLowerCase()}.
              </p>
            </div>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-x-6 gap-y-4 pt-1 sm:grid-cols-2">
              <Detail label="Category" value={task.category ? titleCase(task.category) : "Other"} />
              <Detail label="Created" value={formatDate(task.createdAt)} />
              <Detail label="Created by" value={task.createdBy?.name ?? task.createdBy?.email ?? "System"} />
              <Detail label="Last updated" value={formatDate(task.updatedAt)} />
              <Detail label="Start date" value={formatDate(task.startDate)} />
              <Detail label="Due date" value={formatDate(task.dueDate)} />
              {task.completedAt && (
                <Detail
                  label="Completed"
                  value={`${formatDate(task.completedAt)}${task.completionNote ? ` · ${task.completionNote}` : ""}`}
                />
              )}
              {task.cancelledAt && <Detail label="Cancelled" value={formatDate(task.cancelledAt)} />}
              {task.archivedAt && <Detail label="Archived" value={formatDate(task.archivedAt)} />}
              {task.blockReason && <Detail label="Blocked reason" value={task.blockReason} />}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Activity</CardTitle>
              <span className="text-caption text-muted">{activity.length} events</span>
            </CardHeader>
            <CardContent className="pt-1">
              {activity.length === 0 ? (
                <div className="flex items-center gap-2.5 py-3 text-[0.8125rem] text-muted">
                  <History aria-hidden className="size-4" />
                  No activity has been recorded for this task yet.
                </div>
              ) : (
                <ol className="relative space-y-3 border-l border-line/80 pl-4">
                  {activity.map((entry) => (
                    <li key={entry.id} className="relative">
                      <span
                        aria-hidden
                        className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-accent ring-4 ring-surface"
                      />
                      <p className="text-[0.8125rem] font-medium text-foreground">{titleCase(entry.action)}</p>
                      <p className="text-caption text-muted">
                        {entry.actor || "System"} · {formatTimestamp(entry.timestamp)}
                      </p>
                      {entry.reason && <p className="mt-0.5 text-caption text-muted">{entry.reason}</p>}
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Assignment</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pt-1">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-lg bg-surface-2 text-muted">
                  <UserRound aria-hidden className="size-[18px]" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[0.8125rem] font-medium text-foreground">
                    {task.assignedTo?.name ?? task.assignedTo?.email ?? "Unassigned"}
                  </p>
                  <p className="text-caption text-muted">Assignee</p>
                </div>
              </div>
              {task.additionalAssignees && task.additionalAssignees.length > 0 && (
                <p className="text-caption text-muted">
                  Plus {task.additionalAssignees.length} additional collaborator
                  {task.additionalAssignees.length === 1 ? "" : "s"}.
                </p>
              )}
              {(task.client || task.engagement) && (
                <div className="space-y-2 border-t border-line/70 pt-3">
                  {task.client && (
                    <div className="flex items-start gap-2.5">
                      <Building2 aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
                      <div className="min-w-0">
                        <p className="truncate text-[0.8125rem] font-medium text-foreground">{task.client.name}</p>
                        <p className="text-caption text-muted">
                          Client{task.client.gstin ? ` · ${task.client.gstin}` : ""}
                        </p>
                      </div>
                    </div>
                  )}
                  {task.engagement && (
                    <div className="flex items-start gap-2.5">
                      <CalendarClock aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
                      <div className="min-w-0">
                        <p className="truncate text-[0.8125rem] font-medium text-foreground">{task.engagement.name}</p>
                        <p className="text-caption text-muted">
                          Engagement{task.engagement.code ? ` · ${task.engagement.code}` : ""}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Actions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 pt-1">
              {canComplete && canAct && task.status !== "COMPLETED" && (
                <Button
                  className="w-full"
                  loading={pendingAction === "complete"}
                  disabled={pendingAction !== null}
                  onClick={() => void mutate("complete", { action: "complete" }, "POST")}
                  icon={<CheckCircle2 aria-hidden className="size-4" />}
                >
                  Mark complete
                </Button>
              )}

              {canEdit && canAct && transitions.length > 0 && (
                <div className="space-y-1.5">
                  <label htmlFor="task-status" className="text-[0.8125rem] font-medium text-foreground">
                    Change status
                  </label>
                  <Select
                    id="task-status"
                    value=""
                    disabled={pendingAction !== null}
                    onChange={(event) => {
                      const next = event.target.value;
                      if (!next) return;
                      void mutate("status", { status: next }, "PATCH");
                    }}
                  >
                    <option value="">Select a status…</option>
                    {transitions.map((next) => (
                      <option key={next} value={next}>
                        {titleCase(next)}
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              {canEdit && task.status === "COMPLETED" && (
                <Button
                  variant="secondary"
                  className="w-full"
                  loading={pendingAction === "reopen"}
                  disabled={pendingAction !== null}
                  onClick={() => void mutate("reopen", { action: "reopen", reason: "Reopened from task view" }, "POST")}
                  icon={<RotateCcw aria-hidden className="size-4" />}
                >
                  Reopen task
                </Button>
              )}

              {canEdit && canAct && task.status !== "COMPLETED" && (
                <Button
                  variant="ghost"
                  className="w-full"
                  loading={pendingAction === "cancel"}
                  disabled={pendingAction !== null}
                  onClick={() => void mutate("cancel", { action: "cancel" }, "POST")}
                  icon={<CircleSlash aria-hidden className="size-4" />}
                >
                  Cancel task
                </Button>
              )}

              {!canEdit && !canComplete && (
                <p className={cn("text-caption text-muted")}>
                  Only the assignee or a workspace administrator can update this task.
                </p>
              )}

              <div className="border-t border-line/70 pt-2.5">
                <Button variant="ghost" className="w-full" onClick={() => router.refresh()}>
                  Refresh
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-caption text-muted">{label}</p>
      <p className="mt-0.5 text-[0.8125rem] font-medium text-foreground">{value}</p>
    </div>
  );
}
