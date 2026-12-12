/**
 * Shared practice exception record.
 *
 * One queue for every reconciliation exception the firm must clear: GST ITC,
 * TDS credit, bank reconciliation and ledger anomalies. The record deliberately
 * carries more than a message:
 *
 *   - a stable source reference, so the next reconciliation run updates the
 *     same row instead of raising a duplicate;
 *   - the evidence (reasons, rule citations, document references) that made the
 *     engine flag it;
 *   - an owner and a due date, because "someone should look" is not a workflow;
 *   - an append-only event trail, so a closed row always shows who closed it
 *     and why.
 *
 * Reopening is explicit: a resolved exception that the next run raises again
 * returns to `open` with a `reopened` event, never silently back to `assigned`.
 */

import { Prisma } from "@/generated/prisma/client";
import { ApiError, type AuthContext } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { parseJsonArray, stringifyJson } from "@/lib/json";
import { requireOrgRole } from "@/lib/server/members";

export const EXCEPTION_SOURCES = ["gst", "tds", "bank", "ledger"] as const;
export type ExceptionSource = (typeof EXCEPTION_SOURCES)[number];

export const EXCEPTION_SEVERITIES = ["critical", "warning", "info"] as const;
export type ExceptionSeverity = (typeof EXCEPTION_SEVERITIES)[number];

export const EXCEPTION_STATUSES = ["open", "assigned", "resolved", "dismissed"] as const;
export type ExceptionStatus = (typeof EXCEPTION_STATUSES)[number];

export const EXCEPTION_EVENT_KINDS = ["created", "assigned", "noted", "resolved", "dismissed", "reopened"] as const;
export type ExceptionEventKind = (typeof EXCEPTION_EVENT_KINDS)[number];

export interface ExceptionDraft {
  sourceRef: string;
  title: string;
  detail: string;
  amountMinor?: number;
  severity?: ExceptionSeverity;
  dueDate?: string | null;
  evidence?: string[];
}

export interface PracticeExceptionEventDto {
  id: string;
  kind: ExceptionEventKind;
  actorId: string;
  note: string | null;
  createdAt: string;
}

export interface PracticeExceptionDto {
  id: string;
  source: ExceptionSource;
  sourceRef: string;
  title: string;
  detail: string;
  amountMinor: number;
  severity: ExceptionSeverity;
  status: ExceptionStatus;
  ownerId: string | null;
  ownerName: string | null;
  dueDate: string | null;
  evidence: string[];
  resolutionNote: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  events: PracticeExceptionEventDto[];
}

export interface ExceptionSummary {
  total: number;
  open: number;
  assigned: number;
  resolved: number;
  dismissed: number;
  critical: number;
  overdue: number;
}

interface ExceptionRow {
  id: string;
  source: string;
  sourceRef: string;
  title: string;
  detail: string;
  amountMinor: number;
  severity: string;
  status: string;
  ownerId: string | null;
  ownerName: string | null;
  dueDate: string | null;
  evidence: string;
  resolutionNote: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  events: { id: string; kind: string; actorId: string; note: string | null; createdAt: Date }[];
}

const STATUS_RANK: Record<ExceptionStatus, number> = {
  open: 0,
  assigned: 0,
  resolved: 1,
  dismissed: 1,
};
const SEVERITY_RANK: Record<ExceptionSeverity, number> = { critical: 0, warning: 1, info: 2 };

function requireOrganization(ctx: AuthContext): string {
  if (!ctx.organization) throw new ApiError(404, "NO_ORGANIZATION", "Create an organization first.");
  return ctx.organization.id;
}

function asSeverity(value: string | undefined): ExceptionSeverity {
  return value === "critical" || value === "info" || value === "warning" ? value : "warning";
}

function asStatus(value: string): ExceptionStatus {
  return value === "assigned" || value === "resolved" || value === "dismissed" ? value : "open";
}

function asSource(value: string): ExceptionSource {
  return value === "tds" || value === "bank" || value === "ledger" ? value : "gst";
}

