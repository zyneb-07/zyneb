/**
 * Chart-of-Accounts hierarchy.
 *
 * Two real sources exist in the schema:
 *   - AccountGroup + Account (organization-scoped multi-level tree), and
 *   - BookAccount (per-book Schedule III chart with code/type/category).
 *
 * This module builds a tree from whichever source has data; it never returns
 * a dummy tree. A firm with no accounts gets an empty list, not invented rows.
 */

import { ApiError, type AuthContext } from "@/lib/auth/guard";
import { withTenantDb } from "@/lib/server/tenant-db";

export interface CoaNode {
  id: string;
  name: string;
  code?: string | null;
  classification?: string | null;
  kind?: string;
  isPostable?: boolean;
  children: CoaNode[];
}

export interface AccountGroupRow {
  id: string;
  name: string;
  code: string | null;
  parentId: string | null;
  classification: string;
  kind: string;
  isPostable: boolean;
  isActive: boolean;
}

export interface AccountRow {
  id: string;
  code: string;
  name: string;
  groupId: string;
  parentId: string | null;
  classification: string;
  normalBalance: string;
  isPostable: boolean;
  isActive: boolean;
}

export interface BookAccountRow {
  id: string;
  code: string;
  name: string;
  type: string;
  category: string;
}

function byCodeThenName(a: CoaNode, b: CoaNode): number {
  const codeCompare = (a.code ?? "").localeCompare(b.code ?? "", undefined, { numeric: true });
  return codeCompare !== 0 ? codeCompare : a.name.localeCompare(b.name);
}

function sortTree(nodes: CoaNode[]): CoaNode[] {
  nodes.sort(byCodeThenName);
  for (const node of nodes) sortTree(node.children);
  return nodes;
}

function titleCase(value: string): string {
  return value
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/** Build the organization AccountGroup/Account tree. Pure and deterministic. */
export function buildAccountGroupTree(groups: AccountGroupRow[], accounts: AccountRow[]): CoaNode[] {
  const groupNodes = new Map<string, CoaNode>();
  for (const group of groups) {
    groupNodes.set(group.id, {
      id: `group:${group.id}`,
      name: group.name,
      code: group.code,
      classification: group.classification,
      kind: group.kind,
      isPostable: group.isPostable,
      children: [],
    });
  }

  const accountNodes = new Map<string, CoaNode>();
  for (const account of accounts) {
    accountNodes.set(account.id, {
      id: `account:${account.id}`,
      name: account.name,
      code: account.code,
      classification: account.classification,
      kind: "LEDGER",
      isPostable: account.isPostable,
      children: [],
    });
  }

  // Attach accounts under their parent account, else their account group.
  for (const account of accounts) {
    const node = accountNodes.get(account.id);
    if (!node) continue;
    if (account.parentId && accountNodes.has(account.parentId)) {
      accountNodes.get(account.parentId)?.children.push(node);
    } else {
      groupNodes.get(account.groupId)?.children.push(node);
    }
  }

  // Link groups to their parent group; parentless groups are roots.
  const roots: CoaNode[] = [];
  for (const group of groups) {
    const node = groupNodes.get(group.id);
    if (!node) continue;
    if (group.parentId && groupNodes.has(group.parentId)) {
      groupNodes.get(group.parentId)?.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return sortTree(roots);
}

/** Build a Type → Category → Account tree from one book's chart. */
export function buildBookAccountTree(accounts: BookAccountRow[]): CoaNode[] {
  const typeNodes = new Map<string, CoaNode>();
  const categoryNodes = new Map<string, CoaNode>();

  for (const account of accounts) {
    let typeNode = typeNodes.get(account.type);
    if (!typeNode) {
      typeNode = {
        id: `type:${account.type}`,
        name: titleCase(account.type),
        classification: account.type.toUpperCase(),
        kind: "GROUP",
        isPostable: false,
        children: [],
      };
      typeNodes.set(account.type, typeNode);
    }

    const categoryKey = `${account.type}:${account.category}`;
    let categoryNode = categoryNodes.get(categoryKey);
    if (!categoryNode) {
      categoryNode = {
        id: `category:${categoryKey}`,
        name: titleCase(account.category || "General"),
        classification: account.type.toUpperCase(),
        kind: "GROUP",
        isPostable: false,
        children: [],
      };
      categoryNodes.set(categoryKey, categoryNode);
      typeNode.children.push(categoryNode);
    }

    categoryNode.children.push({
      id: `account:${account.id}`,
      name: account.name,
      code: account.code,
      classification: account.type.toUpperCase(),
      kind: "LEDGER",
      isPostable: true,
      children: [],
    });
  }

  return sortTree([...typeNodes.values()]);
}

/**
 * Load the real tree for the caller: an explicit book's chart, else the
 * organization's AccountGroup/Account tree, else the workspace's first book.
 */
export async function loadCoaTree(
  ctx: AuthContext,
  options: { bookId?: string | null } = {},
): Promise<CoaNode[]> {
  if (options.bookId) {
    const book = await withTenantDb(ctx, (db) =>
      db.book.findFirst({
        where: { id: options.bookId ?? "", workspaceId: ctx.workspace.id },
        select: { id: true },
      }),
    );
    if (!book) throw new ApiError(404, "NOT_FOUND", "Book not found in this workspace.");
    const accounts = await withTenantDb(ctx, (db) =>
      db.bookAccount.findMany({
        where: { bookId: book.id },
        orderBy: { code: "asc" },
        select: { id: true, code: true, name: true, type: true, category: true },
      }),
    );
    return buildBookAccountTree(accounts);
  }

  const organizationId = ctx.organization?.id ?? null;
  if (organizationId) {
    const result = await withTenantDb(ctx, async (db) => {
      const groups = await db.accountGroup.findMany({
        where: { organizationId, isActive: true },
        orderBy: { code: "asc" },
        select: {
          id: true,
          name: true,
          code: true,
          parentId: true,
          classification: true,
          kind: true,
          isPostable: true,
          isActive: true,
        },
      });
      const accounts = await db.account.findMany({
        where: { organizationId, isActive: true },
        orderBy: { code: "asc" },
        select: {
          id: true,
          code: true,
          name: true,
          groupId: true,
          parentId: true,
          classification: true,
          normalBalance: true,
          isPostable: true,
          isActive: true,
        },
      });
      return { groups, accounts };
    });
    if (result.groups.length > 0 || result.accounts.length > 0) {
      return buildAccountGroupTree(result.groups, result.accounts);
    }
  }

  // Fallback for a workspace with books but no organization-level accounts.
  const book = await withTenantDb(ctx, (db) =>
    db.book.findFirst({
      where: { workspaceId: ctx.workspace.id },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    }),
  );
  if (!book) return [];
  const accounts = await withTenantDb(ctx, (db) =>
    db.bookAccount.findMany({
      where: { bookId: book.id },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, type: true, category: true },
    }),
  );
  return buildBookAccountTree(accounts);
}
