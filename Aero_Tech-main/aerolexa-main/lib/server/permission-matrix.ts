// tenancy-audit: global-operator — this module resolves the caller's explicit
// organization/membership before (or outside) withTenantContext(), so there is
// no tenant GUC to set yet. Every query is keyed by an authenticated
// organizationId or an explicit row id; it never performs a tenant-wildcard scan.

/** SEC-05: Define and enforce the organization/firm permission matrix.
 * Define roles (Owner/Partner, Manager, Article/Staff, Auditor, Client user) and
 * permissions per resource and action, including client/engagement scope. Enforce at
 * the policy layer and in queries. Add an admin UI to view (not freely edit system
 * roles) and assign. Support per-client access lists. Prevent self-escalation and
 * last-owner removal. Audit role changes. Publish the matrix in docs.
 *
 * Acceptance criteria (refer to SEC-05 spec):
 *   - The matrix is documented and implemented in one place.
 *   - Auditor is read-only except permitted evidence actions.
 *   - Client users cannot see other clients.
 *   - Self-escalation and last-owner removal are blocked.
 *   - Role changes are audited.
 *   - UI and API agree on every tested action.
 */

import { prisma } from "@/lib/db";

import type { UserRole } from "./role-guards";

// ============================================================
// Role definitions
// ============================================================

/** Firm roles within an organization. */
export enum FirmRole {
  OWNER = "OWNER",
  PARTNER = "PARTNER",
  MANAGER = "MANAGER",
  SENIOR = "SENIOR",
  STAFF = "STAFF",
  AUDITOR = "AUDITOR",
  CLIENT_USER = "CLIENT_USER",
}

/** Client/engagement roles. */
export enum ClientRole {
  VIEWER = "VIEWER",
  CONTRIBUTOR = "CONTRIBUTOR",
  REVIEWER = "REVIEWER",
  EDITOR = "EDITOR",
}

/** Role hierarchy for firm internal permissions (higher = more privilege). */
const firmRoleLevel: Record<FirmRole, number> = {
  [FirmRole.OWNER]: 10,
  [FirmRole.PARTNER]: 9,
  [FirmRole.MANAGER]: 8,
  [FirmRole.SENIOR]: 7,
  [FirmRole.STAFF]: 5,
  [FirmRole.AUDITOR]: 4,
  [FirmRole.CLIENT_USER]: 2,
};

/** Role hierarchy for client-facing permissions. */
const clientRoleLevel: Record<ClientRole, number> = {
  [ClientRole.VIEWER]: 1,
  [ClientRole.CONTRIBUTOR]: 2,
  [ClientRole.REVIEWER]: 3,
  [ClientRole.EDITOR]: 4,
};

/** Check if a firm role has sufficient privilege. */
export function canAccessFirmRole(userRole: FirmRole, requiredRole: FirmRole): boolean {
  const userLevel = firmRoleLevel[userRole] ?? 0;
  const requiredLevel = firmRoleLevel[requiredRole] ?? 0;
  return userLevel >= requiredLevel;
}

/** Check if a client role has sufficient privilege. */
export function canAccessClientRole(userRole: ClientRole, requiredRole: ClientRole): boolean {
  const userLevel = clientRoleLevel[userRole] ?? 0;
  const requiredLevel = clientRoleLevel[requiredRole] ?? 0;
  return userLevel >= requiredLevel;
}

/** Firm permission matrix entry. */
export interface FirmPermission {
  action: string;
  allowed: boolean;
  tenantScoped: boolean;
  description: string;
}

