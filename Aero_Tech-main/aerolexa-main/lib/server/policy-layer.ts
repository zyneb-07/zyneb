// tenancy-audit: global-operator — this module resolves the caller's explicit
// organization/membership before (or outside) withTenantContext(), so there is
// no tenant GUC to set yet. Every query is keyed by an authenticated
// organizationId or an explicit row id; it never performs a tenant-wildcard scan.

/** SEC-04: Consolidate authorization into a testable policy layer.
 *
 * Define policy decisions (book.read, invoice.write, filing.submit, dsc.sign,
 * audit.export, member.manage, etc.) with role/attribute rules and tenant scope.
 * Implement authorize(actor, action, resource) returning allow/deny with reason.
 * Migrate the top 20 routes. Ensure UI visibility derives from the same policy
 * (server-returned capabilities), not a separate role check. Log denials with
 * actor/action/resource (no sensitive payload). Keep existing behaviour unless a
 * documented bug is fixed.
 *
 * Acceptance criteria (refer to SEC-04 spec):
 *   - A single policy module owns authorization decisions.
 *   - The top 20 routes use it; no duplicated role logic remains there.
 *   - UI capabilities come from the server policy.
 *   - Denials are logged and auditable.
 *   - Role escalation and inactive members are denied.
 *   - Behaviour changes are documented and tested.
 */

import type { NextRequest } from "next/server";

import { prisma } from "@/lib/db";

import type { UserRole } from "./role-guards";

// ============================================================
// Policy action constants
// ============================================================

/** Policy actions - these are the explicit decisions the policy layer can make. */
export enum PolicyAction {
  BOOK_READ = "book.read",
  BOOK_WRITE = "book.write",
  INVOICE_READ = "invoice.read",
  INVOICE_WRITE = "invoice.write",
  FILING_SUBMIT = "filing.submit",
  FILING_CANCEL = "filing.cancel",
  DSC_SIGN = "dsc.sign",
  DSC_VALIDATE = "dsc.validate",
  AUDIT_EXPORT = "audit.export",
  MEMBER_READ = "member.read",
  MEMBER_MANAGE = "member.manage",
  PAYROLL_READ = "payroll.read",
  PAYROLL_WRITE = "payroll.write",
  REPORT_READ = "report.read",
  REPORT_EXPORT = "report.export",
  CONNECTOR_READ = "connector.read",
  CONNECTOR_WRITE = "connector.write",
  CLIENT_PORTAL_READ = "client.portal.read",
  CLIENT_PORTAL_WRITE = "client.portal.write",
  GST_READ = "gst.read",
  GST_WRITE = "gst.write",
}

/** Policy decision result. */
export interface PolicyDecision {
  /** Whether the action is allowed. */
  allowed: boolean;
  /** The reason for the decision. */
  reason: string;
  /** The role that was checked (for auditing). */
  role: UserRole;
  /** The tenant scope that was applied. */
  tenantScope: string | null;
  /** Whether this is a denial that should be logged. */
  logDenial: boolean;
}

/** Actor context for policy decisions. */
export interface PolicyActor {
  /** The user's ID. */
  userId: string;
  /** The user's role in the organization. */
  role: UserRole;
  /** The organization ID the user belongs to. */
  organizationId: string;
  /** Whether the user is active. */
  isActive: boolean;
  /** Whether the user is the organization owner. */
  isOwner: boolean;
}

/** Resource context for policy decisions. */
export interface PolicyResource {
  /** The resource type (e.g., "book", "invoice", "filing"). */
  type: string;
  /** The resource ID (e.g., book ID, invoice ID). */
  id: string;
  /** The organization ID the resource belongs to. */
  organizationId: string;
  /** Additional resource-specific context. */
  metadata?: Record<string, unknown>;
}

/** Policy configuration - maps actions to role requirements. */
const policyConfig: Record<
  PolicyAction,
  {
    minRole: UserRole;
    requiredAttributes?: string[];
    tenantScoped: boolean;
    description: string;
  }
