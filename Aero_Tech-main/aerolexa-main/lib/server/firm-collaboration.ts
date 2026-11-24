/**
 * Firm collaboration — multi-partner hierarchy over the real membership model.
 *
 * A firm is an `Organization`; its people are `OrganizationMember` rows with one
 * of OWNER | ADMIN | MEMBER | AUDITOR. This module is the single source of
 * truth for what each role may do and who may manage whom, so the API and UI
 * cannot invent their own rules.
 *
 * The previous implementation kept firms and sub-accounts in process memory,
 * which meant a restart erased the firm. Nothing here stores state: every
 * read goes through `OrganizationMember`, and role changes go through
 * `updateOrganizationMember` (which enforces the protected-owner rule).
 */

import { ApiError, type AuthContext } from "@/lib/auth/guard";
import { listOrganizationMembers, type OrgMemberWithRole } from "@/lib/server/members";
import type { OrganizationRole } from "@/lib/types";

export type FirmPermission =
  | "manage-firm"
  | "manage-members"
  | "view-engagements"
  | "create-engagements"
  | "approve-signoff"
  | "export-reports"
  | "billing";

export const FIRM_PERMISSIONS: readonly FirmPermission[] = [
  "manage-firm",
  "manage-members",
  "view-engagements",
  "create-engagements",
  "approve-signoff",
  "export-reports",
  "billing",
];

/**
 * Role → permission matrix.
 *
 * OWNER is the billing partner and holds everything. ADMIN runs the firm day to
 * day but cannot see or change billing. MEMBER prepares work and can create
 * engagements. AUDITOR is read-only by design — the statutory auditor must not
 * be able to change the records they audit.
 */
export const FIRM_ROLE_PERMISSIONS: Record<OrganizationRole, FirmPermission[]> = {
  OWNER: [...FIRM_PERMISSIONS],
  ADMIN: [
    "manage-firm",
    "manage-members",
    "view-engagements",
    "create-engagements",
    "approve-signoff",
    "export-reports",
  ],
  MEMBER: ["view-engagements", "create-engagements", "export-reports"],
  AUDITOR: ["view-engagements", "export-reports"],
};

/** Ascending authority. Used for "can this role manage that role" checks. */
const ROLE_ORDER: OrganizationRole[] = ["AUDITOR", "MEMBER", "ADMIN", "OWNER"];

export function roleRank(role: OrganizationRole | null): number {
  if (!role) return 0;
  const index = ROLE_ORDER.indexOf(role);
  return index < 0 ? 0 : index + 1;
}

export function permissionsForRole(role: OrganizationRole | null): FirmPermission[] {
  return role ? [...FIRM_ROLE_PERMISSIONS[role]] : [];
}

export function hasPermission(role: OrganizationRole | null, permission: FirmPermission): boolean {
  return permissionsForRole(role).includes(permission);
}

/**
 * A role may manage another only when it is strictly senior and at least ADMIN.
 * The OWNER row itself is additionally protected by the organization service.
 */
export function canManageMember(actor: OrganizationRole | null, target: OrganizationRole | null): boolean {
  return roleRank(actor) >= roleRank("ADMIN") && roleRank(actor) > roleRank(target);
}

export interface FirmMemberSummary extends OrgMemberWithRole {
  permissions: FirmPermission[];
  /** True when the signed-in user may change this member's role. */
  manageable: boolean;
}

export interface FirmOverview {
  organization: { id: string; name: string; gstin: string | null };
  role: OrganizationRole | null;
  permissions: FirmPermission[];
  members: FirmMemberSummary[];
  hierarchy: OrganizationRole[];
  canManageMembers: boolean;
  counts: { partners: number; admins: number; members: number; auditors: number };
  generatedAt: string;
}

function countByRole(members: OrgMemberWithRole[]) {
  return {
    partners: members.filter((member) => member.role === "OWNER").length,
    admins: members.filter((member) => member.role === "ADMIN").length,
    members: members.filter((member) => member.role === "MEMBER").length,
    auditors: members.filter((member) => member.role === "AUDITOR").length,
  };
}

/**
 * Firm roster + effective permissions for the signed-in user.
 *
 * A user without `manage-members` sees only their own row: AUDITOR and MEMBER
 * roles do not need the firm's contact list to do their work, and not exposing
 * it keeps the read surface minimal.
 */
export async function getFirmOverview(ctx: AuthContext): Promise<FirmOverview> {
  const organization = ctx.organization;
  if (!organization) {
    throw new ApiError(404, "NO_ORGANIZATION", "Create an organization first.");
  }

  const role = (ctx.organizationRole as OrganizationRole | null) ?? null;
  const canManageMembers = hasPermission(role, "manage-members");

  let roster: OrgMemberWithRole[];
  if (canManageMembers) {
    roster = await listOrganizationMembers(ctx, organization);
  } else {
    roster = [
      {
        userId: ctx.user.id,
        name: ctx.user.name,
        email: ctx.user.email,
        role: role ?? "MEMBER",
        isOwner: role === "OWNER",
        addedAt: null,
      },
    ];
  }

  const members: FirmMemberSummary[] = roster.map((member) => ({
    ...member,
    permissions: permissionsForRole(member.role),
    manageable: member.userId !== ctx.user.id && canManageMember(role, member.role),
  }));

  return {
    organization: { id: organization.id, name: organization.name, gstin: organization.gstin ?? null },
    role,
    permissions: permissionsForRole(role),
    members,
    hierarchy: [...ROLE_ORDER].reverse(),
    canManageMembers,
    counts: countByRole(roster),
    generatedAt: new Date().toISOString(),
  };
}

/** Permission guard for routes that act on the firm itself. */
export function requireFirmPermission(role: OrganizationRole | null, permission: FirmPermission): void {
  if (!hasPermission(role, permission)) {
    throw new ApiError(403, "FORBIDDEN", `Your role does not include “${permission}”.`);
  }
}
