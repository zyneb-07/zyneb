"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useToast } from "@/components/ui/overlays";
import { useAuth } from "@/lib/auth/context";

interface Task {
  id: string;
  assignedToId?: string | null;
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

export default function TaskDetailPage() {
  const { taskId } = useParams();
  const { data: ctx } = useAuth();
  const [task, setTask] = useState<Task | null>(null);
  const [loading, setLoading] = useState(true);
  const [activity, setActivity] = useState<ActivityLog[]>([]);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const { toast } = useToast();

  useEffect(() => {
    let cancelled = false;

    const loadTask = async () => {
      if (!ctx?.organization?.id) {
        setError("No organization found");
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const response = await fetch(`/api/tasks/${taskId}`, {
          credentials: "include",
        });

        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.detail ?? "Failed to load task");
        }

        const payload = (await response.json()) as { task: Task };
        if (!cancelled) {
          setTask(payload.task);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load task");
          setTask(null);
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
        // the whole task page down, so it renders the empty state instead.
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
      loadTask();
      loadActivity();
    }

    return () => {
      cancelled = true;
    };
  }, [taskId, ctx]);

  if (!ctx?.organization?.id) {
    return (
      <div className="p-8">
        <h2 className="text-2xl font-bold mb-4">Task Detail</h2>
        <p className="text-gray-600">No organization found.</p>
      </div>
    );
  }

  if (!taskId || !task) {
    return (
      <div className="p-8">
        <h2 className="text-2xl font-bold mb-4">Task Detail</h2>
        <p className="text-gray-600">Task not found.</p>
        <button
          onClick={() => router.push("/tasks/my-tasks")}
          className="mt-4 bg-blue-600 text-white px-4 py-2 rounded"
        >
          Go to My Tasks
        </button>
      </div>
    );
  }

  const completedStatuses = ["COMPLETED", "CANCELLED", "ARCHIVED"];
  const isOverdue =
    task.dueDate &&
    !completedStatuses.includes(task.status) &&
    new Date(task.dueDate) < new Date();

  // Check if user can edit this task
  const canEdit =
    ctx.organizationRole === "OWNER" || ctx.organizationRole === "ADMIN";
  const canReassign =
    ctx.organizationRole === "OWNER" || ctx.organizationRole === "ADMIN";
  const canComplete = task.assignedToId === ctx.user.id || canEdit;
  const canArchive = canEdit;

  // Status transition options
  const getAllowedTransitions = (): string[] => {
    const current = task.status;
    const allowed: Record<string, string[]> = {
      TODO: ["IN_PROGRESS", "BLOCKED", "CANCELLED"],
      IN_PROGRESS: ["BLOCKED", "COMPLETED", "CANCELLED"],
      BLOCKED: ["IN_PROGRESS", "CANCELLED"],
      COMPLETED: ["TODO"], // Through reopen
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

  return (
    <div className="p-4 bg-white rounded-lg shadow-sm">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mb-4">
        <h2 className="text-xl font-bold text-gray-900">
          {task.title}
        </h2>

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

      {/* Client/Engagement context */}
      {task.client && (
        <div className="mb-3 p-3 rounded bg-blue-50 border border-blue-200">
          <div className="flex items-center gap-2">
            <svg
              className="w-4 h-4 text-blue-500 inline-block"
              viewBox="0 0 24 24"
              fill="currentColor"
            >
              <path d="M12 2c5.523 0 10 4.477 10 10s-4.477 10-10 10S2 17.523 2 12 6.477 2 12 2zm1 14.2-2.828 2.828-6.586-6.586 6.586-6.586L4.672 5.372 2 8.676l6.667 6.666-1.414 1.416z" />
            </svg>
            <span className="font-medium">Client: {task.client.name}</span>
            {task.client.gstin && (
              <span className="ml-2 text-xs text-gray-500">GSTIN: {task.client.gstin}</span>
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
              <span className="ml-2 font-medium">Engagement: {task.engagement.name}</span>
              {task.engagement.code && (
                <span className="ml-2 text-xs text-gray-500">· {task.engagement.code}</span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Task details cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
        <div>
          <p className="text-sm text-gray-500">Description</p>
          <p className="mt-1 text-gray-800 line-clamp-3">{task.description || "No description"}</p>
        </div>

        <div>
          <p className="text-sm text-gray-500">Category</p>
          <p className="mt-1">
            <span className="px-2 py-0.5 text-xs rounded">
              {task.category || "OTHER"}
            </span>
          </p>
        </div>

        <div>
          <p className="text-sm text-gray-500">Priority</p>
          <p className="mt-1">
            <span className="px-2 py-0.5 text-xs rounded">
              {task.priority}
            </span>
          </p>
        </div>

        <div>
          <p className="text-sm text-gray-500">Created by</p>
          <p className="mt-1">
            {task.createdBy?.name || "System"}
          </p>
        </div>
      </div>

      {/* Date fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
        {task.startDate && (
          <div>
            <p className="text-sm text-gray-500">Start Date</p>
            <p className="mt-1">
              {new Date(task.startDate).toLocaleDateString()}
            </p>
          </div>
        )}

        <div>
          <p className="text-sm text-gray-500">Due Date</p>
          <p className="mt-1">
            {task.dueDate ? new Date(task.dueDate).toLocaleDateString() : "No due date"}
            {isOverdue && (
              <span className="mt-2 text-red-600 font-medium">⚠️ OVERDUE</span>
            )}
          </p>
        </div>

        {task.completedAt && (
          <div>
            <p className="text-sm text-gray-500">Completed</p>
            <p className="mt-1">
              {task.completedBy?.name || "System"} on {new Date(
                task.completedAt
              ).toLocaleDateString()}
              {task.completionNote && (
                <p className="mt-1 text-xs text-gray-500">
                  Note: {task.completionNote}
                </p>
              )}
            </p>
          </div>
        )}

        {task.archivedAt && (
          <div>
            <p className="text-sm text-gray-500">Archived</p>
            <p className="mt-1">
              {task.archivedBy?.name || "System"} on {new Date(
                task.archivedAt
              ).toLocaleDateString()}
            </p>
          </div>
        )}

        {task.cancelledAt && (
          <div>
            <p className="text-sm text-gray-500">Cancelled</p>
            <p className="mt-1">
              {task.cancelledBy?.name || "System"} on {new Date(
                task.cancelledAt
              ).toLocaleDateString()}
            </p>
          </div>
        )}
      </div>

      {/* Assigned staff */}
      {task.assignedTo && (
        <div className="mt-4 p-3 rounded bg-gray-50">
          <p className="text-sm text-gray-500">Assigned to</p>
          <p className="mt-1 font-medium">
            {task.assignedTo.name || task.assignedTo.email}
          </p>
          {task.additionalAssignees && task.additionalAssignees.length > 0 && (
            <p className="mt-1 text-xs text-gray-500">
              Also assigned to {task.additionalAssignees.length} collaborator(s)
            </p>
          )}
        </div>
      )}

      {/* Status transition form (for admins) */}
      {canEdit && task.status !== "ARCHIVED" && task.status !== "CANCELLED" && (
        <div className="mt-4 p-3 rounded bg-gray-50 border-t-4 border-blue-500">
          <p className="text-sm text-gray-500">Update Status</p>
          <select
            onChange={(e) => {
              const newStatus = e.target.value;
              const allowed = getAllowedTransitions();
              if (allowed.includes(newStatus)) {
                // TODO: Call API to update status
                toast({
                  title: "Status update",
                  message: `Task status would be updated to ${newStatus}`,
                  type: "info",
                });
                // router.push(`/tasks/${taskId}?status=${newStatus}`);
              } else {
                toast({
                  title: "Invalid transition",
                  message: `Cannot transition from ${task.status} to ${newStatus}`,
                  type: "error",
                });
              }
            }}
            className="border rounded px-2 py-1 text-sm"
          >
            <option value="">Select status</option>
            {getAllowedTransitions().map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Activity history */}
      <div className="mt-4">
        <p className="text-sm text-gray-500">Activity History</p>
        {activity.length === 0 && (
          <p className="mt-2 text-gray-500">No activity recorded.</p>
        )}

        <div className="mt-2 space-y-1 max-h-80 overflow-y-auto">
          {activity.map((log) => (
            <div
              key={log.id}
              className="p-2 rounded bg-gray-50 text-xs"
            >
              <div className="flex justify-between items-start mb-1">
                <span className="font-medium text-gray-700">
                  {log.action}
                </span>
                <span className="text-gray-400 text-xs">
                  {new Date(log.timestamp).toLocaleTimeString()}
                </span>
              </div>
              <p className="text-gray-500 text-truncate">
                {log.reason || ""}
              </p>
              {log.previousValue !== undefined && log.newValue !== undefined && (
                <p className="text-xs text-gray-400">
                  {log.previousValue} → {log.newValue}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}