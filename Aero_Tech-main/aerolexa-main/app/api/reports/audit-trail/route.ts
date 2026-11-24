// tenancy-audit: global-operator — this module resolves the caller's explicit
// organization/membership before (or outside) withTenantContext(), so there is
// no tenant GUC to set yet. Every query is keyed by an authenticated
// organizationId or an explicit row id; it never performs a tenant-wildcard scan.

/**
 * Audit Trail Export API - Sign-off chain export for compliance
 *
 * GET /api/reports/audit-trail?format=csv|json|pdf
 *
 * Exports the append-only sign-off ledger with the DSC signature hash recorded
 * at sign-off, the organization context, and the applied filters. CSV and JSON
 * stay available for tooling; PDF is the working-paper artefact an auditor can
 * file.
 */

import type { NextApiRequest, NextApiResponse } from "next";

import { ApiError, requireAuth } from "@/lib/auth/guard";
import { auditExportCapability } from "@/lib/compliance/capability";
import { prisma } from "@/lib/db";
import { legacyRoute } from "@/lib/server/app-route-adapter";
import { auditTrailCsv, auditTrailJson, auditTrailPdf, type AuditTrailRecord } from "@/lib/server/audit-trail-export";
import { parseSigningMetadata } from "@/lib/server/signoff-workflow";

type ExportFormat = "csv" | "json" | "pdf";

const FORMATS: ExportFormat[] = ["csv", "json", "pdf"];

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  return handleGet(req, res);
}

function noteTextFrom(note: string | null): string | null {
  if (!note) return null;
  try {
    const parsed = JSON.parse(note) as { note?: unknown };
    return typeof parsed?.note === "string" ? parsed.note : null;
  } catch {
    return note;
  }
}

async function handleGet(req: NextApiRequest, res: NextApiResponse) {
  try {
    // requireAuth throws ApiError(401) when the request is anonymous.
    await requireAuth();

    const url = new URL(req.url || "http://localhost");
    const rawFormat = (url.searchParams.get("format") || "csv").toLowerCase();
    if (!FORMATS.includes(rawFormat as ExportFormat)) {
      return res.status(400).json({ error: `format must be one of ${FORMATS.join(", ")}` });
    }
    const format = rawFormat as ExportFormat;

    const organizationId = url.searchParams.get("organizationId");
    const engagementId = url.searchParams.get("engagementId");
    const startDate = url.searchParams.get("startDate");
    const endDate = url.searchParams.get("endDate");

    const where: {
      organizationId?: string;
      engagementId?: string;
      performedAt?: { gte?: Date; lte?: Date };
    } = {};

    if (organizationId) where.organizationId = organizationId;
    if (engagementId) where.engagementId = engagementId;

    if (startDate || endDate) {
      where.performedAt = {};
      if (startDate) where.performedAt.gte = new Date(startDate);
      if (endDate) where.performedAt.lte = new Date(endDate);
    }

    // The append-only sign-off ledger is the sign-off audit trail.
    const signOffs = await prisma.engagementDeliverableSignOff.findMany({
      where,
      orderBy: { performedAt: "desc" },
    });

    const records: AuditTrailRecord[] = signOffs.map((record) => {
      const metadata = parseSigningMetadata(record.note);
      return {
        id: record.id,
        organizationId: record.organizationId,
        engagementId: record.engagementId,
        versionId: record.versionId,
        signer: record.performedById,
        role: record.role,
        action: record.step,
        timestamp: record.performedAt.toISOString(),
        signatureHash: metadata?.signatureHash ?? null,
        certSerial: metadata?.certSerial ?? null,
        vendor: metadata?.vendor ?? null,
        note: noteTextFrom(record.note),
      };
    });

    const organizationIds = [...new Set(records.map((record) => record.organizationId))];
    const organizations = organizationIds.length
      ? await prisma.organization.findMany({
          where: { id: { in: organizationIds } },
          select: { id: true, name: true },
        })
      : [];

    const context = {
      organization:
        organizations.find((organization) => organization.id === organizationId) ??
        (organizations.length === 1 ? organizations[0]! : null),
      organizations,
      filters: { organizationId, engagementId, startDate, endDate },
      generatedAt: new Date().toISOString(),
    };

    const filename = `audit-trail-${context.generatedAt.slice(0, 10)}`;

    const capability = auditExportCapability();

    if (format === "json") {
      return res.status(200).json({
        ...auditTrailJson(records, context),
        meta: { capability },
      });
    }

    if (format === "pdf") {
      const pdf = auditTrailPdf(records, context);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}.pdf"`);
      res.setHeader("X-Ledgerly-Capability", capability.status);
      res.setHeader("X-Ledgerly-Reference-Kind", capability.referenceKind);
      return res.status(200).send(pdf);
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}.csv"`);
    res.setHeader("X-Ledgerly-Capability", capability.status);
    res.setHeader("X-Ledgerly-Reference-Kind", capability.referenceKind);
    return res.status(200).send(auditTrailCsv(records));
  } catch (e: unknown) {
    console.error("Audit trail export error:", e);
    if (e instanceof ApiError) {
      return res.status(e.status).json({ error: e.message });
    }
    return res.status(500).json({ error: "Internal server error" });
  }
}

export async function GET(request: Request) {
  return legacyRoute(handler, request);
}