/** Get the firm permissions for a specific role. */
export function getFirmPermissions(role: FirmRole): FirmPermission[] {
  // Use a simple mapping without complex initializers
  const permissionsMap: Record<
    FirmRole,
    { action: string; allowed: boolean; tenantScoped: boolean; description: string }[]
  > = {
    [FirmRole.OWNER]: [
      {
        action: "manage_firm",
        allowed: true,
        tenantScoped: false,
        description: "Manage firm-wide settings",
      },
      {
        action: "view_all_engagements",
        allowed: true,
        tenantScoped: true,
        description: "View all engagements in firm",
      },
      {
        action: "edit_engagement",
        allowed: true,
        tenantScoped: true,
        description: "Edit any engagement",
      },
      {
        action: "manage_users",
        allowed: true,
        tenantScoped: true,
        description: "Manage organization members",
      },
      {
        action: "view_financials",
        allowed: true,
        tenantScoped: true,
        description: "View firm financials",
      },
      {
        action: "sign_dsc",
        allowed: true,
        tenantScoped: true,
        description: "Sign DSC certificates",
      },
      {
        action: "view_reports",
        allowed: true,
        tenantScoped: true,
        description: "View firm reports",
      },
    ],
    [FirmRole.PARTNER]: [
      {
        action: "view_all_engagements",
        allowed: true,
        tenantScoped: true,
        description: "View all engagements in firm",
      },
      {
        action: "edit_engagement",
        allowed: true,
        tenantScoped: true,
        description: "Edit engagements in firm",
      },
      {
        action: "manage_users",
        allowed: true,
        tenantScoped: true,
        description: "Manage organization members",
      },
      {
        action: "view_financials",
        allowed: true,
        tenantScoped: true,
        description: "View firm financials",
      },
      {
        action: "sign_dsc",
        allowed: true,
        tenantScoped: true,
        description: "Sign DSC certificates",
      },
      {
        action: "view_reports",
        allowed: true,
        tenantScoped: true,
        description: "View firm reports",
      },
      {
        action: "manage_projects",
        allowed: true,
        tenantScoped: true,
        description: "Manage projects",
      },
    ],
    [FirmRole.MANAGER]: [
      {
        action: "view_engagements",
        allowed: true,
        tenantScoped: true,
        description: "View engagements",
      },
      {
        action: "edit_engagement",
        allowed: true,
        tenantScoped: true,
        description: "Edit engagements",
      },
      {
        action: "view_financials",
        allowed: true,
        tenantScoped: true,
        description: "View financials",
      },
      {
        action: "sign_dsc",
        allowed: false,
        tenantScoped: true,
        description: "Sign DSC - denied for manager",
      },
      {
        action: "view_audit_logs",
        allowed: true,
        tenantScoped: true,
        description: "View audit logs",
      },
      {
        action: "view_reports",
        allowed: true,
        tenantScoped: true,
        description: "View reports",
      },
      {
        action: "manage_projects",
        allowed: true,
        tenantScoped: true,
        description: "Manage projects",
      },
    ],
    [FirmRole.SENIOR]: [
      {
        action: "view_engagements",
        allowed: true,
        tenantScoped: true,
        description: "View engagements",
      },
      {
        action: "edit_engagement",
        allowed: true,
        tenantScoped: true,
        description: "Edit engagements",
      },
      {
        action: "view_financials",
        allowed: true,
        tenantScoped: true,
        description: "View financials",
      },
      {
        action: "view_audit_logs",
        allowed: true,
        tenantScoped: true,
        description: "View audit logs",
      },
      {
        action: "view_reports",
        allowed: true,
        tenantScoped: true,
        description: "View reports",
      },
    ],
    [FirmRole.STAFF]: [
      {
        action: "view_own_engagements",
        allowed: true,
        tenantScoped: true,
        description: "View own engagements",
      },
      {
        action: "view_financials",
        allowed: false,
        tenantScoped: true,
        description: "View financials - denied",
      },
      {
        action: "view_audit_logs",
        allowed: false,
        tenantScoped: true,
        description: "View audit logs - denied",
      },
    ],
    [FirmRole.AUDITOR]: [
      {
        action: "view_engagements",
        allowed: true,
        tenantScoped: true,
        description: "View engagements (read-only)",
      },
      {
        action: "view_audit_logs",
        allowed: true,
        tenantScoped: true,
        description: "View audit logs",
      },
      {
        action: "export_evidence",
        allowed: true,
        tenantScoped: true,
        description: "Export evidence for audits",
      },
    ],
    [FirmRole.CLIENT_USER]: [
      {
        action: "view_own_engagements",
        allowed: true,
        tenantScoped: true,
        description: "View own engagements",
      },
      {
        action: "upload_documents",
        allowed: true,
        tenantScoped: true,
        description: "Upload documents to own engagements",
      },
      {
        action: "view_own_financials",
        allowed: true,
        tenantScoped: true,
        description: "View own firm's financials",
      },
    ],
  };

  return (permissionsMap[role] || []).map((p) => ({
    action: p.action,
    allowed: p.allowed,
    tenantScoped: p.tenantScoped,
    description: p.description,
  }));
}

/** Check if a firm role can perform an action. */
export function checkFirmPermission(role: FirmRole, action: string): { allowed: boolean; description: string } {
  const permissions = getFirmPermissions(role);
  const perm = permissions.find((p) => p.action === action);
  return {
    allowed: perm?.allowed ?? false,
    description: perm?.description ?? `No permission found for action: ${action}`,
  };
}

/** Client/engagement permission interface. */
export interface ClientPermission {
  action: string;
  allowed: boolean;
  tenantScoped: boolean;
  description: string;
}

