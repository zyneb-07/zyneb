import { createHash } from "node:crypto";
import { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

/**
 * Compliance evidence envelope.
 *
 * A regulated action writes this row in the same transaction as the action, so
 * a rolled-back action cannot leave orphan evidence. The chain is scoped to
 * the organization/workspace and commits to the previous row's payload hash.
 *
 * `environment` is deliberately explicit. `reference` and `simulation` are not
 * production evidence; `verification` records what was and was not checked.
 */
export const evidenceEnvironmentSchema = z.enum([
  "reference",
  "simulation",
  "sandbox",
  "production",
]);

export const complianceEvidenceInputSchema = z
  .object({
    organizationId: z.string().min(1).nullable().optional(),
    workspaceId: z.string().min(1).nullable().optional(),
    bookId: z.string().min(1).nullable().optional(),
    actorId: z.string().min(1),
    action: z.string().min(1),
    provider: z.string().min(1),
    environment: evidenceEnvironmentSchema,
    referenceKind: z.string().min(1),
    payload: z.unknown(),
    response: z.unknown().optional(),
    artifacts: z.array(z.unknown()).optional(),
    verification: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export type ComplianceEvidenceInput = z.infer<typeof complianceEvidenceInputSchema>;

export type EvidenceDb = Pick<Prisma.TransactionClient, "complianceEvidence">;

export function sha256Json(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value ?? null)).digest("hex");
}

/**
 * Persist one evidence row. Callers should pass a transaction client so the
 * evidence and the regulated action commit or roll back together.
 */
export async function appendComplianceEvidence(db: EvidenceDb, input: ComplianceEvidenceInput) {
  const parsed = complianceEvidenceInputSchema.parse(input);
  const previous = await db.complianceEvidence.findFirst({
    where: {
      organizationId: parsed.organizationId ?? null,
      workspaceId: parsed.workspaceId ?? null,
    },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    select: { payloadHash: true },
  });

  return db.complianceEvidence.create({
    data: {
      organizationId: parsed.organizationId ?? null,
      workspaceId: parsed.workspaceId ?? null,
      bookId: parsed.bookId ?? null,
      actorId: parsed.actorId,
      action: parsed.action,
      provider: parsed.provider,
      environment: parsed.environment,
      referenceKind: parsed.referenceKind,
      payloadHash: sha256Json(parsed.payload),
      responseHash: parsed.response === undefined ? null : sha256Json(parsed.response),
      previousHash: previous?.payloadHash ?? null,
      artifacts: parsed.artifacts as Prisma.InputJsonValue | undefined,
      verification: parsed.verification as Prisma.InputJsonValue | undefined,
      occurredAt: new Date(),
    },
  });
}

/** Evidence for one workspace, newest first; used by the audit read path. */
export async function listComplianceEvidence(input: {
  organizationId?: string | null;
  workspaceId: string;
  bookId?: string | null;
  limit?: number;
}) {
  return prisma.complianceEvidence.findMany({
    where: {
      workspaceId: input.workspaceId,
      ...(input.organizationId ? { organizationId: input.organizationId } : {}),
      ...(input.bookId ? { bookId: input.bookId } : {}),
    },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    take: Math.min(Math.max(input.limit ?? 100, 1), 500),
  });
}
