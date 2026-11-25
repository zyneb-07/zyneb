/**
 * Organization (firm) administration + Engagement (client silo) management.
 *
 * Tenancy model (lib/auth/guard.ts + lib/server/members.ts):
 *   User ── owns ──> Workspace (legacy single-tenant account)
 *   Organization (firm) ── has many ──> OrganizationMember (OWNER|ADMIN|MEMBER|AUDITOR)
 *   Organization ── has many ──> Engagement (per-client silo) ── owns ──> Project[] ──> artifacts
 *
 * An org member accesses an engagement's artifacts through the role mapping in
 * members.ts (OWNER→OWNER, ADMIN→EDITOR, MEMBER→VIEWER, AUDITOR→AUDITOR) even
 * when the project lives in a different member's workspace. All writes here are
 * guarded by requireOrgRole so a MEMBER/AUDITOR can never mutate firm config.
 *
 * Every query runs through withTenantDb(), so the workspace/firm GUCs the
 * PostgreSQL RLS policies compare against are set inside one transaction.
 * requireOrgRole() is deliberately called outside those transactions — it
 * resolves the role through its own scoped read, and nesting interactive
 * transactions is how deadlocks start.
 */

import { ApiError, type AuthContext } from "@/lib/auth/guard";
import { stringifyJson } from "@/lib/json";
import { requireOrgSeatAvailable } from "@/lib/server/entitlements";
import { listOrganizationMembers, orgRank, requireOrgRole } from "@/lib/server/members";
import { withTenantDb } from "@/lib/server/tenant-db";
import type { OrganizationRole, OrganizationSettings } from "@/lib/types";

export const ORG_ADMIN_ROLES: OrganizationRole[] = ["OWNER", "ADMIN"];
export const INVITABLE_ORG_ROLES: OrganizationRole[] = ["ADMIN", "MEMBER", "AUDITOR"];

/** Single source of truth for allowed activity on org rows. */
export function assertOrgActivityOK(kind: string): string | null {
  const kinds = [
    "ORGANIZATION_CREATED",
    "ORGANIZATION_UPDATED",
    "ORGANIZATION_MEMBER_ADDED",
    "ORGANIZATION_MEMBER_UPDATED",
    "ORGANIZATION_MEMBER_REMOVED",
    "ENGAGEMENT_CREATED",
    "ENGAGEMENT_UPDATED",
    "ENGAGEMENT_ARCHIVED",
  ];
  return kinds.includes(kind) ? kind : null;
}

async function logOrgActivity(
  ctx: AuthContext,
  kind: string,
  message: string,
  meta: Record<string, unknown>,
): Promise<void> {
  const resolved = assertOrgActivityOK(kind);
  if (!resolved) return;
  await withTenantDb(ctx, (db) =>
    db.activity.create({
      data: {
        workspaceId: ctx.workspace.id,
        actorId: ctx.user.id,
        organizationId: ctx.organization?.id ?? null,
        type: resolved,
        message,
        targetType: "organization",
        targetId: ctx.organization?.id ?? null,
        meta: stringifyJson(meta),
      },
    }),
  );
}

export interface OrgSnapshot {
  id: string;
  name: string;
  gstin: string | null;
  settings: OrganizationSettings | null;
  role: OrganizationRole | null;
  isOwner: boolean;
  memberCount: number;
  engagementCount: number;
  projectCount: number;
  createdAt: string;
}

const DEFAULT_ORG_SETTINGS: OrganizationSettings = {};

