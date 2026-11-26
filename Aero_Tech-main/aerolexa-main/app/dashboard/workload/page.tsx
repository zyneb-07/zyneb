"use client";

import { useEffect, useState } from "react";
import { useSearchParams, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth/context";
import { api } from "@/lib/api";
import { useToast } from "@/components/ui/use-toast";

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
  const location = useLocation();
  const navigate = useNavigate();
  const { toast } = useToast();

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
        <p className="text-gray-600">No organization found.</p>
      </div>
    );
  }

  if (!workload) {
    return (
      <div className="p-8">
        <h2 className="text-2xl font-bold mb-4">Team Workload Dashboard</h2>
        <p className="text-gray-500">Loading workload data...</p>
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
      TODO: "bg-gray-100 text-gray-800",
      IN_PROGRESS: "bg-blue-100 text-blue-800",
      BLOCKED: "bg-red-100 text-red-800",
      COMPLETED: "bg-green-100 text-green-800",
      CANCELLED: "bg-gray-500 text-white",
      ARCHIVED: "bg-gray-500 text-white",
    };
    return colors[status] || "bg-gray-100 text-gray-800";
  };

  // Priority badge color
  const priorityBadgeColor = (priority: string) => {
    const colors: Record<string, string> = {
      LOW: "bg-green-100 text-green-800",
      NORMAL: "bg-blue-100 text-blue-800",
      HIGH: "bg-orange-100 text-orange-800",
      URGENT: "bg-red-100 text-red-800",
    };
    return colors[priority] || "bg-blue-100 text-blue-800";
  };

  return (
    <div className="p-4 bg-white rounded-lg shadow-sm">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mb-6">
        <h2 className="text-xl font-bold text-gray-900">
          Team Workload Dashboard
        </h2>

        <div className="flex items-center gap-2">
          {/* Date range filter */}
          <select
            onChange={(e) => {
              setFilters((prev) => ({ ...prev, dateRange: e.target.value }));
              const params = new URLSearchParams();
              Object.entries(filters).forEach(([key, value]) => {
                if (value !== undefined && value !== null) {
                  params.set(key, String(value));
                } else {
                  params.delete(key);
                }
              });
              navigate(`?${params.toString()}`, { replace: true });
            }}
            className="border rounded px-2 py-1 text-sm"
          >
            <option value="">All Time</option>
            <option value="today" {...filters.dateRange === "today" && "selected"}>
              Today
            </option>
            <option value="week" {...filters.dateRange === "week" && "selected"}>
              This Week
            </option>
            <option value="month" {...filters.dateRange === "month" && "selected"}>
              This Month
            </option>
            <option value="quarter" {...filters.dateRange === "quarter" && "selected"}>
              This Quarter
            </option>
          </select>

          {/* Status filter */}
          <select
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
              navigate(`?${params.toString()}`, { replace: true });
            }}
            className="border rounded px-2 py-1 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="TODO" {...filters.status === "TODO" && "selected"}>
              TODO
            </option>
            <option value="IN_PROGRESS" {...filters.status === "IN_PROGRESS" && "selected"}>
              IN_PROGRESS
            </option>
            <option value="BLOCKED" {...filters.status === "BLOCKED" && "selected"}>
              BLOCKED
            </option>
            <option value="COMPLETED" {...filters.status === "COMPLETED" && "selected"}>
              COMPLETED
            </option>
            <option value="CANCELLED" {...filters.status === "CANCELLED" && "selected"}>
              CANCELLED
            </option>
            <option value="ARCHIVED" {...filters.status === "ARCHIVED" && "selected"}>
              ARCHIVED
            </option>
          </select>
        </div>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <div className="bg-gray-50 rounded-lg p-3">
          <p className="text-sm text-gray-500">Total Open Tasks</p>
          <p className="text-2xl font-bold text-gray-900">{totals.openTasks}</p>
        </div>

        <div className="bg-gray-50 rounded-lg p-3">
          <p className="text-sm text-gray-500">Overdue Tasks</p>
          <p className="text-2xl font-bold text-red-600">{totals.overdueTasks}</p>
        </div>

        <div className="bg-gray-50 rounded-lg p-3">
          <p className="text-sm text-gray-500">Due Soon</p>
          <p className="text-2xl font-bold text-orange-600">{totals.dueSoonTasks}</p>
        </div>

        <div className="bg-gray-50 rounded-lg p-3">
          <p className="text-sm text-gray-500">Blocked Tasks</p>
          <p className="text-2xl font-bold text-red-600">{totals.blockedTasks}</p>
        </div>

        <div className="bg-gray-50 rounded-lg p-3">
          <p className="text-sm text-gray-500">Completed Tasks</p>
          <p className="text-2xl font-bold text-green-600">{totals.completedTasks}</p>
        </div>

        <div className="bg-gray-50 rounded-lg p-3">
          <p className="text-sm text-gray-500">Total Tasks</p>
          <p className="text-2xl font-bold text-blue-600">{totals.totalTasks}</p>
        </div>
      </div>

      {/* Aging buckets */}
      {workload.aging && (
        <div className="grid grid-cols-2 gap-2 mb-4">
          <div
            className={`bg-gray-100 rounded px-2 py-1 text-xs ${
              workload.aging["0-7"] > 0 ? "text-red-600" : "text-gray-500"
            }`}
          >
            0-7 days: {workload.aging["0-7"]}
          </div>
          <div
            className={`bg-gray-100 rounded px-2 py-1 text-xs ${
              workload.aging["8-14"] > 0 ? "text-red-600" : "text-gray-500"
            }`}
          >
            8-14 days: {workload.aging["8-14"]}
          </div>
          <div
            className={`bg-gray-100 rounded px-2 py-1 text-xs ${
              workload.aging["15-30"] > 0 ? "text-red-600" : "text-gray-500"
            }`}
          >
            15-30 days: {workload.aging["15-30"]}
          </div>
          <div
            className={`bg-gray-100 rounded px-2 py-1 text-xs ${
              workload.aging["31+"] > 0 ? "text-red-600" : "text-gray-500"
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
            <tr className="bg-gray-50 text-left text-xs text-gray-500 uppercase">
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
              <tr key={item.userId} className="border-b hover:bg-gray-50">
                <td className="py-3 font-medium">
                  {item.name}
                  <span className="ml-2 text-xs text-gray-400">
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
                    )} bg-red-100 text-red-800`}
                  >
                    {item.overdueTasks}
                  </span>
                </td>
                <td className="py-3">
                  <span className="px-2 py-0.5 text-xs rounded bg-orange-100 text-orange-800">
                    {item.dueSoonTasks}
                  </span>
                </td>
                <td className="py-3">
                  <span className="px-2 py-0.5 text-xs rounded bg-red-100 text-red-800">
                    {item.blockedTasks}
                  </span>
                </td>
                <td className="py-3">
                  <span className="px-2 py-0.5 text-xs rounded bg-green-100 text-green-800">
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
        <p className="mt-4 text-gray-500 text-center">
          No workload data available. Apply filters to see employee task distribution.
        </p>
      )}
    </div>
  );
}