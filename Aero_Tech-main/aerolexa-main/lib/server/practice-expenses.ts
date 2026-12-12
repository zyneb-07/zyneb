/**
 * Firm expenses — the cost side of the practice.
 *
 * Profitability already knows the cost of recorded time. It does not know rent,
 * salaries paid outside the timesheet, software, travel or professional fees.
 * This module records those rows and summarises them, so the firm can see a net
 * profit instead of a contribution margin only.
 *
 * Expense rows are finance records, not notes: category, amount, date and a
 * reference are mandatory enough to audit. Nothing is depreciated or allocated;
 * the summary is a straight total for the period.
 */

import { ApiError, type AuthContext } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { requireOrgRole } from "@/lib/server/members";

export const EXPENSE_CATEGORIES = [
  "salaries",
  "rent",
  "software",
  "professional",
  "travel",
  "marketing",
  "other",
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface PracticeExpenseRow {
  id: string;
  category: ExpenseCategory;
  description: string;
  amountMinor: number;
  expenseDate: string;
  paidTo: string | null;
  reference: string | null;
  createdAt: string;
}

export interface ExpensesSummary {
  from: string;
  to: string;
  totalMinor: number;
  byCategory: { category: ExpenseCategory; amountMinor: number; sharePct: number }[];
  byMonth: { period: string; amountMinor: number }[];
  count: number;
  methodology: string[];
}

function requireOrganization(ctx: AuthContext): string {
  if (!ctx.organization) throw new ApiError(404, "NO_ORGANIZATION", "Create an organization first.");
  return ctx.organization.id;
}

function assertDate(value: string, field: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`))) {
    throw new ApiError(400, "VALIDATION", `${field} must be a yyyy-mm-dd date.`);
  }
  return value;
}

function asCategory(value: string): ExpenseCategory {
  return EXPENSE_CATEGORIES.includes(value as ExpenseCategory) ? (value as ExpenseCategory) : "other";
}

/** Straight total for the period, split by category and month. */
export function summarisePracticeExpenses(
  rows: PracticeExpenseRow[],
  range: { from: string; to: string },
): ExpensesSummary {
  const filtered = rows.filter((row) => row.expenseDate >= range.from && row.expenseDate <= range.to);
  const totalMinor = filtered.reduce((sum, row) => sum + row.amountMinor, 0);

  const byCategoryMap = new Map<ExpenseCategory, number>();
  const byMonthMap = new Map<string, number>();
  for (const row of filtered) {
    byCategoryMap.set(row.category, (byCategoryMap.get(row.category) ?? 0) + row.amountMinor);
    const period = row.expenseDate.slice(0, 7);
    byMonthMap.set(period, (byMonthMap.get(period) ?? 0) + row.amountMinor);
  }

  return {
    from: range.from,
    to: range.to,
    totalMinor,
    byCategory: [...byCategoryMap.entries()]
      .map(([category, amountMinor]) => ({
        category,
        amountMinor,
        sharePct: totalMinor > 0 ? Math.round((amountMinor / totalMinor) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.amountMinor - a.amountMinor),
    byMonth: [...byMonthMap.entries()]
      .map(([period, amountMinor]) => ({ period, amountMinor }))
      .sort((a, b) => a.period.localeCompare(b.period)),
    count: filtered.length,
    methodology: [
      `Total ${filtered.length} expense row(s) dated ${range.from} to ${range.to}.`,
      "Category and month shares use the straight rupee total for the period; nothing is allocated or depreciated.",
      "GST on an expense is not separated here; record the net cost the firm bears.",
    ],
  };
}

export interface ExpenseInput {
  category: string;
  description: string;
  amountMinor: number;
  expenseDate: string;
  paidTo?: string | null;
  reference?: string | null;
}

/** Record one firm expense. */
export async function logPracticeExpense(ctx: AuthContext, input: ExpenseInput): Promise<PracticeExpenseRow> {
  const organizationId = requireOrganization(ctx);
  await requireOrgRole(ctx, organizationId, "MEMBER");

  const description = input.description?.trim();
  if (!description || description.length < 3) {
    throw new ApiError(400, "VALIDATION", "Describe the expense in at least 3 characters.");
  }
  const amount = Math.trunc(input.amountMinor);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ApiError(400, "VALIDATION", "The expense amount must be a positive amount in paise.");
  }
  const expenseDate = assertDate(input.expenseDate, "expenseDate");

  const row = await prisma.practiceExpense.create({
    data: {
      organizationId,
      category: asCategory(input.category),
      description: description.slice(0, 300),
      amountMinor: amount,
      expenseDate,
      paidTo: input.paidTo?.trim().slice(0, 200) || null,
      reference: input.reference?.trim().slice(0, 120) || null,
      createdById: ctx.user.id,
    },
  });
  return {
    id: row.id,
    category: asCategory(row.category),
    description: row.description,
    amountMinor: row.amountMinor,
    expenseDate: row.expenseDate,
    paidTo: row.paidTo,
    reference: row.reference,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Expenses for one period, newest first. */
export async function listPracticeExpenses(
  ctx: AuthContext,
  opts: { from?: string; to?: string } = {},
): Promise<{ expenses: PracticeExpenseRow[]; summary: ExpensesSummary }> {
  const organizationId = requireOrganization(ctx);
  await requireOrgRole(ctx, organizationId, "MEMBER");

  const today = new Date().toISOString().slice(0, 10);
  const from = assertDate(opts.from ?? `${today.slice(0, 7)}-01`, "from");
  const to = assertDate(opts.to ?? today, "to");
  if (from > to) throw new ApiError(400, "VALIDATION", "from must not be later than to.");

  const rows = await prisma.practiceExpense.findMany({
    where: { organizationId, expenseDate: { gte: from, lte: to } },
    orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
    take: 5_000,
  });
  const expenses: PracticeExpenseRow[] = rows.map((row) => ({
    id: row.id,
    category: asCategory(row.category),
    description: row.description,
    amountMinor: row.amountMinor,
    expenseDate: row.expenseDate,
    paidTo: row.paidTo,
    reference: row.reference,
    createdAt: row.createdAt.toISOString(),
  }));

  return { expenses, summary: summarisePracticeExpenses(expenses, { from, to }) };
}