function assertIsoDate(value: string | null | undefined, field: string): string | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`))) {
    throw new ApiError(400, "VALIDATION", `${field} must be a yyyy-mm-dd date.`);
  }
  return value;
}

function cleanText(value: string, field: string, max: number): string {
  const text = value.trim();
  if (!text) throw new ApiError(400, "VALIDATION", `${field} is required.`);
  return text.slice(0, max);
}

/** Serialise one row for the API. Evidence is stored as a JSON string. */
export function toExceptionDto(row: ExceptionRow): PracticeExceptionDto {
  return {
    id: row.id,
    source: asSource(row.source),
    sourceRef: row.sourceRef,
    title: row.title,
    detail: row.detail,
    amountMinor: row.amountMinor,
    severity: asSeverity(row.severity),
    status: asStatus(row.status),
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    dueDate: row.dueDate,
    evidence: parseJsonArray<string>(row.evidence),
    resolutionNote: row.resolutionNote,
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    events: row.events.map((event) => ({
      id: event.id,
      kind: (EXCEPTION_EVENT_KINDS.includes(event.kind as ExceptionEventKind)
        ? event.kind
        : "noted") as ExceptionEventKind,
      actorId: event.actorId,
      note: event.note,
      createdAt: event.createdAt.toISOString(),
    })),
  };
}

/**
 * Count the queue. `today` is injected so the overdue count is testable.
 * A closed row is never overdue, whatever its due date says.
 */
export function summariseExceptions(rows: PracticeExceptionDto[], today: string): ExceptionSummary {
  const isOpen = (row: PracticeExceptionDto) => row.status === "open" || row.status === "assigned";
  return {
    total: rows.length,
    open: rows.filter((row) => row.status === "open").length,
    assigned: rows.filter((row) => row.status === "assigned").length,
    resolved: rows.filter((row) => row.status === "resolved").length,
    dismissed: rows.filter((row) => row.status === "dismissed").length,
    critical: rows.filter((row) => isOpen(row) && row.severity === "critical").length,
    overdue: rows.filter((row) => isOpen(row) && row.dueDate !== null && row.dueDate < today).length,
  };
}

function sortExceptions(rows: PracticeExceptionDto[]): PracticeExceptionDto[] {
  return rows.sort((a, b) => {
    const byStatus = STATUS_RANK[a.status] - STATUS_RANK[b.status];
    if (byStatus !== 0) return byStatus;
    const bySeverity = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (bySeverity !== 0) return bySeverity;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

/**
 * Record (or refresh) the exceptions one reconciliation run produced.
 * Re-running the same period updates the same rows; a resolved row that comes
 * back is reopened with a trail entry instead of being quietly overwritten.
 */
export async function recordExceptions(
  ctx: AuthContext,
  input: { source: ExceptionSource; engagementId?: string | null; items: ExceptionDraft[] },
): Promise<{ created: number; updated: number; reopened: number }> {
  const organizationId = requireOrganization(ctx);
  await requireOrgRole(ctx, organizationId, "MEMBER");
  if (input.items.length === 0) {
    throw new ApiError(400, "VALIDATION", "At least one exception is required.");
  }
  if (input.items.length > 500) {
    throw new ApiError(400, "VALIDATION", "Record at most 500 exceptions per run.");
  }

  const engagementId = input.engagementId?.trim() || null;
  if (engagementId) {
    const engagement = await prisma.engagement.findFirst({
      where: { id: engagementId, organizationId },
      select: { id: true },
    });
    if (!engagement) throw new ApiError(404, "NOT_FOUND", "Engagement not found.");
  }

  const prepared = input.items.map((item) => ({
    sourceRef: cleanText(item.sourceRef, "sourceRef", 300),
    title: cleanText(item.title, "title", 300),
    detail: cleanText(item.detail, "detail", 2000),
    amountMinor: Number.isFinite(item.amountMinor) ? Math.max(0, Math.trunc(item.amountMinor ?? 0)) : 0,
    severity: asSeverity(item.severity),
    dueDate: assertIsoDate(item.dueDate, "dueDate"),
    evidence: stringifyJson((item.evidence ?? []).map((line) => String(line).slice(0, 500)).slice(0, 20)),
  }));

  return prisma.$transaction(async (tx) => {
    let created = 0;
    let updated = 0;
    let reopened = 0;

    for (const item of prepared) {
      const existing = await tx.practiceException.findUnique({
        where: {
          organizationId_source_sourceRef: {
            organizationId,
            source: input.source,
            sourceRef: item.sourceRef,
          },
        },
        select: { id: true, status: true },
      });

      if (!existing) {
        const row = await tx.practiceException.create({
          data: {
            organizationId,
            engagementId,
            source: input.source,
            sourceRef: item.sourceRef,
            title: item.title,
            detail: item.detail,
            amountMinor: item.amountMinor,
            severity: item.severity,
            dueDate: item.dueDate,
            evidence: item.evidence,
            createdById: ctx.user.id,
          },
        });
        await tx.practiceExceptionEvent.create({
          data: {
            exceptionId: row.id,
            organizationId,
            kind: "created",
            actorId: ctx.user.id,
            note: `Raised by ${input.source} reconciliation.`,
          },
        });
        created += 1;
        continue;
      }

      const wasClosed = existing.status === "resolved" || existing.status === "dismissed";
      await tx.practiceException.update({
        where: { id: existing.id },
        data: {
          title: item.title,
          detail: item.detail,
          amountMinor: item.amountMinor,
          severity: item.severity,
          evidence: item.evidence,
          ...(item.dueDate !== null ? { dueDate: item.dueDate } : {}),
          ...(wasClosed ? { status: "open", resolutionNote: null, resolvedAt: null } : {}),
        },
      });
      if (wasClosed) {
        await tx.practiceExceptionEvent.create({
          data: {
            exceptionId: existing.id,
            organizationId,
            kind: "reopened",
            actorId: ctx.user.id,
            note: "Raised again by a new reconciliation run.",
          },
        });
        reopened += 1;
      } else {
        updated += 1;
      }
    }

    return { created, updated, reopened };
  });
}

/** Read the queue. Scoped to the caller's firm; never cross-tenant. */
export async function listExceptions(
  ctx: AuthContext,
  filters: { status?: ExceptionStatus | "all"; source?: ExceptionSource | "all" } = {},
): Promise<{ exceptions: PracticeExceptionDto[]; summary: ExceptionSummary }> {
  const organizationId = requireOrganization(ctx);
  await requireOrgRole(ctx, organizationId, "MEMBER");

  const rows = await prisma.practiceException.findMany({
    where: {
      organizationId,
      ...(filters.status && filters.status !== "all" ? { status: filters.status } : {}),
      ...(filters.source && filters.source !== "all" ? { source: filters.source } : {}),
    },
    include: { events: { orderBy: { createdAt: "asc" } } },
    orderBy: { updatedAt: "desc" },
    take: 300,
  });

  const exceptions = sortExceptions(rows.map(toExceptionDto));
  return {
    exceptions,
    summary: summariseExceptions(exceptions, new Date().toISOString().slice(0, 10)),
  };
}

async function requireException(ctx: AuthContext, id: string) {
  const organizationId = requireOrganization(ctx);
  const row = await prisma.practiceException.findFirst({
    where: { id, organizationId },
    include: { events: { orderBy: { createdAt: "asc" } } },
  });
  if (!row) throw new ApiError(404, "NOT_FOUND", "Exception not found.");
  return { organizationId, row };
}

async function appendEvent(
  tx: Prisma.TransactionClient,
  input: {
    exceptionId: string;
    organizationId: string;
    kind: ExceptionEventKind;
    actorId: string;
    note?: string | null;
  },
) {
  await tx.practiceExceptionEvent.create({
    data: {
      exceptionId: input.exceptionId,
      organizationId: input.organizationId,
      kind: input.kind,
      actorId: input.actorId,
      note: input.note?.trim().slice(0, 1000) || null,
    },
  });
}

/** Assign an exception to a firm member and/or set its due date. */
export async function assignException(
  ctx: AuthContext,
  id: string,
  input: { ownerId?: string | null; dueDate?: string | null },
): Promise<PracticeExceptionDto> {
  const { organizationId, row } = await requireException(ctx, id);
  await requireOrgRole(ctx, organizationId, "MEMBER");
  if (row.status === "resolved" || row.status === "dismissed") {
    throw new ApiError(409, "EXCEPTION_CLOSED", "Reopen the exception before assigning it.");
  }
  const dueDate = assertIsoDate(input.dueDate ?? row.dueDate, "dueDate");

  let ownerId: string | null = row.ownerId;
  let ownerName: string | null = row.ownerName;
  if (input.ownerId !== undefined) {
    ownerId = input.ownerId?.trim() || null;
    ownerName = null;
    if (ownerId) {
      const membership = await prisma.organizationMember.findFirst({
        where: { organizationId, userId: ownerId },
        include: { user: { select: { name: true } } },
      });
      if (!membership) throw new ApiError(400, "VALIDATION", "The owner must be a member of this firm.");
      ownerName = membership.user.name;
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.practiceException.update({
      where: { id: row.id },
      data: {
        ownerId,
        ownerName,
        dueDate,
        status: ownerId ? "assigned" : "open",
      },
      include: { events: { orderBy: { createdAt: "asc" } } },
    });
    await appendEvent(tx, {
      exceptionId: row.id,
      organizationId,
      kind: "assigned",
      actorId: ctx.user.id,
      note: ownerName
        ? `Assigned to ${ownerName}${dueDate ? ` · due ${dueDate}` : ""}.`
        : `Owner cleared${dueDate ? ` · due ${dueDate}` : ""}.`,
    });
    return next;
  });

  const refreshed = await prisma.practiceException.findUniqueOrThrow({
    where: { id: updated.id },
    include: { events: { orderBy: { createdAt: "asc" } } },
  });
  return toExceptionDto(refreshed);
}

/** Close an exception. A closing note is mandatory and kept on the trail. */
export async function closeException(
  ctx: AuthContext,
  id: string,
  input: { outcome: "resolved" | "dismissed"; note: string },
): Promise<PracticeExceptionDto> {
  const { organizationId, row } = await requireException(ctx, id);
  await requireOrgRole(ctx, organizationId, "MEMBER");
  if (row.status === "resolved" || row.status === "dismissed") {
    throw new ApiError(409, "EXCEPTION_CLOSED", "This exception is already closed.");
  }
  const note = cleanText(input.note ?? "", "note", 1000);
  if (note.length < 3) throw new ApiError(400, "VALIDATION", "Say how the exception was cleared.");
  const resolvedAt = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.practiceException.update({
      where: { id: row.id },
      data: {
        status: input.outcome,
        resolutionNote: note,
        resolvedAt,
      },
    });
    await appendEvent(tx, {
      exceptionId: row.id,
      organizationId,
      kind: input.outcome,
      actorId: ctx.user.id,
      note,
    });
  });

  const refreshed = await prisma.practiceException.findUniqueOrThrow({
    where: { id: row.id },
    include: { events: { orderBy: { createdAt: "asc" } } },
  });
  return toExceptionDto(refreshed);
}

/** Reopen a closed exception for another look. The old close stays on the trail. */
export async function reopenException(
  ctx: AuthContext,
  id: string,
  note?: string | null,
): Promise<PracticeExceptionDto> {
  const { organizationId, row } = await requireException(ctx, id);
  await requireOrgRole(ctx, organizationId, "MEMBER");
  if (row.status !== "resolved" && row.status !== "dismissed") {
    throw new ApiError(409, "EXCEPTION_OPEN", "Only a closed exception can be reopened.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.practiceException.update({
      where: { id: row.id },
      data: { status: row.ownerId ? "assigned" : "open", resolutionNote: null, resolvedAt: null },
    });
    await appendEvent(tx, {
      exceptionId: row.id,
      organizationId,
      kind: "reopened",
      actorId: ctx.user.id,
      note: note?.trim() || "Reopened for review.",
    });
  });

  const refreshed = await prisma.practiceException.findUniqueOrThrow({
    where: { id: row.id },
    include: { events: { orderBy: { createdAt: "asc" } } },
  });
  return toExceptionDto(refreshed);
}

/** Add a progress note without changing the status. */
export async function noteException(ctx: AuthContext, id: string, note: string): Promise<PracticeExceptionDto> {
  const { organizationId, row } = await requireException(ctx, id);
  await requireOrgRole(ctx, organizationId, "MEMBER");
  const text = cleanText(note ?? "", "note", 1000);

  await prisma.practiceExceptionEvent.create({
    data: {
      exceptionId: row.id,
      organizationId,
      kind: "noted",
      actorId: ctx.user.id,
      note: text,
    },
  });

  const refreshed = await prisma.practiceException.findUniqueOrThrow({
    where: { id: row.id },
    include: { events: { orderBy: { createdAt: "asc" } } },
  });
  return toExceptionDto(refreshed);
}
