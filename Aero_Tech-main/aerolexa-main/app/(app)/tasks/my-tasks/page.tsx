"use client";

import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  CircleDashed,
  FilterX,
  ListChecks,
  RefreshCw,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { Badge, Card, CardContent, Skeleton } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/form";
import { useAuth } from "@/lib/auth/context";
import { cn } from "@/lib/utils";

interface Task {
  id: string;
  title: string;
  description?: string | null;
  category?: string | null;
  status: string;
  priority: string;
  dueDate?: string | null;
  startDate?: string | null;
  assignedTo?: { id: string; name: string | null; email: string | null } | null;
  client?: { id: string; name: string; gstin?: string } | null;
  engagement?: { id: string; name: string; code: string | null } | null;
  createdAt: string;
}

interface TaskListResponse {
  tasks: Task[];
  total: number;
  page: number;
  totalPages: number;
}

const PAGE_SIZE = 12;
const COMPLETED_STATUSES = new Set(["COMPLETED", "CANCELLED", "ARCHIVED"]);

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "TODO", label: "To do" },
  { value: "IN_PROGRESS", label: "In progress" },
  { value: "BLOCKED", label: "Blocked" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "ARCHIVED", label: "Archived" },
];

const PRIORITY_OPTIONS = [
  { value: "", label: "All priorities" },
  { value: "LOW", label: "Low" },
  { value: "NORMAL", label: "Normal" },
  { value: "HIGH", label: "High" },
  { value: "URGENT", label: "Urgent" },
];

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
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function isOverdue(task: Task) {
  if (!task.dueDate || COMPLETED_STATUSES.has(task.status)) return false;
  return new Date(task.dueDate).getTime() < Date.now();
}

