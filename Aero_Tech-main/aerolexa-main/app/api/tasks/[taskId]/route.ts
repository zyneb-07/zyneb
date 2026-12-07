import { ApiError, requireAuth, requireOrganizationRole, assertOrganizationAccess } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { withOrganization } from "@/lib/server/tenant-db";
import { prisma } from "@/lib/db";
import { notify, type NotificationInput } from "@/lib/server/activity";
import {
  validateStatusTransition,
  canTaskBeCompleted,
  canTaskBeCancelled,
  canTaskBeArchived,
} from "@/lib/server/task-utils";

export const dynamic = "force-dynamic";

/** GET /api/tasks/[taskId] - Get task details */
export async function GET(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  try {
    const ctx = await requireAuth();

    if (!ctx.organization) {
      throw new ApiError(400, "NO_ORGANIZATION", "Create an organization first.");
    }

    const { taskId } = await params;

    const organizationId = ctx.organization.id;

    return await withOrganization(organizationId, async (db) => {
      const task = await db.task.findFirst({
        where: { id: taskId, organizationId: organizationId },
        include: {
          organization: true,
          client: true,
          engagement: true,
          createdBy: true,
          assignedTo: true,
        },
      });

      if (!task) {
        throw new ApiError(404, "TASK_NOT_FOUND", "Task not found.");
      }

      return ok({ task });
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** PATCH /api/tasks/[taskId] - Update task */
export async function PATCH(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  try {
    const ctx = await requireAuth();

    if (!ctx.organization) {
      throw new ApiError(400, "NO_ORGANIZATION", "Create an organization first.");
    }

    const { taskId } = await params;

    const organizationId = ctx.organization.id;

    return await withOrganization(organizationId, async (db) => {
      const task = await db.task.findFirst({
        where: { id: taskId, organizationId: organizationId },
      });

      if (!task) {
        throw new ApiError(404, "TASK_NOT_FOUND", "Task not found.");
      }

      // Check organization access - ADMIN or OWNER can edit
      await requireOrganizationRole(ctx, organizationId, ["ADMIN", "OWNER"]);

      const body = await readJsonBody<{
        title?: string;
        description?: string;
        priority?: string;
        dueDate?: Date;
        status?: string;
        category?: string;
        startDate?: Date;
        archivedAt?: Date;
        cancelledAt?: Date;
        blockReason?: string;
        completionNote?: string;
      }>(request);

      // Validate category if provided
      if (body.category) {
        const validCategories = [
          "GST_RECONCILIATION",
          "RETURN_PREPARATION",
          "DATA_REVIEW",
          "REPORT_PREPARATION",
          "CLIENT_FOLLOW_UP",
          "DOCUMENT_REVIEW",
          "INTERNAL_ADMIN",
          "COMPLIANCE_REVIEW",
          "OTHER",
        ];
        if (!validCategories.includes(body.category)) {
          throw new ApiError(400, "VALIDATION", `Invalid category.`);
        }
      }

      // Validate priority if provided
      if (body.priority) {
        const validPriorities = ["LOW", "NORMAL", "HIGH", "URGENT"];
        if (!validPriorities.includes(body.priority)) {
          throw new ApiError(400, "VALIDATION", `Invalid priority.`);
        }
      }

      // Validate status transition if status is being changed
      if (body.status !== undefined && body.status !== task.status) {
        validateStatusTransition(task.status, body.status);
      }

      // Track changes for audit history
      const updates: any = {};

      if (body.title !== undefined) {
        updates.title = body.title.trim();
      }
      if (body.description !== undefined) {
        updates.description = body.description?.trim();
      }
      if (body.priority !== undefined) {
        updates.priority = body.priority;
      }
      if (body.dueDate !== undefined) {
        updates.dueDate = body.dueDate;
      }
      if (body.status !== undefined) {
        updates.status = body.status;
      }
      if (body.category !== undefined) {
        updates.category = body.category;
      }
      if (body.startDate !== undefined) {
        updates.startDate = body.startDate;
      }
      if (body.archivedAt !== undefined) {
        updates.archivedAt = body.archivedAt;
      }
      if (body.cancelledAt !== undefined) {
        updates.cancelledAt = body.cancelledAt;
      }
      if (body.blockReason !== undefined) {
        updates.blockReason = body.blockReason;
      }
      if (body.completionNote !== undefined) {
        updates.completionNote = body.completionNote;
      }

      const updatedTask = await db.task.update({
        where: { id: taskId },
        data: updates,
        include: {
          organization: true,
          client: true,
          engagement: true,
          createdBy: true,
          assignedTo: true,
        },
      });

      // Record activity history
      try {
        const notificationTitle = body.status ? `Task status updated to ${body.status}` : "Task updated";
        const notificationMessage = `Task "${task.title}" was updated by ${ctx.user.name || ctx.user.email}`;

        await notify(ctx.user.id, {
          type: "task" as NotificationInput["type"],
          title: notificationTitle,
          message: notificationMessage,
        });
      } catch (notifyErr) {
        // Notification failure should not block the task update
        console.error("Failed to send task notification:", notifyErr);
      }

      return ok({ task: updatedTask });
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** POST /api/tasks/[taskId] - Dispatch to task operation based on action */
export async function POST(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  try {
    const ctx = await requireAuth();

    if (!ctx.organization) {
      throw new ApiError(400, "NO_ORGANIZATION", "Create an organization first.");
    }

    const { taskId } = await params;

    const organizationId = ctx.organization.id;

    return await withOrganization(organizationId, async (db) => {
      const task = await db.task.findFirst({
        where: { id: taskId, organizationId: organizationId },
      });

      if (!task) {
        throw new ApiError(404, "TASK_NOT_FOUND", "Task not found.");
      }

      const body = await readJsonBody<{
        action: "complete" | "reopen" | "cancel" | "archive" | "assign";
        reason?: string;
        assignedToId?: string;
      }>(request);

      const action = body.action;

      switch (action) {
        case "complete": {
          // Only allowed if task is in a completable state
          if (!canTaskBeCompleted(task.status)) {
            throw new ApiError(400, "VALIDATION", `Task cannot be completed from status "${task.status}".`);
          }

          // Validate reopen/recomplete rules - a completed task needs explicit reopen
          if (task.status === "COMPLETED") {
            throw new ApiError(400, "VALIDATION", "Task is already completed. Use reopen operation to change status.");
          }

          const updatedTask = await db.task.update({
            where: { id: taskId },
            data: {
              status: "COMPLETED",
              completedAt: new Date(),
              completedById: ctx.user.id,
            },
            include: {
              organization: true,
              client: true,
              engagement: true,
              createdBy: true,
              assignedTo: true,
            },
          });

          // Send notification to assignee and organization members
          try {
            // Notify the assignee
            if (task.assignedToId) {
              await notify(task.assignedToId, {
                type: "task" as NotificationInput["type"],
                title: `Task Completed: ${task.title}`,
                message: `Task "${task.title}" has been marked as completed. Due date was ${task.dueDate || "not set"}.`,
              });
            }

            // Notify organization members (excluding the completer)
            const members = await db.organizationMember.findMany({
              where: {
                organizationId: organizationId,
                userId: { not: ctx.user.id },
              },
              select: { userId: true },
            });

            for (const member of members) {
              try {
                await notify(member.userId, {
                  type: "task" as NotificationInput["type"],
                  title: `Task Completed: ${task.title}`,
                  message: `Task "${task.title}" has been marked as completed by ${ctx.user.name || ctx.user.email}.`,
                });
              } catch (notifyErr) {
                // Continue even if some notifications fail
              }
            }
          } catch (notifyErr) {
            console.error("Failed to send completion notifications:", notifyErr);
          }

          return ok({ task: updatedTask });
        }

        case "reopen": {
          if (task.status !== "COMPLETED") {
            throw new ApiError(400, "VALIDATION", "Task is not in completed status.");
          }

          // Check for reopen permission - only admins or owners can reopen
          await requireOrganizationRole(ctx, organizationId, ["ADMIN", "OWNER"]);

          const reason = body.reason || "No reason provided";

          const updatedTask = await db.task.update({
            where: { id: taskId },
            data: {
              status: "TODO", // Reopen to TODO status
              completedAt: null,
              completedById: null,
              blockReason: reason,
            },
            include: {
              organization: true,
              client: true,
              engagement: true,
              createdBy: true,
              assignedTo: true,
            },
          });

          // Send notification
          try {
            // Notify organization members
            const members = await db.organizationMember.findMany({
              where: {
                organizationId: organizationId,
                userId: { not: ctx.user.id },
              },
              select: { userId: true },
            });

            for (const member of members) {
              try {
                await notify(member.userId, {
                  type: "task" as NotificationInput["type"],
                  title: `Task Reopened: ${task.title}`,
                  message: `Task "${task.title}" has been reopened by administrator. Reason: ${reason}`,
                });
              } catch (notifyErr) {
                // Continue even if some notifications fail
              }
            }
          } catch (notifyErr) {
            console.error("Failed to send reopen notifications:", notifyErr);
          }

          return ok({ task: updatedTask });
        }

        case "cancel": {
          // Cancel can only happen from TODO, IN_PROGRESS, or BLOCKED
          if (!canTaskBeCancelled(task.status)) {
            throw new ApiError(400, "VALIDATION", `Task cannot be cancelled from status "${task.status}".`);
          }

          const updatedTask = await db.task.update({
            where: { id: taskId },
            data: {
              status: "CANCELLED",
              cancelledAt: new Date(),
              cancelledById: ctx.user.id,
            },
            include: {
              organization: true,
              client: true,
              engagement: true,
              createdBy: true,
              assignedTo: true,
            },
          });

          // Send notification
          try {
            // Notify the previous assignee and organization members
            if (task.assignedToId) {
              await notify(task.assignedToId, {
                type: "task" as NotificationInput["type"],
                title: `Task Cancelled: ${task.title}`,
                message: `Task "${task.title}" has been cancelled by ${ctx.user.name || ctx.user.email}.`,
              });
            }

            // Notify organization members
            const members = await db.organizationMember.findMany({
              where: {
                organizationId: organizationId,
                userId: { not: ctx.user.id },
              },
              select: { userId: true },
            });

            for (const member of members) {
              try {
                await notify(member.userId, {
                  type: "task" as NotificationInput["type"],
                  title: `Task Cancelled: ${task.title}`,
                  message: `Task "${task.title}" has been cancelled.`,
                });
              } catch (notifyErr) {
                // Continue even if some notifications fail
              }
            }
          } catch (notifyErr) {
            console.error("Failed to send cancellation notifications:", notifyErr);
          }

          return ok({ task: updatedTask });
        }

        case "archive": {
          // Archive can only happen from TODO, IN_PROGRESS, BLOCKED, or COMPLETED
          if (!canTaskBeArchived(task.status)) {
            throw new ApiError(400, "VALIDATION", `Task cannot be archived from status "${task.status}".`);
          }

          // Check for archive permission - only admins or owners
          await requireOrganizationRole(ctx, organizationId, ["ADMIN", "OWNER"]);

          const updatedTask = await db.task.update({
            where: { id: taskId },
            data: {
              status: "ARCHIVED",
              archivedAt: new Date(),
              archivedById: ctx.user.id,
            },
            include: {
              organization: true,
              client: true,
              engagement: true,
              createdBy: true,
              assignedTo: true,
            },
          });

          // Send notification
          try {
            // Notify organization members
            const members = await db.organizationMember.findMany({
              where: {
                organizationId: organizationId,
                userId: { not: ctx.user.id },
              },
              select: { userId: true },
            });

            for (const member of members) {
              try {
                await notify(member.userId, {
                  type: "task" as NotificationInput["type"],
                  title: `Task Archived: ${task.title}`,
                  message: `Task "${task.title}" has been archived by ${ctx.user.name || ctx.user.email}.`,
                });
              } catch (notifyErr) {
                // Continue even if some notifications fail
              }
            }
          } catch (notifyErr) {
            console.error("Failed to send archive notifications:", notifyErr);
          }

          return ok({ task: updatedTask });
        }

        case "assign": {
          // Check permission - only admins or owners can reassign
          await requireOrganizationRole(ctx, organizationId, ["ADMIN", "OWNER"]);

          if (!body.assignedToId) {
            throw new ApiError(400, "VALIDATION", "Assignee ID is required.");
          }

          // Validate new assignee is a member of the organization
          const member = await db.organizationMember.findFirst({
            where: {
              organizationId: organizationId,
              userId: body.assignedToId,
            },
          });

          if (!member) {
            throw new ApiError(400, "VALIDATION", "Assignee is not a member of this organization.");
          }

          // Record the reassignment with notification
          const previousAssignee = task.assignedToId;

          const updatedTask = await db.task.update({
            where: { id: taskId },
            data: {
              assignedToId: body.assignedToId,
            },
            include: {
              organization: true,
              client: true,
              engagement: true,
              createdBy: true,
              assignedTo: true,
            },
          });

          // Send notification to new assignee
          try {
            await notify(body.assignedToId, {
              type: "task" as NotificationInput["type"],
              title: `New Task Assignment: ${task.title}`,
              message: `You have been assigned task "${task.title}". Previous assignee was ${previousAssignee ? "assigned user" : "unassigned"}. ${body.reason || ""}`,
            });
          } catch (notifyErr) {
            console.error("Failed to send assignment notification:", notifyErr);
          }

          // Notify old assignee if there was one
          if (previousAssignee) {
            try {
              await notify(previousAssignee, {
                type: "task" as NotificationInput["type"],
                title: `Task Reassigned: ${task.title}`,
                message: `Task "${task.title}" has been reassigned to another team member.`,
              });
            } catch (notifyErr) {
              // Continue even if notification fails
            }
          }

          // Notify organization members
          try {
            const members = await db.organizationMember.findMany({
              where: {
                organizationId: organizationId,
                userId: { not: ctx.user.id },
              },
              select: { userId: true },
            });

            for (const member of members) {
              try {
                await notify(member.userId, {
                  type: "task" as NotificationInput["type"],
                  title: `Task Reassigned: ${task.title}`,
                  message: `Task "${task.title}" has been reassigned.`,
                });
              } catch (notifyErr) {
                // Continue even if some notifications fail
              }
            }
          } catch (notifyErr) {
            console.error("Failed to send reassign notifications:", notifyErr);
          }

          return ok({ task: updatedTask });
        }

        default:
          throw new ApiError(400, "VALIDATION", `Unknown action: ${action}`);
      }
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