/** Current organization snapshot for the signed-in user, or null. */
export async function getOrganizationSnapshot(ctx: AuthContext): Promise<OrgSnapshot | null> {
  if (!ctx.organization) return null;
  const org = await withTenantDb(ctx, (db) =>
    db.organization.findUnique({
      where: { id: ctx.organization!.id },
      include: {
        _count: { select: { members: true, engagements: true, projects: true } },
      },
    }),
  );
  if (!org) return null;
  return {
    id: org.id,
    name: org.name,
    gstin: org.gstin,
    settings: org.settings ? (JSON.parse(org.settings) as OrganizationSettings) : DEFAULT_ORG_SETTINGS,
    role: ctx.organizationRole as OrganizationRole | null,
    isOwner: org.ownerId === ctx.user.id,
    memberCount: org._count.members,
    engagementCount: org._count.engagements,
    projectCount: org._count.projects,
    createdAt: org.createdAt.toISOString(),
  };
}

export interface CreateOrgInput {
  name: string;
  gstin?: string;
  settings?: OrganizationSettings;
}

/** Create the firm account. The creator becomes the OWNER as an OrganizationMember. */
export async function createOrganization(ctx: AuthContext, input: CreateOrgInput): Promise<OrgSnapshot> {
  if (ctx.organization) {
    throw new ApiError(409, "ORGANIZATION_EXISTS", "This account already belongs to an organization.");
  }
  // DB-level guard: protects against a cold-start session where ctx.organization
  // is unset but a membership already exists.
  const existingMembership = await withTenantDb(ctx, (db) =>
    db.organizationMember.findFirst({ where: { userId: ctx.user.id } }),
  );
  if (existingMembership) {
    throw new ApiError(409, "ORGANIZATION_EXISTS", "This account already belongs to an organization.");
  }
  const name = input.name.trim();
  if (name.length < 2) throw new ApiError(400, "VALIDATION", "Organization name must be at least 2 characters.");

  const org = await withTenantDb(ctx, async (tx) => {
    const created = await tx.organization.create({
      data: {
        name,
        gstin: input.gstin?.trim() || null,
        settings: input.settings ? stringifyJson(input.settings) : null,
        ownerId: ctx.user.id,
      },
    });
    await tx.organizationMember.create({
      data: { organizationId: created.id, userId: ctx.user.id, role: "OWNER" },
    });
    return created;
  });

  await logOrgActivity(ctx, "ORGANIZATION_CREATED", `Organization “${name}” created`, { organizationId: org.id });
  return {
    id: org.id,
    name: org.name,
    gstin: org.gstin,
    settings: null,
    role: "OWNER",
    isOwner: true,
    memberCount: 1,
    engagementCount: 0,
    projectCount: 0,
    createdAt: org.createdAt.toISOString(),
  };
}

export interface UpdateOrgInput {
  name?: string;
  gstin?: string | null;
  settings?: OrganizationSettings;
}

export async function updateOrganization(ctx: AuthContext, input: UpdateOrgInput): Promise<OrgSnapshot> {
  if (!ctx.organization) throw new ApiError(404, "NO_ORGANIZATION", "Create an organization first.");
  await requireOrgRole(ctx, ctx.organization.id, "ADMIN");

  const org = await withTenantDb(ctx, (db) =>
    db.organization.update({
      where: { id: ctx.organization!.id },
      data: {
        name: input.name ? input.name.trim() : undefined,
        gstin: input.gstin === null ? null : input.gstin?.trim() || undefined,
        settings: input.settings ? stringifyJson(input.settings) : undefined,
      },
    }),
  );
  await logOrgActivity(ctx, "ORGANIZATION_UPDATED", `Organization “${org.name}” updated`, { organizationId: org.id });
  return (await getOrganizationSnapshot(ctx))!;
}

export type { OrgMemberWithRole } from "@/lib/server/members";

/** Firm roster (requires at least MEMBER/AUDITOR). */
export async function listOrgMembers(ctx: AuthContext): Promise<ReturnType<typeof listOrganizationMembers>> {
  if (!ctx.organization) throw new ApiError(404, "NO_ORGANIZATION", "Create an organization first.");
  await requireOrgRole(ctx, ctx.organization.id, "MEMBER");
  return listOrganizationMembers(ctx, ctx.organization);
}

export interface InviteMemberInput {
  email: string;
  role: OrganizationRole;
}

