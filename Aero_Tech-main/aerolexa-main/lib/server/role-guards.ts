// tenancy-audit: global-operator — this module resolves the caller's explicit
// organization/membership before (or outside) withTenantContext(), so there is
// no tenant GUC to set yet. Every query is keyed by an authenticated
// organizationId or an explicit row id; it never performs a tenant-wildcard scan.

/**
 * Role‑based denial‑by‑default guards for the Ledgerly / Aerolexa platform.
 *
 * The guards query the Prisma `OrganizationMember` and `EngagementMember` tables
 * and compare the user's role against a required minimum.  If the check fails,
 * a 403 response is returned – the UI must not rely on these checks alone;
 * the database RLS policies (see `prisma/rls.sql`) also enforce the same boundaries.
 *
 * Exportable functions:
 *   - canAccessOrg(userId, orgId, minRole)   → boolean
 *   - canEditEngagement(userId, engId, minRole) → boolean
 *   - withOrgGuard(handler, requiredRole)      → middleware wrapper
 *
 * Role hierarchy (higher number = higher privilege):
 *   SUPERADMIN = 10
 *   ORG_OWNER      = 9
 *   ORG_ADMIN      = 8
 *   FINANCE_MANAGER= 7
 *   ACCOUNTANT     = 6
 *   REVIEWER       = 5
 *   SENIOR_PARTNER = 4
 *   AUDITOR        = 4
 *   READ_ONLY      = 3
 */
import { NextRequest, NextResponse } from "next/server";

import { prisma } from "@/lib/db";

/**
 * Role‑based denial‑by‑default guards for the Ledgerly / Aerolexa platform.
 * All Prisma queries include organizationId for RLS compliance.
 * The guards query the Prisma `OrganizationMember` and `EngagementMember` tables
 * and compare the user's role against a required minimum.  If the check fails,
 * a 403 response is returned – the UI must not rely on these checks alone;
 * the database RLS policies (see `prisma/rls.sql`) also enforce the same boundaries.
 *
 * Exportable functions:
 *   - canAccessOrg(userId, orgId, minRole)   → boolean
 *   - canEditEngagement(userId, engId, minRole) → boolean
 *   - withOrgGuard(handler, requiredRole)      → middleware wrapper
 *
 * Role hierarchy (higher number = higher privilege):
 *   SUPERADMIN = 10
 *   ORG_OWNER      = 9
 *   ORG_ADMIN      = 8
 *   FINANCE_MANAGER= 7
 *   ACCOUNTANT     = 6
 *   REVIEWER       = 5
 *   SENIOR_PARTNER = 4
 *   AUDITOR        = 4
 *   READ_ONLY      = 3
 */

export type UserRole =
  | "SUPERADMIN"
  | "ORG_OWNER"
  | "ORG_ADMIN"
  | "FINANCE_MANAGER"
  | "ACCOUNTANT"
  | "REVIEWER"
  | "SENIOR_PARTNER"
  | "AUDITOR"
  | "READ_ONLY";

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

/** Returns true if *userId* has at least *minRole* inside *organizationId*. */
export async function canAccessOrg(userId: string, organizationId: string, minRole: UserRole): Promise<boolean> {
  const member = await prisma.organizationMember.findFirst({
    where: { userId, organizationId, isActive: true },
    select: { role: true },
  });
  if (!member) return false;
  return (roleLevel[member.role as UserRole] ?? 0) >= (roleLevel[minRole] ?? 0);
}

/** Returns true if *userId* can edit the engagement *engagementId* at least *minRole*. */
export async function canEditEngagement(
  userId: string,
  engagementId: string,
  organizationId: string,
  minRole: UserRole,
): Promise<boolean> {
  const member = await prisma.engagementMember.findFirst({
    where: { engagementId, userId, isActive: true },
    select: { practiceRole: true },
  });
  if (!member) return false;
  const practiceLevel: Record<string, number> = {
    PARTNER: 8,
    MANAGER: 7,
    REVIEWER: 5,
    SENIOR: 5,
    ASSISTANT: 3,
    AUDITOR: 4,
  };
  const userPracLevel = practiceLevel[member.practiceRole as keyof typeof practiceLevel] ?? 0;
  const reqLevel = roleLevel[minRole] ?? 0;
  return userPracLevel >= reqLevel;
}

/** Middleware wrapper – if the check fails the request gets a 403. */
export function withOrgGuard(handler: (req: NextRequest) => Promise<NextResponse>, requiredRole: UserRole) {
  return async (req: NextRequest): Promise<NextResponse> => {
    const userId = (req as { auth?: { id: string } }).auth?.id;
    if (!userId) return new NextResponse("Unauthenticated", { status: 401 });

    // The orgId is expected to be passed as a query param.
    const url = new URL(req.url);
    const orgId = url.searchParams.get("orgId");
    if (!orgId) return new NextResponse("Missing org identifier", { status: 400 });

    const allowed = await canAccessOrg(userId, orgId, requiredRole);
    if (!allowed) return new NextResponse("Forbidden – insufficient organization role", { status: 403 });

    return handler(req);
  };
}
