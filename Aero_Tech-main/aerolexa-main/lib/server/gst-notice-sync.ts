/**
 * GST notice sync adapter.
 *
 * Pulls notices from a configured portal/GSP JSON endpoint (GST_NOTICE_SYNC_URL)
 * and upserts them into the workspace notice register by (gstin, noticeNumber).
 * Amounts in the payload are RUPEES (decimals); stored rows are paise.
 *
 * The sync only creates/updates descriptive fields and the response due date.
 * It never resets the firm's workflow status, priority or assignee on an
 * existing notice. With no URL configured it returns a readable 503.
 */

import { z } from "zod";

import { ApiError } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { stringifyJson } from "@/lib/json";
import {
  AUTHORITY_LEVELS,
  NOTICE_PRIORITIES,
  NOTICE_STATUSES,
  NOTICE_TYPES,
} from "@/lib/notice-constants";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected ISO date yyyy-mm-dd");
const nonNegative = z.number().finite().nonnegative().optional().default(0);

const portalNoticeSchema = z.object({
  noticeNumber: z.string().trim().min(1),
  noticeDate: isoDate,
  noticeType: z.string().trim().min(1).optional().default("other"),
  authorityLevel: z.string().trim().min(1).optional().default("proper-officer"),
  authorityName: z.string().trim().min(1).optional().default("GST authority"),
  authorityJurisdiction: z.string().trim().min(1).optional().default("Unspecified jurisdiction"),
  gstin: z
    .string()
    .trim()
    .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/i, "Invalid GSTIN"),
  entityName: z.string().trim().min(1),
  period: z.string().trim().nullable().optional(),
  financialYear: z.string().trim().nullable().optional(),
  subject: z.string().trim().min(1),
  description: z.string().trim().optional().default(""),
  sections: z.array(z.string()).optional().default([]),
  rules: z.array(z.string()).optional().default([]),
  /** Rupees (decimal), converted to paise on store. */
  demandedTax: nonNegative,
  demandedInterest: nonNegative,
  demandedPenalty: nonNegative,
  responseDueDate: isoDate,
  status: z.string().trim().optional(),
  priority: z.string().trim().optional(),
  assignedTo: z.string().trim().nullable().optional(),
  tags: z.array(z.string()).optional().default([]),
  bookId: z.string().trim().nullable().optional(),
});

export type PortalNoticeInput = z.infer<typeof portalNoticeSchema>;

const payloadSchema = z.union([
  z.array(portalNoticeSchema),
  z.object({ notices: z.array(portalNoticeSchema) }),
]);

function pick<T extends readonly string[]>(allowed: T, value: string | undefined, fallback: T[number]): T[number] {
  const normalized = (value ?? "").trim().toLowerCase();
  return (allowed as readonly string[]).includes(normalized) ? (normalized as T[number]) : fallback;
}

/** Validate a portal payload (`[...]` or `{ notices: [...] }`). Pure. */
export function parsePortalNoticePayload(raw: unknown): PortalNoticeInput[] {
  const parsed = payloadSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const where = first?.path.join(".") || "payload";
    throw new ApiError(400, "VALIDATION", `Invalid notice payload at ${where}: ${first?.message ?? "bad shape"}`);
  }
  return Array.isArray(parsed.data) ? parsed.data : parsed.data.notices;
}