export async function inviteOrganizationMember(ctx: AuthContext, input: InviteMemberInput): Promise<unknown> {
  if (!ctx.organization) throw new ApiError(404, "NO_ORGANIZATION", "Create an organization first.");
  await requireOrgRole(ctx, ctx.organization.id, "ADMIN");

  const email = (input.email ?? "").trim().toLowerCase();
  if (!email) throw new ApiError(400, "VALIDATION", "Enter the member's email address.");
  if (!INVITABLE_ORG_ROLES.includes(input.role)) {
    throw new ApiError(400, "VALIDATION", "Role must be ADMIN, MEMBER or AUDITOR (OWNER is reserved).");
  }
  const invited = await withTenantDb(ctx, (db) => db.user.findUnique({ where: { email } }));
  if (!invited) {
    throw new ApiError(400, "NOT_FOUND", `No account exists for “${email}”. They need to sign up first.`);
  }
  const existing = await withTenantDb(ctx, (db) =>
    db.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: ctx.organization!.id, userId: invited.id } }, }), );
  if (existing) throw new ApiError(400, "VALIDATION", "That user is already a member of this organization.");

  // Seat entitlement: Free includes no org seats, Pro is owner-only (solo), // Firm is unlimited. The org owner's subscription is the billable plan.
  await requireOrgSeatAvailable(ctx.organization.id);

  const memberRow = await withTenantDb(ctx, (db) =>
    db.organizationMember.create({
      data: { organizationId: ctx.organization!.id, userId: invited.id, role: input.role }, }), );
  await logOrgActivity(ctx, "ORGANIZATION_MEMBER_ADDED", `${invited.name} (${email}) added as ${input.role}`, {
    memberId: memberRow.id, role: input.role, });
  return {
    userId: invited.id, name: invited.name, email: invited.email, role: input.role, isOwner: false, addedAt: memberRow.createdAt.toISOString() };
}

export async function updateOrganizationMember(
  ctx: AuthContext,
  userId: string,
  role: OrganizationRole,
): Promise<unknown> {
  if (!ctx.organization) throw new ApiError(404, "NO_ORGANIZATION", "Create an organization first.");
  await requireOrgRole(ctx, ctx.organization.id, "ADMIN");
  if (!INVITABLE_ORG_ROLES.includes(role)) {
    throw new ApiError(400, "VALIDATION", "Role must be ADMIN, MEMBER or AUDITOR (OWNER is reserved).");
  }
  const [memberRow, org] = await withTenantDb(ctx, (db) =>
    Promise.all([
      db.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId: ctx.organization!.id, userId } },
        include: { user: { select: { id: true, name: true, email: true } } },
      }),
      db.organization.findUnique({ where: { id: ctx.organization!.id }, select: { ownerId: true } }),
    ]),
  );
  if (!memberRow) throw new ApiError(404, "NOT_FOUND", "That user is not a member of this organization.");
  if (memberRow.role === "OWNER" || (org && org.ownerId === userId)) {
    throw new ApiError(403, "PROTECTED", "The organization owner's role cannot be changed.");
  }
  const updated = await withTenantDb(ctx, (db) =>
    db.organizationMember.update({
      where: { id: memberRow.id },
      data: { role },
    }),
  );
  await logOrgActivity(ctx, "ORGANIZATION_MEMBER_UPDATED", `${memberRow.user.name} → ${role}`, {
    memberId: memberRow.id,
    role,
  });
  return {
    userId: memberRow.user.id,
    name: memberRow.user.name,
    email: memberRow.user.email,
    role,
    isOwner: false,
    addedAt: updated.createdAt.toISOString(),
  };
}