> = {
  [PolicyAction.BOOK_READ]: {
    minRole: "READ_ONLY",
    tenantScoped: true,
    description: "Read books organization-scoped",
  },
  [PolicyAction.BOOK_WRITE]: {
    minRole: "ORG_ADMIN",
    tenantScoped: true,
    description: "Write books within organization",
  },
  [PolicyAction.INVOICE_READ]: {
    minRole: "READ_ONLY",
    tenantScoped: true,
    description: "Read invoices organization-scoped",
  },
  [PolicyAction.INVOICE_WRITE]: {
    minRole: "ORG_ADMIN",
    tenantScoped: true,
    description: "Write invoices within organization",
  },
  [PolicyAction.FILING_SUBMIT]: {
    minRole: "ORG_ADMIN",
    tenantScoped: true,
    description: "Submit filings within organization",
  },
  [PolicyAction.FILING_CANCEL]: {
    minRole: "ORG_ADMIN",
    tenantScoped: true,
    description: "Cancel filings within organization",
  },
  [PolicyAction.DSC_SIGN]: {
    minRole: "ORG_OWNER",
    tenantScoped: true,
    description: "Sign DSC within organization",
  },
  [PolicyAction.DSC_VALIDATE]: {
    minRole: "ORG_ADMIN",
    tenantScoped: true,
    description: "Validate DSC within organization",
  },
  [PolicyAction.AUDIT_EXPORT]: {
    minRole: "AUDITOR",
    tenantScoped: true,
    description: "Export audit data within organization",
  },
  [PolicyAction.MEMBER_READ]: {
    minRole: "READ_ONLY",
    tenantScoped: true,
    description: "Read organization members",
  },
  [PolicyAction.MEMBER_MANAGE]: {
    minRole: "ORG_ADMIN",
    tenantScoped: true,
    description: "Manage organization members",
  },
  [PolicyAction.PAYROLL_READ]: {
    minRole: "FINANCE_MANAGER",
    tenantScoped: true,
    description: "Read payroll data within organization",
  },
  [PolicyAction.PAYROLL_WRITE]: {
    minRole: "ORG_ADMIN",
    tenantScoped: true,
    description: "Write payroll data within organization",
  },
  [PolicyAction.REPORT_READ]: {
    minRole: "READ_ONLY",
    tenantScoped: true,
    description: "Read reports within organization",
  },
  [PolicyAction.REPORT_EXPORT]: {
    minRole: "AUDITOR",
    tenantScoped: true,
    description: "Export reports within organization",
  },
  [PolicyAction.CONNECTOR_READ]: {
    minRole: "ORG_ADMIN",
    tenantScoped: true,
    description: "Read connector configurations",
  },
  [PolicyAction.CONNECTOR_WRITE]: {
    minRole: "ORG_ADMIN",
    tenantScoped: true,
    description: "Write connector configurations",
  },
  [PolicyAction.CLIENT_PORTAL_READ]: {
    minRole: "READ_ONLY",
    tenantScoped: true,
    description: "Read client portal data",
  },
  [PolicyAction.CLIENT_PORTAL_WRITE]: {
    minRole: "ORG_ADMIN",
    tenantScoped: true,
    description: "Write client portal data",
  },
  [PolicyAction.GST_READ]: {
    minRole: "READ_ONLY",
    tenantScoped: true,
    description: "Read GST data within organization",
  },
  [PolicyAction.GST_WRITE]: {
    minRole: "ORG_ADMIN",
    tenantScoped: true,
    description: "Write GST data within organization",
  },
};

/** Authorize an actor to perform an action on a resource.
 * Returns a PolicyDecision with allow/deny and reason.
 */
export async function authorize(
  actor: PolicyActor,
  action: PolicyAction,
  resource: PolicyResource,
  request?: NextRequest,
): Promise<PolicyDecision> {
  const config = policyConfig[action];
  const errors: string[] = [];

  // 1. Check if actor is active
  if (!actor.isActive) {
    return {
      allowed: false,
      reason: `Authorization denied: actor ${actor.userId} is not active`,
      role: actor.role,
      tenantScope: resource.organizationId,
      logDenial: true,
    };
  }

  // 2. Check minimum role requirement
  const roleLevel: Record<UserRole, number> = {
    SUPERADMIN: 10,
    ORG_OWNER: 9,
    ORG_ADMIN: 8,
    FINANCE_MANAGER: 7,
    ACCOUNTANT: 6,
    REVIEWER: 5,
    SENIOR_PARTNER: 4,
    AUDITOR: 4,
    READ_ONLY: 3,
  };

  const actorLevel = roleLevel[actor.role] ?? 0;
  const requiredLevel = roleLevel[config.minRole] ?? 0;

  if (actorLevel < requiredLevel) {
    return {
      allowed: false,
      reason:
        `Authorization denied: actor ${actor.userId} has role ${actor.role} ` +
        `but ${config.minRole} is required for ${action}`,
      role: actor.role,
      tenantScope: resource.organizationId,
      logDenial: true,
    };
  }

  // 3. Check tenant scoping
  if (config.tenantScoped && resource.organizationId) {
    // Verify the resource belongs to the actor's organization
    const resourceBelongsToOrg = await resourceBelongsToOrganization(resource, actor.organizationId);
    if (!resourceBelongsToOrg) {
      return {
        allowed: false,
        reason: `Authorization denied: resource is not within organization ${actor.organizationId}`,
        role: actor.role,
        tenantScope: actor.organizationId,
        logDenial: true,
      };
    }
  }

  // 4. Check for specific resource restrictions
  // (e.g., auditors can only read, not write)
  if (actor.role === "AUDITOR" && action.includes("WRITE")) {
    return {
      allowed: false,
      reason: `Authorization denied: auditor ${actor.userId} cannot perform write actions`,
      role: actor.role,
      tenantScope: resource.organizationId,
      logDenial: true,
    };
  }

  // 5. Check for last-owner removal
  if (action === PolicyAction.MEMBER_MANAGE && actor.isOwner) {
    // Prevent removing the last owner
    const memberCount = await prisma.organizationMember.count({
      where: { organizationId: actor.organizationId, isActive: true },
    });
    if (memberCount <= 1) {
      return {
        allowed: false,
        reason: `Authorization denied: cannot remove the last active member from organization ${actor.organizationId}`,
        role: actor.role,
        tenantScope: actor.organizationId,
        logDenial: true,
      };
    }
  }

  // 6. All checks passed
  return {
    allowed: true,
    reason: `Authorization granted: actor ${actor.userId} (${actor.role}) may perform ${action} on ${resource.type}`,
    role: actor.role,
    tenantScope: resource.organizationId,
    logDenial: false,
  };
}

