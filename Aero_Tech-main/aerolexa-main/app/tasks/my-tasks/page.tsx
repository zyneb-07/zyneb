"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useToast } from "@/components/ui/overlays";
import { useAuth } from "@/lib/auth/context";

interface Task {
  id: string;
  title: string;
  description?: string;
  category?: string;
  status: string;
  priority: string;
  dueDate?: string | null;
  startDate?: string | null;
  completedAt?: string | null;
  completedBy?: {
    id: string;
    name: string | null;
    email: string | null;
  } | null;
  completionNote?: string | null;
  assignedTo?: {
    id: string;
    name: string | null;
    email: string | null;
  } | null;
  additionalAssignees?: string[] | null;
  client?: { id: string; name: string; gstin?: string } | null;
  engagement?: { id: string; name: string; code: string | null } | null;
  organization?: { id: string; name: string } | null;
  createdBy?: {
    id: string;
    name: string | null;
    email: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
  blockReason?: string | null;
  archivedAt?: string | null;
  archivedBy?: {
    id: string;
    name: string | null;
    email: string | null;
  } | null;
  cancelledAt?: string | null;
  cancelledBy?: {
    id: string;
    name: string | null;
    email: string | null;
  } | null;
}

interface ActivityLog {
  id: string;
  action: string;
  organization: string;
  task: string;
  engagement?: string;
  client?: string;
  actor: string;
  timestamp: string;
  previousValue?: string | null;
  newValue?: string | null;
  reason?: string | null;
}

interface PaginationInfo {
  totalItems: number;
  totalPages: number;
  currentPage: number;
}

export default function MyTasksPage() {
  const { taskId } = useParams();
  const { data: ctx } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [activity, setActivity] = useState<ActivityLog[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pagination, setPagination] = useState<PaginationInfo>({ totalItems: 0, totalPages: 0, currentPage: 1 });
  const [filters, setFilters] = useState({
    status: "",
    priority: "",
    clientId: "",
    engagementId: "",
    search: "",
  });
  const router = useRouter();
  const { toast } = useToast();

  useEffect(() => {
    let cancelled = false;

    const loadTasks = async () => {
      if (!ctx?.organization?.id) {
        setError("No organization found");
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const query = new URLSearchParams();

        if (filters.status) query.append("status", filters.status);
        if (filters.priority) query.append("priority", filters.priority);
        if (filters.clientId) query.append("clientId", filters.clientId);
        if (filters.engagementId) query.append("engagementId", filters.engagementId);
        if (filters.search) query.append("search", filters.search);
        query.append("page", String(pagination.currentPage));

        const response = await fetch(`/api/tasks?${query.toString()}`, {
          credentials: "include",
        });

        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.detail ?? "Failed to load tasks");
        }

        const payload = (await response.json()) as {
          tasks: Task[];
          total: number;
        };
        if (!cancelled) {
          setTasks(payload.tasks);
          setPagination({
            totalItems: payload.total,
            totalPages: Math.ceil(payload.tasks.length / 10),
            currentPage: pagination.currentPage,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load tasks");
          setTasks([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    const loadActivity = async () => {
      if (!ctx?.organization?.id) return;

      setLoading(true);

      try {
        const response = await fetch(
          `/api/tasks/${taskId}/activity`,
          {
            credentials: "include",
          }
        );

        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.detail ?? "Failed to load activity");
        }

        const payload = (await response.json()) as { activities: ActivityLog[] };
        if (!cancelled) {
          setActivity(payload.activities);
        }
      } catch (err) {
        // The activity trail has no endpoint yet; a missing one must not take
        // the whole page down, so it renders the empty state instead.
        if (!cancelled) {
          setActivity([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    if (taskId) {
      loadTaskDetailAndActivity();
    } else {
      loadMyTasks();
    }

    return () => {
      cancelled = true;
    };
  }, [taskId, ctx, pagination.currentPage]);

  const loadMyTasks = async () => {
    // Runs outside the effect's cancellation scope, so it owns its flag.
    const cancelled = false;
    if (!ctx?.organization?.id) return;

    setLoading(true);
    setError(null);

    try {
      const query = new URLSearchParams();

      if (filters.status) query.append("status", filters.status);
      if (filters.priority) query.append("priority", filters.priority);
      if (filters.clientId) query.append("clientId", filters.clientId);
      if (filters.engagementId) query.append("engagementId", filters.engagementId);
      query.append("page", String(pagination.currentPage));

      const response = await fetch(`/api/tasks?${query.toString()}`, {
        credentials: "include",
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail ?? "Failed to load my tasks");
      }

      const payload = (await response.json()) as {
        tasks: Task[];
        total: number;
      };
      if (!cancelled) {
        setTasks(payload.tasks);
        setPagination({
          totalItems: payload.total,
          totalPages: Math.ceil(payload.tasks.length / 10),
          currentPage: pagination.currentPage,
        });
      }
    } catch (err) {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : "Failed to load my tasks");
        setTasks([]);
      }
    } finally {
      if (!cancelled) {
        setLoading(false);
      }
    }
  };

  const loadTaskDetailAndActivity = async () => {
    // Runs outside the effect's cancellation scope, so it owns its flag.
    const cancelled = false;
    if (!ctx?.organization?.id) return;

    setLoading(true);
    setError(null);

    try {
      const taskResponse = await fetch(`/api/tasks/${taskId}`, {
        credentials: "include",
      });

      if (!taskResponse.ok) {
        const errData = await taskResponse.json();
        throw new Error(errData.detail ?? "Failed to load task");
      }

      const taskPayload = (await taskResponse.json()) as { task: Task };
      if (!cancelled) {
        setTasks([taskPayload.task]);
        setPagination({
          totalItems: 1,
          totalPages: 1,
          currentPage: 1,
        });
      }

      const activityResponse = await fetch(
        `/api/tasks/${taskId}/activity`,
        {
          credentials: "include",
        }
      );

      if (!activityResponse.ok) {
        const errData = await activityResponse.json();
        throw new Error(errData.detail ?? "Failed to load activity");
      }

      const activityPayload = (await activityResponse.json()) as {
        activities: ActivityLog[];
      };
      if (!cancelled) {
        setActivity(activityPayload.activities);
      }
    } catch (err) {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : "Failed to load task");
        setTasks([]);
        setActivity([]);
      }
    } finally {
      if (!cancelled) {
        setLoading(false);
      }
    }
  };

  const completedStatuses = ["COMPLETED", "CANCELLED", "ARCHIVED"];

  const getAllowedTransitions = (current: string): string[] => {
    const allowed: Record<string, string[]> = {
      TODO: ["IN_PROGRESS", "BLOCKED", "CANCELLED"],
      IN_PROGRESS: ["BLOCKED", "COMPLETED", "CANCELLED"],
      BLOCKED: ["IN_PROGRESS", "CANCELLED"],
      COMPLETED: ["TODO"],
      CANCELLED: [],
      ARCHIVED: [],
    };
    return allowed[current] || [];
  };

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

  const priorityBadgeColor = (priority: string) => {
    const colors: Record<string, string> = {
      LOW: "bg-green-100 text-green-800",
      NORMAL: "bg-blue-100 text-blue-800",
      HIGH: "bg-orange-100 text-orange-800",
      URGENT: "bg-red-100 text-red-800",
    };
    return colors[priority] || "bg-blue-100 text-blue-800";
  };

  const filteredTasks = tasks.filter(
    (task) =>
      (!filters.status || task.status === filters.status) &&
      (!filters.priority || task.priority === filters.priority) &&
      (!filters.clientId || (task.client?.id || "") === filters.clientId) &&
      (!filters.engagementId ||
        (task.engagement?.id || "") === filters.engagementId) &&
      (!filters.search ||
        task.title.toLowerCase().includes(filters.search.toLowerCase()) ||
        (task.description?.toLowerCase().includes(filters.search.toLowerCase()) ||
          (task.client?.name?.toLowerCase().includes(filters.search.toLowerCase()) &&
            task.engagement?.name?.toLowerCase().includes(filters.search.toLowerCase()))))
  );

  const totalItems = filteredTasks.length;
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const startIndex = (pagination.currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const pagedTasks = filteredTasks.slice(startIndex, endIndex);

  return (
    <div className="p-4 bg-white rounded-lg shadow-sm">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mb-6">
        <h2 className="text-xl font-bold text-gray-900">
          {taskId ? "Task Detail" : "My Tasks"}
        </h2>

        <div className="flex items-center gap-2">
          <select
            onChange={(e) => {
              setFilters((prev) => ({ ...prev, status: e.target.value }));
              setPagination({ totalItems, totalPages, currentPage: 1 });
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

          <select
            onChange={(e) => {
              setFilters((prev) => ({ ...prev, priority: e.target.value }));
              setPagination({ totalItems, totalPages, currentPage: 1 });
            }}
            className="border rounded px-2 py-1 text-sm"
          >
            <option value="">All Priorities</option>
            <option value="LOW" selected={filters.priority === "LOW"}>
              LOW
            </option>
            <option value="NORMAL" selected={filters.priority === "NORMAL"}>
              NORMAL
            </option>
            <option value="HIGH" selected={filters.priority === "HIGH"}>
              HIGH
            </option>
            <option value="URGENT" selected={filters.priority === "URGENT"}>
              URGENT
            </option>
          </select>

          <select
            onChange={(e) => {
              setFilters((prev) => ({ ...prev, clientId: e.target.value }));
              setPagination({ totalItems, totalPages, currentPage: 1 });
            }}
            className="border rounded px-2 py-1 text-sm"
          >
            <option value="">All Clients</option>
          </select>

          <select
            onChange={(e) => {
              setFilters((prev) => ({ ...prev, engagementId: e.target.value }));
              setPagination({ totalItems, totalPages, currentPage: 1 });
            }}
            className="border rounded px-2 py-1 text-sm"
          >
            <option value="">All Engagements</option>
          </select>

          <input
            type="text"
            placeholder="Search tasks..."
            value={filters.search || ""}
            onChange={(e) => {
              setFilters((prev) => ({ ...prev, search: e.target.value }));
              setPagination({ totalItems, totalPages, currentPage: 1 });
            }}
            className="border rounded px-3 py-2 text-sm flex-1"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {pagedTasks.length === 0 && (
          <div className="col-span-full text-center py-8 text-gray-500">
            <p>No tasks found matching your filters.</p>
          </div>
        )}

        {pagedTasks.map((task) => (
          <div
            key={task.id}
            className="group bg-gray-50 rounded-lg p-3 hover:bg-white transition-colors shadow-sm"
          >
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <h3 className="font-medium text-gray-900 line-clamp-2">
                  {task.title}
                </h3>
                {task.description && (
                  <p className="text-sm text-gray-500 line-clamp-2 mt-1">
                    {task.description}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded ${statusBadgeColor(
                    task.status
                  )}`}
                >
                  {task.status}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded ${priorityBadgeColor(
                    task.priority
                  )}`}
                >
                  {task.priority}
                </span>
              </div>
            </div>

            {task.client && (
              <div className="mt-2 p-2 rounded bg-blue-50 border border-blue-200 text-xs">
                <div className="flex items-center gap-1">
                  <svg
                    className="w-3 h-3 text-blue-500 inline-block"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                  >
                    <path d="M12 2c5.523 0 10 4.477 10 10s-4.477 10-10 10S2 17.523 2 12 6.477 2 12 2zm1 14.2-2.828 2.828-6.586-6.586 6.586-6.586L4.672 5.372 2 8.676l6.667 6.666-1.414 1.416z" />
                  </svg>
                  <span className="font-medium">Client: {task.client.name}</span>
                  {task.client.gstin && (
                    <span className="ml-2 text-gray-500">GSTIN: {task.client.gstin}</span>
                  )}
                </div>
                {task.engagement && (
                  <div className="mt-1 flex items-center gap-2">
                    <svg
                      className="w-3 h-3 text-green-500 inline-block"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm.991 8.518l1.886-1.886 1.414 1.414L13.16 11H7v2h6.16l-1.105 1.46L14.15 15.55l1.414-1.414L15 12.69l-1.886-1.886 1.414-1.414L12 9.24l-1.886 1.886-1.414-1.414L9.5 10.75 7 8.36l1.886 1.886z" />
                    </svg>
                    <span className="ml-2 font-medium">
                      Engagement: {task.engagement.name}
                    </span>
                    {task.engagement.code && (
                      <span className="ml-2 text-gray-500">· {task.engagement.code}</span>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-gray-500">
              {task.startDate && (
                <div>
                  <span>Start:</span> {new Date(task.startDate).toLocaleDateString()}
                </div>
              )}
              {task.dueDate && (
                <div>
                  <span>Due:</span> {new Date(task.dueDate).toLocaleDateString()}
                </div>
              )}
              {task.assignedTo && (
                <div>
                  <span>Assignee:</span>{" "}
                  <span className="font-medium">
                    {task.assignedTo.name || task.assignedTo.email}
                  </span>
                </div>
              )}
              {task.completedAt && (
                <div>
                  <span>Completed:</span>{" "}
                  <span className="text-green-600">
                    {task.completedBy?.name || "System"} on{
                      new Date(task.completedAt).toLocaleDateString()
                    }
                  </span>
                </div>
              )}
              {task.category && (
                <div>
                  <span>Category:</span>{" "}
                  <span className="px-2 py-0.5 text-xs rounded">
                    {task.category}
                  </span>
                </div>
              )}
            </div>

            {ctx?.organizationRole === "OWNER" || ctx?.organizationRole === "ADMIN"} && (
              <div className="mt-2 flex gap-1">
                <button
                  onClick={() => {
                    toast({
                      title: "Task actions",
                      message: `Open task ${task.id} for editing`,
                      type: "info",
                    });
                  }}
                  className="border rounded px-2 py-1 text-xs text-blue-600 hover:text-blue-800"
                >
                  Manage
                </button>
              </div>
            )
          </div>
        ))}
      </div>

      {totalPages > 1 && (
        <div className="mt-6 flex justify-between items-center">
          <span className="text-sm text-gray-500">
            Showing {Math.min(
              (pagination.currentPage - 1) * pageSize + pagedTasks.length,
              totalItems
            )} of {totalItems} tasks
          </span>
          <div className="flex gap-2">
            <button
              onClick={() =>
                setPagination((p) => ({ ...p, currentPage: Math.max(1, p.currentPage - 1)}))
              }
              className="border rounded px-2 py-1 text-sm disabled:opacity-50"
              disabled={pagination.currentPage === 1}
            >
              Prev
            </button>
            <span className="text-sm">
              Page {pagination.currentPage} of {totalPages}
            </span>
            <button
              onClick={() =>
                setPagination((p) => ({ ...p, currentPage: Math.min(totalPages, p.currentPage + 1)}))
              }
              className="border rounded px-2 py-1 text-sm disabled:opacity-50"
              disabled={pagination.currentPage === totalPages}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