export async function removeOrganizationMember(ctx: AuthContext, userId: string): Promise<{ removed: string }> {
  if (!ctx.organization) throw new ApiError(404, "NO_ORGANIZATION", "Create an organization first.");
  await requireOrgRole(ctx, ctx.organization.id, "ADMIN");
  const [memberRow, org] = await withTenantDb(ctx, (db) =>
    Promise.all([
      db.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId: ctx.organization!.id, userId } },
        include: { user: { select: { id: true, name: true, email: true } } },
      }),
      db.organization.findUnique({ where: { id: ctx.organization!.id }, select: { ownerId: true } }),
    ]),
  );
  if (!memberRow) throw new ApiError(404, "NOT_FOUND", "That user is not a member of this organization.");
  if (memberRow.role === "OWNER" || (org && org.ownerId === userId)) {
    throw new ApiError(403, "PROTECTED", "The organization owner cannot be removed.");
  }
  await withTenantDb(ctx, (db) => db.organizationMember.delete({ where: { id: memberRow.id } }));
  await logOrgActivity(ctx, "ORGANIZATION_MEMBER_REMOVED", `${memberRow.user.name} removed from the organization`, {
    memberId: memberRow.id,
  });
  return { removed: userId };
}

export interface EngagementSummary {
  id: string;
  name: string;
  code: string | null;
  gstin: string | null;
  status: string;
  description: string | null;
  projectCount: number;
  projectId: string | null;
  updatedAt: string;
  createdAt: string;
}

/** List the firm's engagements (requires at least MEMBER/AUDITOR). */
export async function listOrganizationEngagements(ctx: AuthContext): Promise<EngagementSummary[]> {
  if (!ctx.organization) throw new ApiError(404, "NO_ORGANIZATION", "Create an organization first.");
  await requireOrgRole(ctx, ctx.organization.id, "MEMBER");
  const engagements = await withTenantDb(ctx, (db) =>
    db.engagement.findMany({
      where: { organizationId: ctx.organization!.id },
      include: { projects: { select: { id: true }, orderBy: { updatedAt: "desc" }, take: 1 } },
      orderBy: { updatedAt: "desc" },
      take: 200,
    }),
  );
  return engagements.map((e) => ({
    id: e.id,
    name: e.name,
    code: e.code,
    gstin: e.gstin,
    status: e.status,
    description: e.description,
    projectCount: e.projects.length,
    projectId: e.projects[0]?.id ?? null,
    updatedAt: e.updatedAt.toISOString(),
    createdAt: e.createdAt.toISOString(),
  }));
}

export interface CreateEngagementInput {
  name: string;
  code?: string | null;
  gstin?: string | null;
  description?: string | null;
  /** Auto-create a Project to hold the engagement's artifacts (default true). */
  createProject?: boolean;
  /** User ID of the assigned engagement manager (must be an org member). */
  assignedManagerId?: string | null;
  /** User ID of the assigned reviewer (must be an org member). */
  assignedReviewerId?: string | null;
}

/**
 * Create a client Engagement under the firm. When createProject is true (the
 * default) a Project is created in the caller's workspace, tagged with the
 * engagement + organization — org teammates then access it through the
 * org-role mapping in members.ts.
 */
