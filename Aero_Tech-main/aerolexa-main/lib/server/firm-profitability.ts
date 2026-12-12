/**
 * Firm profitability — reads the firm's recorded time and client invoices and
 * asks the pure engine for the margin. Cost rates live in the organization
 * settings because they are a firm policy, not a property of one timesheet.
 */

import { ApiError, type AuthContext } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { parseJson, stringifyJson } from "@/lib/json";
import { logOrgActivity } from "@/lib/server/engagement";
import { requireOrgRole } from "@/lib/server/members";
import {
  summarisePracticeExpenses,
  type ExpenseCategory,
  type ExpensesSummary,
  type PracticeExpenseRow,
} from "@/lib/server/practice-expenses";
import { withTenantDb } from "@/lib/server/tenant-db";
import type { OrganizationSettings } from "@/lib/types";
import {
  summariseFirmProfitability,
  type FirmProfitability,
  type ProfitabilityEntry,
} from "@/lib/engine/firm-profitability";

export interface ProfitabilityMember {
  userId: string;
  name: string;
  role: string;
}

export interface FirmProfitabilityView {
  profitability: FirmProfitability;
  /** userId → cost per hour in paise. Missing means unpriced. */
  costRates: Record<string, number>;
  members: ProfitabilityMember[];
  /** Firm expenses in the same period, split by category and month. */
  expenses: ExpensesSummary;
  /** Contribution margin minus firm expenses. */
  netProfitMinor: number;
}

function requireOrganization(ctx: AuthContext): string {
  if (!ctx.organization) throw new ApiError(404, "NO_ORGANIZATION", "Create an organization first.");
  return ctx.organization.id;
}

function defaultFrom(): string {
  return `${new Date().toISOString().slice(0, 7)}-01`;
}

function assertDate(value: string, field: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`))) {
    throw new ApiError(400, "VALIDATION", `${field} must be a yyyy-mm-dd date.`);
  }
  return value;
}

function readCostRates(ctx: AuthContext): Record<string, number> {
  const settings = parseJson<OrganizationSettings>(ctx.organization?.settings ?? null, {});
  const rates = settings.practiceCostRatesMinor ?? {};
  const clean: Record<string, number> = {};
  for (const [userId, value] of Object.entries(rates)) {
    if (Number.isFinite(value) && value >= 0) clean[userId] = Math.trunc(value);
  }
  return clean;
}

/** Profitability for one firm and one period, with the rates that produced it. */
export async function getFirmProfitability(
  ctx: AuthContext,
  opts: { from?: string; to?: string } = {},
): Promise<FirmProfitabilityView> {
  const organizationId = requireOrganization(ctx);
  await requireOrgRole(ctx, organizationId, "MEMBER");

  const today = new Date().toISOString().slice(0, 10);
  const from = assertDate(opts.from ?? defaultFrom(), "from");
  const to = assertDate(opts.to ?? today, "to");
  if (from > to) throw new ApiError(400, "VALIDATION", "from must not be later than to.");

  const costRates = readCostRates(ctx);

  const [entries, invoices, engagements, memberships, expenseRows] = await Promise.all([
    prisma.practiceTimeEntry.findMany({
      where: { organizationId, workDate: { gte: from, lte: to } },
      select: {
        engagementId: true,
        userId: true,
        workDate: true,
        minutes: true,
        ratePerHourMinor: true,
        billable: true,
        invoiceId: true,
      },
      take: 50_000,
    }),
    prisma.practiceInvoice.findMany({
      where: { organizationId, issuedOn: { gte: from, lte: to } },
      select: { id: true, engagementId: true, issuedOn: true, subtotalMinor: true, status: true },
      take: 5_000,
    }),
    prisma.engagement.findMany({
      where: { organizationId },
      select: { id: true, name: true },
      take: 1_000,
    }),
    prisma.organizationMember.findMany({
      where: { organizationId },
      select: { userId: true, role: true, user: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
      take: 200,
    }),
    prisma.practiceExpense.findMany({
      where: { organizationId, expenseDate: { gte: from, lte: to } },
      orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
      take: 5_000,
    }),
  ]);

  const engagementNames = new Map(engagements.map((row) => [row.id, row.name]));
  const memberNames = new Map(memberships.map((row) => [row.userId, row.user.name]));

  const mappedEntries: ProfitabilityEntry[] = entries.map((entry) => ({
    engagementId: entry.engagementId,
    engagementName: engagementNames.get(entry.engagementId) ?? "",
    userId: entry.userId,
    userName: memberNames.get(entry.userId) ?? "Unassigned",
    workDate: entry.workDate,
    minutes: entry.minutes,
    billable: entry.billable,
    standardRatePerHourMinor: entry.ratePerHourMinor,
    costRatePerHourMinor: costRates[entry.userId] ?? 0,
    invoiceId: entry.invoiceId,
  }));

  const profitability = summariseFirmProfitability({
    from,
    to,
    entries: mappedEntries,
    invoices,
  });

  const expenses = summarisePracticeExpenses(
    expenseRows.map<PracticeExpenseRow>((row) => ({
      id: row.id,
      category: row.category as ExpenseCategory,
      description: row.description,
      amountMinor: row.amountMinor,
      expenseDate: row.expenseDate,
      paidTo: row.paidTo,
      reference: row.reference,
      createdAt: row.createdAt.toISOString(),
    })),
    { from, to },
  );

  return {
    profitability,
    costRates,
    expenses,
    netProfitMinor: profitability.totals.marginMinor - expenses.totalMinor,
    members: memberships.map((row) => ({
      userId: row.userId,
      name: row.user.name,
      role: row.role,
    })),
  };
}

const MAX_COST_RATE_MINOR = 100_000_000; // ₹10,00,000 per hour, a guard, not a policy.

/** Store the firm's cost per hour for each member (ADMIN+). */
export async function setPracticeCostRates(
  ctx: AuthContext,
  input: Record<string, number>,
): Promise<Record<string, number>> {
  const organizationId = requireOrganization(ctx);
  await requireOrgRole(ctx, organizationId, "ADMIN");

  const rates: Record<string, number> = {};
  for (const [userId, value] of Object.entries(input ?? {})) {
    if (!userId.trim()) continue;
    if (!Number.isFinite(value) || value < 0 || value > MAX_COST_RATE_MINOR) {
      throw new ApiError(400, "VALIDATION", "A cost rate must be between 0 and ₹10,00,000 per hour.");
    }
    rates[userId.trim()] = Math.trunc(value);
  }

  const current = await withTenantDb(ctx, (db) =>
    db.organization.findUnique({ where: { id: organizationId }, select: { settings: true } }),
  );
  const settings = parseJson<OrganizationSettings>(current?.settings ?? null, {});
  const merged: OrganizationSettings = { ...settings, practiceCostRatesMinor: rates };

  await withTenantDb(ctx, (db) =>
    db.organization.update({
      where: { id: organizationId },
      data: { settings: stringifyJson(merged) },
    }),
  );
  await logOrgActivity(ctx, "ORGANIZATION_PRACTICE_COSTS_UPDATED", "Practice cost rates updated", {
    members: Object.keys(rates).length,
  });

  return rates;
}