export default function MyTasksPage() {
  const { data: ctx, loading: authLoading } = useAuth();

  const [tasks, setTasks] = useState<Task[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [overdueTotal, setOverdueTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [onlyMine, setOnlyMine] = useState(false);

  // Debounce free-text so typing does not fire a request per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (priority) params.set("priority", priority);
    if (search) params.set("search", search);
    if (onlyMine && ctx?.user.id) params.set("assignedTo", ctx.user.id);
    params.set("page", String(page));
    params.set("limit", String(PAGE_SIZE));
    return params.toString();
  }, [status, priority, search, onlyMine, page, ctx?.user.id]);

  const load = useCallback(async () => {
    if (authLoading) return;
    if (!ctx?.organization?.id) {
      setError("No organization is attached to this account yet.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/tasks?${query}`, { credentials: "include" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { detail?: string; error?: string } | null;
        throw new Error(body?.detail ?? body?.error ?? "Tasks could not be loaded.");
      }
      const payload = (await response.json()) as TaskListResponse;
      setTasks(payload.tasks);
      setTotal(payload.total);
      setTotalPages(Math.max(1, payload.totalPages || 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tasks could not be loaded.");
      setTasks([]);
    } finally {
      setLoading(false);
    }
  }, [authLoading, ctx?.organization?.id, query]);

  useEffect(() => {
    void load();
  }, [load]);

  // Overdue count is a separate, cheap aggregate (limit=1) so the header figure
  // is a real workspace number rather than a count of loaded rows.
  useEffect(() => {
    if (authLoading || !ctx?.organization?.id) return;
    let cancelled = false;
    const params = new URLSearchParams({ overdue: "true", limit: "1" });
    if (onlyMine && ctx.user.id) params.set("assignedTo", ctx.user.id);
    fetch(`/api/tasks?${params.toString()}`, { credentials: "include" })
      .then(async (response) => (response.ok ? ((await response.json()) as TaskListResponse) : null))
      .then((payload) => {
        if (!cancelled) setOverdueTotal(payload ? payload.total : null);
      })
      .catch(() => {
        if (!cancelled) setOverdueTotal(null);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, ctx?.organization?.id, ctx?.user.id, onlyMine, tasks]);

  const filtersActive = Boolean(status || priority || search || onlyMine);

  const clearFilters = () => {
    setStatus("");
    setPriority("");
    setSearchInput("");
    setSearch("");
    setOnlyMine(false);
    setPage(1);
  };

  return (
    <div>
      <PageHeader
        eyebrow="Firm work"
        title="My tasks"
        description="Every assigned action across clients and engagements, with the deadline and owner in one place."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void load()}
            loading={loading}
            icon={<RefreshCw aria-hidden className="size-3.5" />}
          >
            Refresh
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 px-4 py-3">
          <span className="flex size-9 items-center justify-center rounded-lg bg-accent/10 text-accent-strong">
            <ListChecks aria-hidden className="size-[18px]" />
          </span>
          <span>
            <span className="block text-caption text-muted">Matching tasks</span>
            <span className="stat-value text-[1.375rem]">{loading ? "—" : total.toLocaleString()}</span>
          </span>
        </Card>
        <Card className="flex items-center gap-3 px-4 py-3">
          <span className="flex size-9 items-center justify-center rounded-lg bg-danger/10 text-danger-foreground">
            <AlertTriangle aria-hidden className="size-[18px]" />
          </span>
          <span>
            <span className="block text-caption text-muted">Overdue</span>
            <span className="stat-value text-[1.375rem]">{overdueTotal === null ? "—" : overdueTotal.toLocaleString()}</span>
          </span>
        </Card>
        <Card className="flex items-center gap-3 px-4 py-3">
          <span className="flex size-9 items-center justify-center rounded-lg bg-surface-2 text-muted">
            <CircleDashed aria-hidden className="size-[18px]" />
          </span>
          <span>
            <span className="block text-caption text-muted">Showing</span>
            <span className="stat-value text-[1.375rem]">
              {loading ? "—" : `${tasks.length}/${total.toLocaleString()}`}
            </span>
          </span>
        </Card>
      </div>

      <Card className="mb-5">
        <CardContent className="grid grid-cols-1 gap-3 py-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_11rem_11rem_auto] lg:items-end">
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <label htmlFor="task-search" className="sr-only">
              Search tasks
            </label>
            <Input
              id="task-search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search by title or description"
              className="pl-3"
            />
          </div>
          <Select
            label="Status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            className="h-10"
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <Select
            label="Priority"
            value={priority}
            onChange={(event) => {
              setPriority(event.target.value);
              setPage(1);
            }}
            className="h-10"
          >
            {PRIORITY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <div className="flex items-center gap-2">
            <label className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-3 text-[0.8125rem] text-foreground">
              <input
                type="checkbox"
                checked={onlyMine}
                onChange={(event) => {
                  setOnlyMine(event.target.checked);
                  setPage(1);
                }}
                className="size-4 rounded accent-accent"
              />
              Only mine
            </label>
            {filtersActive && (
              <Button variant="ghost" size="sm" onClick={clearFilters} icon={<FilterX aria-hidden className="size-3.5" />}>
                Clear
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {error ? (
        <Card>
          <EmptyState
            icon={AlertTriangle}
            title="Tasks could not be loaded"
            description={error}
            action={
              <Button variant="secondary" onClick={() => void load()} icon={<RefreshCw aria-hidden className="size-3.5" />}>
                Try again
              </Button>
            }
          />
        </Card>
      ) : loading ? (
        <div className="space-y-2.5" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading tasks</span>
          {Array.from({ length: 5 }).map((_, index) => (
            <Card key={index} className="flex items-center gap-4 px-4 py-4">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="ml-auto h-5 w-20" />
              <Skeleton className="h-5 w-16" />
            </Card>
          ))}
        </div>
      ) : tasks.length === 0 ? (
        <Card>
          <EmptyState
            icon={filtersActive ? FilterX : CheckCircle2}
            title={filtersActive ? "No tasks match these filters" : "No tasks assigned yet"}
            description={
              filtersActive
                ? "Try a different status, priority or search term — or clear the filters to see the full queue."
                : "When work is assigned to you it appears here with its client, engagement and deadline."
            }
            action={
              filtersActive ? (
                <Button variant="secondary" onClick={clearFilters} icon={<FilterX aria-hidden className="size-3.5" />}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-line/70">
            {tasks.map((task) => {
              const overdue = isOverdue(task);
              const due = formatDate(task.dueDate);
              return (
                <li key={task.id}>
                  <Link
                    href={`/tasks/${task.id}`}
                    className="group flex flex-col gap-2 px-4 py-3.5 transition-colors hover:bg-surface-2/60 focus-visible:bg-surface-2/60 focus-visible:outline-none sm:flex-row sm:items-center sm:gap-4"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[0.875rem] font-medium text-foreground">{task.title}</span>
                        {overdue && (
                          <Badge variant="critical" className="shrink-0">
                            Overdue
                          </Badge>
                        )}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-caption text-muted">
                        {task.client && <span className="truncate">{task.client.name}</span>}
                        {task.engagement && <span className="truncate">· {task.engagement.name}</span>}
                        {task.category && <span>· {titleCase(task.category)}</span>}
                        {task.assignedTo && <span>· {task.assignedTo.name ?? task.assignedTo.email}</span>}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-wrap items-center gap-2">
                      {due && (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 text-caption",
                            overdue ? "font-medium text-danger-foreground" : "text-muted",
                          )}
                        >
                          <CalendarClock aria-hidden className="size-3.5" />
                          {due}
                        </span>
                      )}
                      <Badge variant={priorityVariant(task.priority)}>{titleCase(task.priority)}</Badge>
                      <Badge variant={statusVariant(task.status)}>{titleCase(task.status)}</Badge>
                      <ArrowUpRight
                        aria-hidden
                        className="size-4 text-muted/60 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground"
                      />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {!loading && !error && totalPages > 1 && (
        <nav aria-label="Task pagination" className="mt-4 flex items-center justify-between text-caption text-muted">
          <span aria-live="polite">
            Page {page} of {totalPages}
          </span>
          <span className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
            >
              Next
            </Button>
          </span>
        </nav>
      )}
    </div>
  );
}