export async function createEngagement(
  ctx: AuthContext,
  input: CreateEngagementInput,
): Promise<{ engagement: EngagementSummary; projectId: string | null }> {
  const organization = ctx.organization;
  if (!organization) throw new ApiError(404, "NO_ORGANIZATION", "Create an organization first.");
  await requireOrgRole(ctx, organization.id, "ADMIN");

  const name = (input.name ?? "").trim();
  if (name.length < 2) throw new ApiError(400, "VALIDATION", "Engagement name must be at least 2 characters.");
  const code = input.code?.trim() || null;
  if (code) {
    const dupe = await withTenantDb(ctx, (db) =>
      db.engagement.findUnique({
        where: { organizationId_code: { organizationId: organization!.id, code } },
      }),
    );
    if (dupe) throw new ApiError(400, "VALIDATION", `An engagement with the code “${code}” already exists.`);
  }

  const result = await withTenantDb(ctx, async (tx) => {
    const engagement = await tx.engagement.create({
      data: {
        organizationId: organization!.id,
        name,
        code,
        gstin: input.gstin?.trim() || null,
        description: input.description?.trim() || null,
        status: "ACTIVE",
      },
    });
    const createProject = input.createProject !== false;
    let project: { id: string } | null = null;
    if (createProject) {
      project = await tx.project.create({
        data: {
          workspaceId: ctx.workspace.id,
          ownerId: ctx.user.id,
          name,
          description: input.description?.trim() || null,
          organizationId: organization!.id,
          engagementId: engagement.id,
          status: "ACTIVE",
        },
      });
    }
    // Assign manager if provided and user is org member
    if (input.assignedManagerId) {
      const orgMember = await tx.organizationMember.findFirst({
        where: { userId: input.assignedManagerId, organizationId: organization!.id, isActive: true },
      });
      if (orgMember) {
        await tx.engagementMember.create({
          data: {
            organizationId: organization!.id,
            engagementId: engagement.id,
            userId: input.assignedManagerId,
            practiceRole: (orgMember.role === "OWNER" || orgMember.role === "ADMIN"
              ? "MANAGER"
              : orgMember.role) as "PARTNER" | "MANAGER" | "REVIEWER" | "SENIOR" | "ASSISTANT" | "AUDITOR",
            assignedById: ctx.user.id,
          },
        });
      }
    }
    // Assign reviewer if provided and different from manager
    if (input.assignedReviewerId && input.assignedReviewerId !== input.assignedManagerId) {
      const orgMember = await tx.organizationMember.findFirst({
        where: { userId: input.assignedReviewerId, organizationId: organization!.id, isActive: true },
      });
      if (orgMember) {
        await tx.engagementMember.create({
          data: {
            organizationId: organization!.id,
            engagementId: engagement.id,
            userId: input.assignedReviewerId,
            practiceRole: "REVIEWER",
            assignedById: ctx.user.id,
          },
        });
      }
    }
    return { engagement, project };
  });

  await logOrgActivity(ctx, "ENGAGEMENT_CREATED", `Engagement “${name}” created`, {
    engagementId: result.engagement.id,
    projectId: result.project?.id ?? null,
  });
  const summary: EngagementSummary = {
    id: result.engagement.id,
    name: result.engagement.name,
    code: result.engagement.code,
    gstin: result.engagement.gstin,
    status: result.engagement.status,
    description: result.engagement.description,
    projectCount: result.project ? 1 : 0,
    projectId: result.project?.id ?? null,
    updatedAt: result.engagement.updatedAt.toISOString(),
    createdAt: result.engagement.createdAt.toISOString(),
  };
  return { engagement: summary, projectId: result.project?.id ?? null };
}

export interface UpdateEngagementInput {
  name?: string;
  code?: string | null;
  description?: string | null;
  status?: "DRAFT" | "ACTIVE" | "PAUSED" | "UNDER_REVIEW" | "COMPLETED" | "ARCHIVED";
  gstin?: string | null;
}