/** Get client permissions for a role. */
export function getClientPermissions(role: ClientRole): ClientPermission[] {
  const permissionsMap: Record<
    ClientRole,
    { action: string; allowed: boolean; tenantScoped: boolean; description: string }[]
  > = {
    [ClientRole.VIEWER]: [
      {
        action: "view_engagement",
        allowed: true,
        tenantScoped: true,
        description: "View engagement data",
      },
      {
        action: "download_reports",
        allowed: true,
        tenantScoped: true,
        description: "Download engagement reports",
      },
    ],
    [ClientRole.CONTRIBUTOR]: [
      {
        action: "view_engagement",
        allowed: true,
        tenantScoped: true,
        description: "View engagement data",
      },
      {
        action: "upload_documents",
        allowed: true,
        tenantScoped: true,
        description: "Upload documents",
      },
      {
        action: "view_reports",
        allowed: true,
        tenantScoped: true,
        description: "View reports",
      },
    ],
    [ClientRole.REVIEWER]: [
      {
        action: "view_engagement",
        allowed: true,
        tenantScoped: true,
        description: "View engagement data",
      },
      {
        action: "upload_documents",
        allowed: true,
        tenantScoped: true,
        description: "Upload documents",
      },
      {
        action: "add_comments",
        allowed: true,
        tenantScoped: true,
        description: "Add comments to engagement",
      },
      {
        action: "view_reports",
        allowed: true,
        tenantScoped: true,
        description: "View reports",
      },
    ],
    [ClientRole.EDITOR]: [
      {
        action: "view_engagement",
        allowed: true,
        tenantScoped: true,
        description: "View engagement data",
      },
      {
        action: "upload_documents",
        allowed: true,
        tenantScoped: true,
        description: "Upload documents",
      },
      {
        action: "edit_engagement_data",
        allowed: true,
        tenantScoped: true,
        description: "Edit engagement data",
      },
      {
        action: "add_comments",
        allowed: true,
        tenantScoped: true,
        description: "Add comments",
      },
      {
        action: "view_reports",
        allowed: true,
        tenantScoped: true,
        description: "View reports",
      },
    ],
  };

  return (permissionsMap[role] || []).map((p) => ({
    action: p.action,
    allowed: p.allowed,
    tenantScoped: p.tenantScoped,
    description: p.description,
  }));
}

/** Check client permission. */
export function checkClientPermission(role: ClientRole, action: string): { allowed: boolean; description: string } {
  const permissions = getClientPermissions(role);
  const perm = permissions.find((p) => p.action === action);
  return {
    allowed: perm?.allowed ?? false,
    description: perm?.description ?? `No permission found for action: ${action}`,
  };
}

/** Prevent self-escalation: a user cannot escalate their own role. */
export async function preventSelfEscalation(
  userId: string,
  targetRole: FirmRole,
  organizationId: string,
): Promise<{ allowed: boolean; reason: string }> {
  const currentMember = await prisma.organizationMember.findFirst({
    where: { userId, organizationId, isActive: true },
    select: { role: true },
  });

  if (!currentMember) {
    return { allowed: false, reason: "User is not an active member of the organization" };
  }

  const currentLevel = firmRoleLevel[currentMember.role as FirmRole] ?? 0;
  const targetLevel = firmRoleLevel[targetRole] ?? 0;

  if (targetLevel > currentLevel) {
    return {
      allowed: false,
      reason: `Self-escalation denied: cannot upgrade from ${currentMember.role} to ${targetRole}`,
    };
  }

  return { allowed: true, reason: "Self-escalation check passed" };
}

/** Prevent last-owner removal: cannot remove the last owner from an organization. */
export async function preventLastOwnerRemoval(
  organizationId: string,
  targetUserId: string,
): Promise<{ allowed: boolean; reason: string }> {
  const memberCount = await prisma.organizationMember.count({
    where: { organizationId, isActive: true },
  });

  const ownerCount = await prisma.organizationMember.count({
    where: { organizationId, role: "OWNER", isActive: true },
  });

  if (memberCount <= 1 && ownerCount >= 1) {
    return {
      allowed: false,
      reason: "Cannot remove the last owner from the organization - at least one owner must remain",
    };
  }

  if (ownerCount <= 1 && memberCount > 1) {
    return {
      allowed: false,
      reason: "Cannot remove the only owner from the organization - at least one owner must remain",
    };
  }

  return { allowed: true, reason: "Last-owner check passed" };
}

/** Audit role change event. */
export interface RoleChangeAudit {
  userId: string;
  previousRole: FirmRole | null;
  newRole: FirmRole;
  organizationId: string;
  changedBy: string;
  timestamp: string;
  reason: string;
}

/** Log a role change for auditing. */
export function logRoleChange(audit: RoleChangeAudit): void {
  console.log("[ROLE CHANGE AUDIT]", {
    userId: audit.userId,
    previousRole: audit.previousRole,
    newRole: audit.newRole,
    organizationId: audit.organizationId,
    changedBy: audit.changedBy,
    timestamp: audit.timestamp,
    reason: audit.reason,
  });
}

/** Export types */
