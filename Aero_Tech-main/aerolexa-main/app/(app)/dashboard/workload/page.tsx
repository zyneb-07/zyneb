"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { useAuth } from "@/lib/auth/context";

interface WorkloadWorkloadItem {
  userId: string;
  name: string;
  email: string;
  role: string;
  openTasks: number;
  overdueTasks: number;
  dueSoonTasks: number;
  blockedTasks: number;
  completedTasks: number;
}

interface TeamWorkloadPayload {
  asOf: string;
  totals: {
    openTasks: number;
    overdueTasks: number;
    dueSoonTasks: number;
    blockedTasks: number;
    completedTasks: number;
    totalTasks: number;
  };
  workload: WorkloadWorkloadItem[];
  aging: {
    "0-7": number;
    "8-14": number;
    "15-30": number;
    "31+": number;
  };
}

interface FilterOptions {
  status?: string;
  priority?: string;
  assignedTo?: string;
  clientId?: string;
  engagementId?: string;
  dateRange?: "today" | "week" | "month" | "quarter" | "custom";
}

export default function TeamWorkloadDashboard() {
  const { data: ctx } = useAuth();
  const [workload, setWorkload] = useState<TeamWorkloadPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<FilterOptions>({});
  const searchParams = useSearchParams();
  const router = useRouter();

  // Initialize filters from URL
  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    const initializedFilters: any = {};

    ["status", "priority", "assignedTo", "clientId", "engagementId"].forEach(
      (key) => {
        const val = params.get(key);
        if (val) initializedFilters[key] = val;
      }
    );

    const dateRange = params.get("dateRange");
    if (dateRange) initializedFilters.dateRange = dateRange;

    setFilters(initializedFilters);
  }, [searchParams]);

  // Fetch team workload
  useEffect(() => {
    let cancelled = false;

    const loadWorkload = async () => {
      if (!ctx?.organization?.id) {
        setWorkload(null);
        setError("No organization found");
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const query = new URLSearchParams();

        // Add filters
        if (filters.status) query.append("status", filters.status);
        if (filters.priority) query.append("priority", filters.priority);
        if (filters.assignedTo)
          query.append("assignedTo", filters.assignedTo);
        if (filters.clientId) query.append("clientId", filters.clientId);
        if (filters.engagementId)
          query.append("engagementId", filters.engagementId);
        if (filters.dateRange) query.append("dateRange", filters.dateRange);

        const response = await fetch(
          `/api/organization/operations?${query.toString()}`,
          {
            credentials: "include",
          }
        );

        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.detail ?? "Failed to load workload data");
        }

        const payload = (await response.json()) as TeamWorkloadPayload;
        if (!cancelled) {
          setWorkload(payload);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load workload data");
          setWorkload(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadWorkload();

    return () => {
      cancelled = true;
    };
  }, [ctx, filters]);

  if (!ctx?.organization?.id) {
    return (
      <div className="p-8">
        <h2 className="text-2xl font-bold mb-4">Team Workload Dashboard</h2>
        <p className="text-muted">No organization found.</p>
      </div>
    );
  }

  if (!workload) {
    return (
      <div className="p-8">
        <h2 className="text-2xl font-bold mb-4">Team Workload Dashboard</h2>
        <p className="text-muted">Loading workload data...</p>
      </div>
    );
  }

  const { totals, workload: workloadItems } = workload;

  // Calculate overdue indicator
  const getOverdueStatus = (dueDate: string | null, status: string) => {
    if (!dueDate) return "";
    if (["COMPLETED", "CANCELLED", "ARCHIVED"].includes(status)) return "";
    const due = new Date(dueDate);
    const today = new Date();
    if (due < today) return "overdue";
    const diffDays = Math.ceil((today.getTime() - due.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays <= 3) return "due-soon";
    return "";
  };

  // Status badge color
  const statusBadgeColor = (status: string) => {
    const colors: Record<string, string> = {
      TODO: "bg-surface-2 text-foreground",
      IN_PROGRESS: "bg-info/10 text-info-foreground",
      BLOCKED: "bg-danger/12 text-danger-foreground",
      COMPLETED: "bg-success/12 text-success-foreground",
      CANCELLED: "bg-gray-500 text-white",
      ARCHIVED: "bg-gray-500 text-white",
    };
    return colors[status] || "bg-surface-2 text-foreground";
  };

  // Priority badge color
  const priorityBadgeColor = (priority: string) => {
    const colors: Record<string, string> = {
      LOW: "bg-success/12 text-success-foreground",
      NORMAL: "bg-info/10 text-info-foreground",
      HIGH: "bg-warning/12 text-warning-foreground",
      URGENT: "bg-danger/12 text-danger-foreground",
    };
    return colors[priority] || "bg-info/10 text-info-foreground";
  };

  return (
    <div>
      <PageHeader
        eyebrow="Firm operations"
        title="Team workload"
        description="Open, overdue, blocked and completed work by person, with the age of everything still open."
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-end">
        <div className="flex items-center gap-2">
          {/* Date range filter */}
          <select
            aria-label="Date range"
            onChange={(e) => {
              setFilters((prev) => ({ ...prev, dateRange: e.target.value as FilterOptions["dateRange"] }));
              const params = new URLSearchParams();
              Object.entries(filters).forEach(([key, value]) => {
                if (value !== undefined && value !== null) {
                  params.set(key, String(value));
                } else {
                  params.delete(key);
                }
              });
              router.replace(`?${params.toString()}`);
            }}
            className="border rounded px-2 py-1 text-sm"
          >
            <option value="">All Time</option>
            <option value="today" selected={filters.dateRange === "today"}>
              Today
            </option>
            <option value="week" selected={filters.dateRange === "week"}>
              This Week
            </option>
            <option value="month" selected={filters.dateRange === "month"}>
              This Month
            </option>
            <option value="quarter" selected={filters.dateRange === "quarter"}>
              This Quarter
            </option>
          </select>

          {/* Status filter */}
          <select
            aria-label="Task status"
            onChange={(e) => {
              setFilters((prev) => ({ ...prev, status: e.target.value }));
              const params = new URLSearchParams();
              Object.entries(filters).forEach(([key, value]) => {
                if (value !== undefined && value !== null) {
                  params.set(key, String(value));
                } else {
                  params.delete(key);
                }
              });
              router.replace(`?${params.toString()}`);
            }}
            className="border rounded px-2 py-1 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="TODO" selected={filters.status === "TODO"}>
              TODO
            </option>
            <option value="IN_PROGRESS" selected={filters.status === "IN_PROGRESS"}>
              IN_PROGRESS
            </option>
            <option value="BLOCKED" selected={filters.status === "BLOCKED"}>
              BLOCKED
            </option>
            <option value="COMPLETED" selected={filters.status === "COMPLETED"}>
              COMPLETED
            </option>
            <option value="CANCELLED" selected={filters.status === "CANCELLED"}>
              CANCELLED
            </option>
            <option value="ARCHIVED" selected={filters.status === "ARCHIVED"}>
              ARCHIVED
            </option>
          </select>
        </div>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <div className="bg-surface-2 rounded-lg p-3">
          <p className="text-sm text-muted">Total Open Tasks</p>
          <p className="text-2xl font-bold text-foreground">{totals.openTasks}</p>
        </div>

        <div className="bg-surface-2 rounded-lg p-3">
          <p className="text-sm text-muted">Overdue Tasks</p>
          <p className="text-2xl font-bold text-danger-foreground">{totals.overdueTasks}</p>
        </div>

        <div className="bg-surface-2 rounded-lg p-3">
          <p className="text-sm text-muted">Due Soon</p>
          <p className="text-2xl font-bold text-warning-foreground">{totals.dueSoonTasks}</p>
        </div>

        <div className="bg-surface-2 rounded-lg p-3">
          <p className="text-sm text-muted">Blocked Tasks</p>
          <p className="text-2xl font-bold text-danger-foreground">{totals.blockedTasks}</p>
        </div>

        <div className="bg-surface-2 rounded-lg p-3">
          <p className="text-sm text-muted">Completed Tasks</p>
          <p className="text-2xl font-bold text-success-foreground">{totals.completedTasks}</p>
        </div>

        <div className="bg-surface-2 rounded-lg p-3">
          <p className="text-sm text-muted">Total Tasks</p>
          <p className="text-2xl font-bold text-info-foreground">{totals.totalTasks}</p>
        </div>
      </div>

      {/* Aging buckets */}
      {workload.aging && (
        <div className="grid grid-cols-2 gap-2 mb-4">
          <div
            className={`bg-surface-2 rounded px-2 py-1 text-xs ${
              workload.aging["0-7"] > 0 ? "text-danger-foreground" : "text-muted"
            }`}
          >
            0-7 days: {workload.aging["0-7"]}
          </div>
          <div
            className={`bg-surface-2 rounded px-2 py-1 text-xs ${
              workload.aging["8-14"] > 0 ? "text-danger-foreground" : "text-muted"
            }`}
          >
            8-14 days: {workload.aging["8-14"]}
          </div>
          <div
            className={`bg-surface-2 rounded px-2 py-1 text-xs ${
              workload.aging["15-30"] > 0 ? "text-danger-foreground" : "text-muted"
            }`}
          >
            15-30 days: {workload.aging["15-30"]}
          </div>
          <div
            className={`bg-surface-2 rounded px-2 py-1 text-xs ${
              workload.aging["31+"] > 0 ? "text-danger-foreground" : "text-muted"
            }`}
          >
            31+ days: {workload.aging["31+"]}
          </div>
        </div>
      )}

      {/* Workload by employee */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full table-auto text-sm">
          <thead>
            <tr className="bg-surface-2 text-left text-xs text-muted uppercase">
              <th className="py-3">Employee</th>
              <th className="py-3">Open Tasks</th>
              <th className="py-3">Overdue</th>
              <th className="py-3">Due Soon</th>
              <th className="py-3">Blocked</th>
              <th className="py-3">Completed</th>
            </tr>
          </thead>
          <tbody>
            {workloadItems.map((item) => (
              <tr key={item.userId} className="border-b hover:bg-surface-2">
                <td className="py-3 font-medium">
                  {item.name}
                  <span className="ml-2 text-xs text-muted">
                    ({item.role})
                  </span>
                </td>
                <td className="py-3">
                  <span className="px-2 py-0.5 text-xs rounded">
                    {item.openTasks}
                  </span>
                </td>
                <td className="py-3">
                  <span
                    className={`px-2 py-0.5 text-xs rounded ${getOverdueStatus(
                      "", // We don't have due date here, but would need it
                      ""
                    )} bg-danger/12 text-danger-foreground`}
                  >
                    {item.overdueTasks}
                  </span>
                </td>
                <td className="py-3">
                  <span className="px-2 py-0.5 text-xs rounded bg-warning/12 text-warning-foreground">
                    {item.dueSoonTasks}
                  </span>
                </td>
                <td className="py-3">
                  <span className="px-2 py-0.5 text-xs rounded bg-danger/12 text-danger-foreground">
                    {item.blockedTasks}
                  </span>
                </td>
                <td className="py-3">
                  <span className="px-2 py-0.5 text-xs rounded bg-success/12 text-success-foreground">
                    {item.completedTasks}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Empty state */}
      {workloadItems.length === 0 && (
        <p className="mt-4 text-muted text-center">
          No workload data available. Apply filters to see employee task distribution.
        </p>
      )}
    </div>
  );
}