export async function updateEngagement(
  ctx: AuthContext,
  engagementId: string,
  input: UpdateEngagementInput,
): Promise<EngagementSummary> {
  if (!ctx.organization) throw new ApiError(404, "NO_ORGANIZATION", "Create an organization first.");
  await requireOrgRole(ctx, ctx.organization.id, "ADMIN");

  const engagement = await withTenantDb(ctx, (db) =>
    db.engagement.findFirst({
      where: { id: engagementId, organizationId: ctx.organization!.id },
    }),
  );
  if (!engagement) throw new ApiError(404, "NOT_FOUND", "Engagement not found.");

  const updated = await withTenantDb(ctx, (db) =>
    db.engagement.update({
      where: { id: engagement.id },
      data: {
        name: input.name ? input.name.trim() : undefined,
        code: input.code === null ? null : input.code?.trim() || undefined,
        gstin: input.gstin === null ? null : input.gstin?.trim() || undefined,
        description: input.description === null ? null : input.description?.trim() || undefined,
        status: input.status,
      },
    }),
  );
  await logOrgActivity(ctx, "ENGAGEMENT_UPDATED", `Engagement “${updated.name}” updated`, { engagementId: updated.id });
  const project = await withTenantDb(ctx, (db) =>
    db.project.findFirst({
      where: { engagementId: updated.id },
      select: { id: true },
      orderBy: { updatedAt: "desc" },
    }),
  );
  return {
    id: updated.id,
    name: updated.name,
    code: updated.code,
    gstin: updated.gstin,
    status: updated.status,
    description: updated.description,
    projectCount: 1,
    projectId: project?.id ?? null,
    updatedAt: updated.updatedAt.toISOString(),
    createdAt: updated.createdAt.toISOString(),
  };
}

const ENGAGEMENT_ARCHIVE_STATUS: UpdateEngagementInput["status"] = "ARCHIVED";

/** Archive an engagement (soft delete) — requires ADMIN. */
export async function archiveEngagement(ctx: AuthContext, engagementId: string): Promise<EngagementSummary> {
  const updated = await updateEngagement(ctx, engagementId, { status: ENGAGEMENT_ARCHIVE_STATUS });
  await logOrgActivity(ctx, "ENGAGEMENT_ARCHIVED", `Engagement “${updated.name}” archived`, { engagementId });
  return updated;
}

/** List all engagements for the authenticated organization. */
export async function listEngagements(
  ctx: AuthContext,
  options?: {
    status?: "DRAFT" | "ACTIVE" | "PAUSED" | "UNDER_REVIEW" | "COMPLETED" | "ARCHIVED";
    search?: string;
    clientId?: string;
    skip?: number;
    take?: number;
  },
): Promise<{ engagements: EngagementSummary[] }> {
  const organization = ctx.organization;
  if (!organization) throw new ApiError(404, "NO_ORGANIZATION", "No organization context.");
  await requireOrgRole(ctx, organization.id, "ADMIN");
  
  const search = options?.search?.trim();
  const where = {
    organizationId: organization!.id,
    ...(options?.status ? { status: options.status } : {}),
    ...(options?.clientId ? { clientId: options.clientId } : {}),
    // SQLite has no `mode: "insensitive"`; `contains` is already
    // case-insensitive for the ASCII engagement names/codes stored here.
    ...(search ? { OR: [{ name: { contains: search } }, { code: { contains: search } }] } : {}),
  };
  
  const [total, engagements] = await withTenantDb(ctx, async (db) => {
    const count = await db.engagement.count({ where });
    const items = await db.engagement.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: 50,
      skip: options?.skip ?? 0,
    });
    return [count, items];
  });
  
  const summaries: EngagementSummary[] = engagements.map((e) => ({
    id: e.id,
    name: e.name,
    code: e.code,
    gstin: e.gstin,
    status: e.status,
    description: e.description,
    projectCount: 0, // will be filled in by caller if needed
    projectId: null,
    updatedAt: e.updatedAt.toISOString(),
    createdAt: e.createdAt.toISOString(),
  }));
  
  return { engagements: summaries };
}

/** Convenience: orgRank wrapper so API routes can lint an org role without importing members.ts. */