/** Shape one parsed notice as a Prisma create row. Pure. */
export function portalNoticeToRow(
  workspaceId: string,
  input: PortalNoticeInput,
  resolvedBookId: string | null,
) {
  return {
    workspaceId,
    bookId: resolvedBookId,
    noticeNumber: input.noticeNumber.trim(),
    noticeDate: input.noticeDate,
    noticeType: pick(NOTICE_TYPES, input.noticeType, "other"),
    authorityLevel: pick(AUTHORITY_LEVELS, input.authorityLevel, "proper-officer"),
    authorityName: input.authorityName,
    authorityJurisdiction: input.authorityJurisdiction,
    gstin: input.gstin.trim().toUpperCase(),
    entityName: input.entityName,
    period: input.period ?? null,
    financialYear: input.financialYear ?? null,
    subject: input.subject,
    description: input.description ?? "",
    sections: stringifyJson(input.sections ?? []),
    rules: stringifyJson(input.rules ?? []),
    demandedTax: Math.round((input.demandedTax ?? 0) * 100),
    demandedInterest: Math.round((input.demandedInterest ?? 0) * 100),
    demandedPenalty: Math.round((input.demandedPenalty ?? 0) * 100),
    responseDueDate: input.responseDueDate,
    status: pick(NOTICE_STATUSES, input.status, "received"),
    assignedTo: input.assignedTo ?? null,
    priority: pick(NOTICE_PRIORITIES, input.priority, "medium"),
    tags: stringifyJson(input.tags ?? []),
  };
}

export interface NoticeSyncResult {
  fetched: number;
  created: number;
  updated: number;
}

/** Pull notices from the configured source and upsert them into a workspace. */
export async function syncGstNotices(
  workspaceId: string,
  deps: { fetchImpl?: typeof fetch } = {},
): Promise<NoticeSyncResult> {
  const env = serverEnv();
  const url = env.GST_NOTICE_SYNC_URL.trim();
  if (!url) {
    throw new ApiError(
      503,
      "GST_NOTICE_SYNC_NOT_CONFIGURED",
      "Notice sync is not configured. Set GST_NOTICE_SYNC_URL (and GST_NOTICE_SYNC_TOKEN if the source needs auth).",
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), env.GST_NOTICE_SYNC_TIMEOUT_MS);
  let raw: unknown;
  try {
    const headers: Record<string, string> = { accept: "application/json" };
    if (env.GST_NOTICE_SYNC_TOKEN) headers.authorization = `Bearer ${env.GST_NOTICE_SYNC_TOKEN}`;
    const response = await (deps.fetchImpl ?? fetch)(url, {
      method: "GET",
      headers,
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new ApiError(
        502,
        "GST_NOTICE_SYNC_FAILED",
        `Notice source returned HTTP ${response.status}.`,
      );
    }
    raw = await response.json().catch(() => {
      throw new ApiError(502, "GST_NOTICE_SYNC_FAILED", "Notice source returned invalid JSON.");
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      502,
      "GST_NOTICE_SYNC_FAILED",
      `Notice sync request failed: ${err instanceof Error ? err.message : "unknown error"}`,
    );
  } finally {
    clearTimeout(timer);
  }

  const records = parsePortalNoticePayload(raw);
  let created = 0;
  let updated = 0;

  for (const input of records) {
    let resolvedBookId: string | null = null;
    if (input.bookId) {
      const book = await prisma.book.findFirst({
        where: { id: input.bookId, workspaceId },
        select: { id: true },
      });
      resolvedBookId = book?.id ?? null;
    }

    const row = portalNoticeToRow(workspaceId, input, resolvedBookId);
    const existing = await prisma.gstNotice.findFirst({
      where: { workspaceId, gstin: row.gstin, noticeNumber: row.noticeNumber },
      select: { id: true },
    });

    if (existing) {
      await prisma.gstNotice.update({
        where: { id: existing.id },
        data: {
          noticeDate: row.noticeDate,
          noticeType: row.noticeType,
          authorityLevel: row.authorityLevel,
          authorityName: row.authorityName,
          authorityJurisdiction: row.authorityJurisdiction,
          entityName: row.entityName,
          period: row.period,
          financialYear: row.financialYear,
          subject: row.subject,
          description: row.description,
          sections: row.sections,
          rules: row.rules,
          demandedTax: row.demandedTax,
          demandedInterest: row.demandedInterest,
          demandedPenalty: row.demandedPenalty,
          responseDueDate: row.responseDueDate,
          tags: row.tags,
          ...(resolvedBookId ? { bookId: resolvedBookId } : {}),
        },
      });
      updated += 1;
    } else {
      await prisma.gstNotice.create({ data: row });
      created += 1;
    }
  }

  return { fetched: records.length, created, updated };
}