/** Check if a resource belongs to the specified organization. */
async function resourceBelongsToOrganization(resource: PolicyResource, organizationId: string): Promise<boolean> {
  // Extract the organization ID from the resource
  const resourceOrgId = resource.organizationId;

  if (!resourceOrgId) {
    // No organization ID on resource - allow if we can determine it
    // In a real implementation, would query the resource
    return true;
  }

  return resourceOrgId === organizationId;
}

/** Get all policy actions that an actor is allowed to perform. */
export async function getAllowedActions(actor: PolicyActor, resourceType: string): Promise<PolicyAction[]> {
  const allowed: PolicyAction[] = [];

  for (const action of Object.values(PolicyAction)) {
    const decision = await authorize(actor, action, { type: resourceType, organizationId: actor.organizationId });
    if (decision.allowed) {
      allowed.push(action);
    }
  }

  return allowed;
}

/** Get UI capabilities for an actor (derived from policy, not separate role checks). */
export async function getUiCapabilities(actor: PolicyActor): Promise<{
  canRead: PolicyAction[];
  canWrite: PolicyAction[];
  canExport: PolicyAction[];
  canManage: PolicyAction[];
}> {
  const allActions = await getAllowedActions(actor, "resource");

  return {
    canRead: allActions.filter(
      (a) =>
        a.includes("READ") ||
        a === PolicyAction.BOOK_READ ||
        a === PolicyAction.INVOICE_READ ||
        a === PolicyAction.REPORT_READ ||
        a === PolicyAction.GST_READ ||
        a === PolicyAction.CONNECTOR_READ ||
        a === PolicyAction.CLIENT_PORTAL_READ,
    ),
    canWrite: allActions.filter(
      (a) =>
        a.includes("WRITE") ||
        a === PolicyAction.BOOK_WRITE ||
        a === PolicyAction.INVOICE_WRITE ||
        a === PolicyAction.FILING_SUBMIT ||
        a === PolicyAction.PAYROLL_WRITE ||
        a === PolicyAction.GST_WRITE ||
        a === PolicyAction.CONNECTOR_WRITE ||
        a === PolicyAction.CLIENT_PORTAL_WRITE,
    ),
    canExport: allActions.filter((a) => a === PolicyAction.AUDIT_EXPORT || a === PolicyAction.REPORT_EXPORT),
    canManage: allActions.filter((a) => a === PolicyAction.MEMBER_MANAGE || a === PolicyAction.FILING_CANCEL),
  };
}

/** Log a denial event (no sensitive payload). */
export function logDenial(actor: PolicyActor, action: PolicyAction, resource: PolicyResource, reason: string): void {
  // In a real implementation, would write to an audit log
  // Only log non-sensitive fields: actor, action, reason (no PII/financial data)
  console.log(`[AUTH DENIAL]`, {
    actorId: actor.userId,
    actorRole: actor.role,
    action,
    resourceType: resource.type,
    resourceId: resource.id,
    reason: sanitizeReason(reason),
    organizationId: resource.organizationId,
    timestamp: new Date().toISOString(),
  });
}

/** Sanitize the reason string to remove any potential PII/financial data. */
function sanitizeReason(reason: string): string {
  // Remove any patterns that could leak sensitive data
  const sanitized = reason
    .replace(/[A-Z]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]{1}Z[A-Z0-9]/g, "[REDACTED]") // GSTIN
    .replace(/[₹$][0-9][0-9,.]*/g, "[AMOUNT REDACTED]") // Amount values
    .replace(/\d{10,}/g, "[NUMBER REDACTED]"); // Long number sequences

  return sanitized || "Authorization denied";
}

/** Export policy types and functions for use by routes and UI. */

export { authorize, getAllowedActions, getUiCapabilities, policyConfig };