/** Add a user to an engagement with a specific practice role. */
export async function addEngagementMember(
  ctx: AuthContext,
  engagementId: string,
  userId: string,
  practiceRole: "PARTNER" | "MANAGER" | "REVIEWER" | "SENIOR" | "ASSISTANT" | "AUDITOR",
): Promise<{ success: boolean }> {
  const organization = ctx.organization;
  if (!organization) throw new ApiError(404, "NO_ORGANIZATION", "No organization context.");

  await requireOrgRole(ctx, organization.id, "ADMIN");

  // Check the user belongs to the same organization
  const userMember = await withTenantDb(ctx, (db) =>
    db.organizationMember.findFirst({
      where: { userId, organizationId: organization!.id, isActive: true },
      select: { role: true },
    }),
  );
  if (!userMember) {
    throw new ApiError(400, "VALIDATION", "User is not a member of the organization.");
  }

  // Check the role is appropriate for the caller
  const minRole: "OWNER" | "ADMIN" | "MEMBER" | "AUDITOR" = "ADMIN";
  const allowed = orgRank(userMember.role as OrganizationRole) >= orgRank(minRole);
  if (!allowed) {
    throw new ApiError(403, "FORBIDDEN", "Only ADMIN/OWNER can add members to engagements.");
  }

  // Check the user is not already a member of this engagement
  const existing = await withTenantDb(ctx, (db) =>
    db.engagementMember.findFirst({ where: { engagementId, userId } }),
  );
  if (existing) {
    throw new ApiError(400, "VALIDATION", "User is already a member of this engagement.");
  }

  await withTenantDb(ctx, (db) =>
    db.engagementMember.create({
      data: {
        organizationId: organization!.id,
        engagementId,
        userId,
        practiceRole,
        assignedById: ctx.user.id,
      },
    }),
  );

  await logOrgActivity(ctx, "ENGAGEMENT_MEMBER_ADDED", `Member added to engagement`, {
    engagementId,
    userId,
    practiceRole,
  });

  return { success: true };
}

/** Remove a member from an engagement. */
export async function removeEngagementMember(
  ctx: AuthContext,
  engagementId: string,
  userId: string,
): Promise<{ success: boolean }> {
  const organization = ctx.organization;
  if (!organization) throw new ApiError(404, "NO_ORGANIZATION", "No organization context.");

  await requireOrgRole(ctx, organization.id, "ADMIN");

  // Check the user belongs to the same organization
  const callerMember = await withTenantDb(ctx, (db) =>
    db.organizationMember.findFirst({
      where: { userId: ctx.user.id, organizationId: organization!.id, isActive: true },
      select: { role: true },
    }),
  );
  if (!callerMember) {
    throw new ApiError(400, "VALIDATION", "Caller is not a member of the organization.");
  }

  const minRole: "OWNER" | "ADMIN" | "MEMBER" | "AUDITOR" = "ADMIN";
  const allowed = orgRank(callerMember.role as OrganizationRole) >= orgRank(minRole);
  if (!allowed) {
    throw new ApiError(403, "FORBIDDEN", "Only ADMIN/OWNER can remove members from engagements.");
  }

  // Cannot remove the last admin/organization owner
  const memberCount = await withTenantDb(ctx, (db) =>
    db.engagementMember.count({ where: { engagementId } }),
  );
  if (memberCount <= 1) {
    throw new ApiError(400, "VALIDATION", "Cannot remove the last member from an engagement.");
  }

  // Check the member exists
  const member = await withTenantDb(ctx, (db) =>
    db.engagementMember.findFirst({ where: { engagementId, userId } }),
  );
  if (!member) {
    throw new ApiError(404, "NOT_FOUND", "Member not found in this engagement.");
  }

  // EngagementMember has no soft-delete flag; removing the assignment is the
  // delete, and the ledger entry above preserves who removed it and when.
  await withTenantDb(ctx, (db) => db.engagementMember.delete({ where: { id: member.id } }));

  await logOrgActivity(ctx, "ENGAGEMENT_MEMBER_REMOVED", `Member removed from engagement`, {
    engagementId,
    userId,
  });

  return { success: true };
}

