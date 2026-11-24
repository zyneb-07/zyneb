// tenancy-audit: global-operator — this module resolves the caller's explicit
// organization/membership before (or outside) withTenantContext(), so there is
// no tenant GUC to set yet. Every query is keyed by an authenticated
// organizationId or an explicit row id; it never performs a tenant-wildcard scan.

/**
 * CoA Guards — denial-by-default validation for account hierarchy operations.
 *
 * Prevents:
 *   - Circular parent-child relationships (A→B→C→A)
 *   - Posting directly to non-postable group accounts
 *   - Unauthorized modifications across org boundaries
 */
import { prisma } from "@/lib/db";

/**
 * CoA Guards — denial-by-default validation for account hierarchy operations.
 * All Prisma queries include organizationId for RLS compliance.
 * Prevents:
 *   - Circular parent-child relationships (A→B→C→A)
 *   - Posting directly to non-postable group accounts
 *   - Unauthorized modifications across org boundaries
 */

export async function checkForCircularParent(
  childId: string,
  newParentId: string,
  organizationId: string,
): Promise<{ hasCycle: boolean; cyclePath: string[] }> {
  if (!newParentId) {
    return { hasCycle: false, cyclePath: [] };
  }

  const visited = new Set<string>([childId]);
  const path: string[] = [childId];

  let currentId = childId;

  while (currentId) {
    const parent = await prisma.account.findFirst({
      where: { id: currentId, organizationId, isActive: true },
    });

    if (!parent || !parent.parentId) break;

    currentId = parent.parentId;

    if (visited.has(currentId)) {
      // Cycle detected - build the cycle path for the error message
      const cycleStart = path.indexOf(currentId);
      const cyclePath = path.slice(cycleStart).concat(currentId);
      return { hasCycle: true, cyclePath };
    }

    visited.add(currentId);
    path.push(currentId);
  }

  // Now check if newParentId creates a cycle by walking up from it
  const newParentVisited = new Set<string>([newParentId]);
  let walker = newParentId;
  const newPath: string[] = [newParentId];

  while (walker) {
    const parent = await prisma.account.findFirst({
      where: { id: walker, organizationId, isActive: true },
    });

    if (!parent || !parent.parentId) break;

    walker = parent.parentId;

    if (newParentVisited.has(walker)) {
      const cycleStart = newPath.indexOf(walker);
      const cyclePath = newPath.slice(cycleStart).concat(walker);
      // Check if the cycle includes the childId
      if (cyclePath.includes(childId)) {
        return { hasCycle: true, cyclePath };
      }
    }

    newParentVisited.add(walker);
    newPath.push(walker);
  }

  return { hasCycle: false, cyclePath: [] };
}

export async function validatePostable(
  accountId: string,
  organizationId: string,
): Promise<{ valid: boolean; reason?: string }> {
  const account = await prisma.account.findFirst({
    where: { id: accountId, organizationId, isActive: true },
  });

  if (!account) {
    return { valid: false, reason: "Account not found" };
  }

  if (!account.isPostable) {
    return {
      valid: false,
      reason: `Account "${account.name}" (code: ${account.code}) is a group account and cannot have direct postings.`,
    };
  }

  // Check classification-based restrictions
  const nonPostableClasses = ["ASSETS", "LIABILITIES", "EQUITY"];
  if (nonPostableClasses.includes(account.classification)) {
    return {
      valid: false,
      reason: `Account "${account.name}" (code: ${account.code}) has a ${account.classification} classification and cannot have direct postings.`,
    };
  }

  return { valid: true };
}

export async function validateParentChildRelationship(
  parentId: string,
  childId: string,
  organizationId: string,
): Promise<{ valid: boolean; reason?: string }> {
  const parent = await prisma.account.findFirst({
    where: { id: parentId, organizationId, isActive: true },
  });

  const child = await prisma.account.findFirst({
    where: { id: childId, organizationId, isActive: true },
  });

  if (!parent) {
    return { valid: false, reason: "Parent account not found or not in organization" };
  }

  if (!child) {
    return { valid: false, reason: "Child account not found or not in organization" };
  }

  // Prevent child from being the same as parent
  if (parentId === childId) {
    return { valid: false, reason: "An account cannot be its own parent" };
  }

  // Check for circular relationship
  const { hasCycle } = await checkForCircularParent(childId, parentId, organizationId);

  if (hasCycle) {
    const hasCycleWithPath = hasCycle as { hasCycle: boolean; cyclePath: string[] };
    // Build a human-readable cycle description
    const cycleNodes: string[] = [];
    for (const id of hasCycleWithPath.cyclePath) {
      const acc = await prisma.account.findFirst({ where: { id, organizationId } });
      if (acc) cycleNodes.push(acc.name);
      else cycleNodes.push(id);
    }
    return {
      valid: false,
      reason: `Circular parent-child relationship detected: ${cycleNodes.join(" → ")} → ${cycleNodes[0]}`,
    };
  }

  // Validate parent is postable (group accounts can have children)
  const parentPostable = await validatePostable(parentId, organizationId);

  if (!parentPostable.valid) {
    return {
      valid: false,
      reason: `Parent account cannot have children: ${parentPostable.reason}`,
    };
  }

  return { valid: true };
}

export async function getDescendantAccounts(parentId: string, organizationId: string): Promise<string[]> {
  const descendants: string[] = [];

  // Get direct children
  const children = await prisma.account.findMany({
    where: { parentId, organizationId, isActive: true },
  });

  for (const child of children) {
    descendants.push(child.id);
    const childDescendants = await getDescendantAccounts(child.id, organizationId);
    descendants.push(...childDescendants);
  }

  return descendants;
}

export async function checkAccountModificationPermission(
  userId: string,
  accountId: string,
  organizationId: string,
): Promise<{ allowed: boolean; role?: string; reason?: string }> {
  const member = await prisma.organizationMember.findFirst({
    where: {
      organizationId,
      userId,
    },
  });

  if (!member) {
    return { allowed: false };
  }

  const account = await prisma.account.findFirst({
    where: { id: accountId, organizationId, isActive: true },
  });

  if (!account) {
    return { allowed: false };
  }

  // OWNER and ADMIN can modify any account in their org
  if (member.role === "OWNER" || member.role === "ADMIN") {
    return { allowed: true, role: member.role };
  }

  // MEMBER and AUDITOR can only view/modify postable accounts
  if (member.role === "MEMBER" || member.role === "AUDITOR") {
    if (account.isPostable) {
      return { allowed: true, role: member.role };
    }
    return {
      allowed: false,
      reason: `Role ${member.role} cannot modify non-postable accounts`,
    } as const;
  }

  return { allowed: false };
}
