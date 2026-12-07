import { ApiError, requireAuth, assertOrganizationAccess, requireOrganizationRole } from "@/lib/auth/guard";
import { ok, readJsonBody, toErrorResponse } from "@/lib/server/api";
import { withOrganization } from "@/lib/server/tenant-db";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GET /api/tasks - List tasks with filtering and pagination */
export async function GET(request: Request) {
  try {
    const ctx = await requireAuth();

    if (!ctx.organization) {
      throw new ApiError(400, "NO_ORGANIZATION", "Create an organization first.");
    }

    const organizationId = ctx.organization.id;

    return await withOrganization(organizationId, async (db) => {
      const { searchParams } = new URL(request.url);
      const status = searchParams.get("status");
      const priority = searchParams.get("priority");
      const category = searchParams.get("category");
      const clientId = searchParams.get("clientId");
      const engagementId = searchParams.get("engagementId");
      const assignedTo = searchParams.get("assignedTo");
      const overdue = searchParams.get("overdue");
      const search = searchParams.get("search") || undefined;
      const page = parseInt(searchParams.get("page") || "1");
      const limit = parseInt(searchParams.get("limit") || "20");

      const where: any = { organizationId: organizationId };

      // Scope by status
      if (status) {
        where.status = status;
      }

      // Scope by priority
      if (priority) {
        where.priority = priority;
      }

      // Scope by category
      if (category) {
        where.category = category;
      }

      // Scope by client
      if (clientId) {
        where.clientId = clientId;
        // Validate client belongs to organization
        await assertOrganizationAccess(ctx, clientId, "Client");
      }

      // Scope by engagement
      if (engagementId) {
        where.engagementId = engagementId;
        // Validate engagement belongs to organization
        const engagement = await db.engagement.findFirst({
          where: { id: engagementId, organizationId: organizationId },
        });
        if (!engagement) {
          throw new ApiError(404, "ENGAGEMENT_NOT_FOUND", "Engagement not found in this organization.");
        }
      }

      // Scope by assignee
      if (assignedTo) {
        where.assignedToId = assignedTo;
      }

      // Overdue filter
      if (overdue === "true") {
        const today = new Date().toISOString().slice(0, 10);
        // Tasks that are not completed/cancelled/archived and have due date in the past
        const completedStatuses = ["COMPLETED", "CANCELLED", "ARCHIVED"];
        where.OR = [
          { dueDate: { lt: today }, status: { notIn: completedStatuses } },
          { AND: [{ dueDate: { gte: today } }, { status: { notIn: completedStatuses } }] },
        ];
        // Simplify: just get tasks with dueDate < today and not completed
        where.AND = [{ dueDate: { lt: today } }, { status: { notIn: completedStatuses } }];
      }

      // Search filter
      if (search) {
        where.OR = [
          { title: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
        ];
      }

      const skip = (page - 1) * limit;
      const take = limit;

      const [tasks, total] = await Promise.all([
        db.task.findMany({
          where,
          include: {
            organization: true,
            client: true,
            engagement: true,
            createdBy: true,
            assignedTo: true,
          },
          skip,
          take,
          orderBy: { createdAt: "desc" },
        }),
        db.task.count({ where }),
      ]);

      return ok({ tasks, total, page, totalPages: Math.ceil(total / limit) });
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** POST /api/tasks - Create a new task */
export async function POST(request: Request) {
  try {
    const ctx = await requireAuth();

    if (!ctx.organization) {
      throw new ApiError(400, "NO_ORGANIZATION", "Create an organization first.");
    }

    const organizationId = ctx.organization.id;

    return await withOrganization(organizationId, async (db) => {
      const body = await readJsonBody<{
        title: string;
        description?: string;
        category?: string;
        clientId?: string;
        engagementId?: string;
        priority?: string;
        startDate?: Date;
        dueDate?: Date;
        assignedToId?: string;
        additionalAssignees?: string;
      }>(request);

      // Validate title
      if (!body.title || body.title.trim().length === 0) {
        throw new ApiError(400, "VALIDATION", "Task title is required.");
      }

      // Validate category if provided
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
      if (body.category && !validCategories.includes(body.category)) {
        throw new ApiError(400, "VALIDATION", `Invalid category. Must be one of: ${validCategories.join(", ")}`);
      }

      // Validate priority if provided
      const validPriorities = ["LOW", "NORMAL", "HIGH", "URGENT"];
      if (body.priority && !validPriorities.includes(body.priority)) {
        throw new ApiError(400, "VALIDATION", `Invalid priority. Must be one of: ${validPriorities.join(", ")}`);
      }

      // Validate client if provided
      if (body.clientId) {
        const client = await db.client.findFirst({
          where: { id: body.clientId, organizationId: organizationId },
        });
        if (!client) {
          throw new ApiError(400, "VALIDATION", "Client not found in this organization.");
        }
      }

      // Validate engagement if provided
      if (body.engagementId) {
        const engagement = await db.engagement.findFirst({
          where: { id: body.engagementId, organizationId: organizationId },
        });
        if (!engagement) {
          throw new ApiError(400, "VALIDATION", "Engagement not found in this organization.");
        }
        // If client is also set, engagement must belong to that client
        if (body.clientId) {
          if (engagement.clientId !== body.clientId) {
            throw new ApiError(400, "VALIDATION", "Engagement does not belong to the specified client.");
          }
        }
      }

      // Validate assignee if provided
      if (body.assignedToId) {
        const member = await db.organizationMember.findFirst({
          where: {
            organizationId: organizationId,
            userId: body.assignedToId,
          },
        });
        if (!member) {
          throw new ApiError(400, "VALIDATION", "Assignee is not a member of this organization.");
        }
      }

      // Set createdById to the current user
      const createdById = ctx.user.id;

      const task = await db.task.create({
        data: {
          organizationId: organizationId,
          title: body.title.trim(),
          description: body.description?.trim(),
          category: body.category || "OTHER",
          priority: body.priority || "NORMAL",
          clientId: body.clientId || undefined,
          engagementId: body.engagementId || undefined,
          assignedToId: body.assignedToId || undefined,
          additionalAssignees: body.additionalAssignees || undefined,
          startDate: body.startDate ?? undefined,
          dueDate: body.dueDate ?? undefined,
          createdById,
          status: "TODO", // Default status
        },
        include: {
          organization: true,
          client: true,
          engagement: true,
          createdBy: true,
          assignedTo: true,
        },
      });

      return ok({ task }, { status: 201 });
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