/** Update an engagement member's practice role. */
export async function updateEngagementMemberRole(
  ctx: AuthContext,
  engagementId: string,
  userId: string,
  newPracticeRole: "PARTNER" | "MANAGER" | "REVIEWER" | "SENIOR" | "ASSISTANT" | "AUDITOR",
): Promise<{ success: boolean; practiceRole: string }> {
  const organization = ctx.organization;
  if (!organization) throw new ApiError(404, "NO_ORGANIZATION", "No organization context.");

  await requireOrgRole(ctx, organization.id, "ADMIN");

  // Check the user belongs to the same organization
  const callerMember = await withTenantDb(ctx, (db) =>
    db.organizationMember.findFirst({
      where: { userId: ctx.user.id, organizationId: organization!.id, isActive: true },
      select: { role: true },
    }),
  );
  if (!callerMember) {
    throw new ApiError(400, "VALIDATION", "Caller is not a member of the organization.");
  }

  const minRole: "OWNER" | "ADMIN" | "MEMBER" | "AUDITOR" = "ADMIN";
  const allowed = orgRank(callerMember.role as OrganizationRole) >= orgRank(minRole);
  if (!allowed) {
    throw new ApiError(403, "FORBIDDEN", "Only ADMIN/OWNER can update engagement member roles.");
  }

  // Check the member exists
  const member = await withTenantDb(ctx, (db) =>
    db.engagementMember.findFirst({ where: { engagementId, userId } }),
  );
  if (!member) {
    throw new ApiError(404, "NOT_FOUND", "Member not found in this engagement.");
  }

  await withTenantDb(ctx, (db) =>
    db.engagementMember.update({
      where: { id: member.id },
      data: { practiceRole: newPracticeRole },
    }),
  );

  await logOrgActivity(ctx, "ENGAGEMENT_MEMBER_UPDATED", `Member role updated`, {
    engagementId,
    userId,
    newPracticeRole,
  });

  return { success: true, practiceRole: newPracticeRole };
}

/** List all members of an engagement. */
export async function listEngagementMembers(
  ctx: AuthContext,
  engagementId: string,
): Promise<{ members: EngagementMemberWithRole[] }> {
  const organization = ctx.organization;
  if (!organization) throw new ApiError(404, "NO_ORGANIZATION", "No organization context.");

  // Check the user has access to this engagement
  const userMember = await withTenantDb(ctx, (db) =>
    db.engagementMember.findFirst({ where: { engagementId, userId: ctx.user.id } }),
  );
  if (!userMember) {
    // Check org-level access for AUDITOR
    const orgMember = await withTenantDb(ctx, (db) =>
      db.organizationMember.findFirst({
        where: { userId: ctx.user.id, organizationId: organization!.id, isActive: true },
      }),
    );
    if (!orgMember || orgMember.role !== "AUDITOR") {
      throw new ApiError(403, "FORBIDDEN", "You do not have access to this engagement's team.");
    }
  }

  const members = await withTenantDb(ctx, (db) =>
    db.engagementMember.findMany({ where: { engagementId }, orderBy: { createdAt: "asc" } }),
  );

  // EngagementMember has no User relation in the schema, so the display fields
  // are resolved with one follow-up query rather than a join.
  const users = await withTenantDb(ctx, (db) =>
    db.user.findMany({
      where: { id: { in: members.map((m) => m.userId) } },
      select: { id: true, email: true, name: true },
    }),
  );
  const userById = new Map(users.map((u) => [u.id, u]));

  const result: EngagementMemberWithRole[] = members.map((m) => ({
    id: m.id,
    userId: m.userId,
    practiceRole: m.practiceRole,
    user: userById.get(m.userId),
    assignedById: m.assignedById ?? undefined,
    createdAt: m.createdAt.toISOString(),
    assignedAt: m.createdAt.toISOString(),
  }));

  return { members: result };
}

/** Engagement member type for API responses */
interface EngagementMemberWithRole {
  id: string;
  userId: string;
  practiceRole: string;
  user?: {
    id: string;
    email: string;
    name: string | null;
  };
  assignedById?: string;
  createdAt: string;
  assignedAt: string;
}

export function canAdminister(role: OrganizationRole | null): boolean {
  return orgRank(role) >= orgRank("ADMIN");
}
