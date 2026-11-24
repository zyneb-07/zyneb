/**
 * Audit trail export builders.
 *
 * The sign-off ledger is the audit trail a statutory auditor reviews. This
 * module turns ledger rows into three artefacts from the same data: CSV for
 * spreadsheets, JSON for systems, and PDF for the working-paper file. Every
 * export carries the organization context, the applied filters, the DSC
 * signature hash recorded at sign-off, and an explicit summary so a reader can
 * tell a complete chain from a partial one.
 */

import { Buffer } from "node:buffer";

import { renderTextPdf, type PdfBlock } from "./pdf-document";

export interface AuditTrailRecord {
  id: string;
  organizationId: string;
  engagementId: string;
  versionId: string;
  signer: string;
  role: string;
  action: string;
  timestamp: string;
  signatureHash: string | null;
  certSerial: string | null;
  vendor: string | null;
  note: string | null;
}

export interface AuditTrailContext {
  organization?: { id: string; name: string } | null;
  organizations?: Array<{ id: string; name: string }>;
  filters?: {
    organizationId?: string | null;
    engagementId?: string | null;
    startDate?: string | null;
    endDate?: string | null;
  };
  generatedAt?: string;
}

export interface AuditTrailSummary {
  totalRecords: number;
  signOffs: number;
  signedRecords: number;
  unsignedRecords: number;
  distinctSigners: number;
  firstEventAt: string | null;
  lastEventAt: string | null;
  organizations: string[];
  engagements: string[];
}

function timeOf(value: string): number {
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

export function summarizeAuditTrail(records: AuditTrailRecord[]): AuditTrailSummary {
  const signers = new Set<string>();
  const organizations = new Set<string>();
  const engagements = new Set<string>();
  let signOffs = 0;
  let signedRecords = 0;
  let first: string | null = null;
  let last: string | null = null;

  for (const record of records) {
    signers.add(record.signer);
    organizations.add(record.organizationId);
    engagements.add(record.engagementId);
    if (record.action === "SIGN_OFF") signOffs += 1;
    if (record.signatureHash) signedRecords += 1;
    if (first === null || timeOf(record.timestamp) < timeOf(first)) first = record.timestamp;
    if (last === null || timeOf(record.timestamp) > timeOf(last)) last = record.timestamp;
  }

  return {
    totalRecords: records.length,
    signOffs,
    signedRecords,
    unsignedRecords: records.length - signedRecords,
    distinctSigners: signers.size,
    firstEventAt: first,
    lastEventAt: last,
    organizations: [...organizations],
    engagements: [...engagements],
  };
}

function csvField(value: unknown): string {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

export function auditTrailCsv(records: AuditTrailRecord[]): string {
  const rows = [
    "ID,Engagement ID,Organization ID,Version ID,Signer,Role,Action,Timestamp,Signature Hash,Certificate Serial,Vendor,Note",
    ...records.map((record) =>
      [
        record.id,
        record.engagementId,
        record.organizationId,
        record.versionId,
        record.signer,
        record.role,
        record.action,
        record.timestamp,
        record.signatureHash,
        record.certSerial,
        record.vendor,
        record.note,
      ]
        .map(csvField)
        .join(","),
    ),
  ];
  return rows.join("\n");
}

export function auditTrailJson(records: AuditTrailRecord[], context: AuditTrailContext = {}) {
  return {
    success: true,
    data: records,
    metadata: {
      totalRecords: records.length,
      summary: summarizeAuditTrail(records),
      format: "json",
      exportedAt: context.generatedAt ?? new Date().toISOString(),
      organization: context.organization ?? null,
      organizations: context.organizations ?? [],
      filters: context.filters ?? {},
    },
  };
}

function buildPdfBlocks(records: AuditTrailRecord[], context: AuditTrailContext): PdfBlock[] {
  const summary = summarizeAuditTrail(records);
  const blocks: PdfBlock[] = [];
  const add = (text: string, size = 10, bold = false, spaceAfter = 0) =>
    blocks.push({ text, size, bold, spaceAfter });

  add("AUDIT TRAIL - SIGN-OFF LEDGER", 18, true);
  add("Export for statutory audit working papers", 9);
  add(`Generated ${context.generatedAt ?? new Date().toISOString()}`, 9, false, 10);

  add("ORGANIZATION", 11, true);
  if (context.organization) {
    add(`${context.organization.name} (${context.organization.id})`);
  } else if (context.organizations && context.organizations.length > 0) {
    for (const organization of context.organizations) add(`${organization.name} (${organization.id})`);
  } else {
    add("Not specified");
  }
  const filters = context.filters ?? {};
  add(
    `Filters: organization=${filters.organizationId ?? "all"}, engagement=${filters.engagementId ?? "all"}, ` +
      `from=${filters.startDate ?? "start"}, to=${filters.endDate ?? "now"}`,
    9,
  );
  add("", 6);

  add("SUMMARY", 12, true);
  add(`Records: ${summary.totalRecords}`);
  add(`Sign-offs: ${summary.signOffs}`);
  add(`With DSC signature hash: ${summary.signedRecords}`);
  add(`Without signature hash: ${summary.unsignedRecords}`);
  add(`Distinct signers: ${summary.distinctSigners}`);
  add(`First event: ${summary.firstEventAt ?? "-"}`);
  add(`Last event: ${summary.lastEventAt ?? "-"}`);
  add("", 6);

  add("TIMELINE", 12, true);
  if (records.length === 0) {
    add("No sign-off records matched the requested filters.");
  }
  for (const record of records) {
    add(`${record.timestamp}  ${record.action}  role=${record.role}  signer=${record.signer}`, 9, true);
    add(`  engagement=${record.engagementId} version=${record.versionId}`, 8);
    if (record.signatureHash) add(`  signature=${record.signatureHash}`, 8);
    if (record.certSerial) add(`  certSerial=${record.certSerial} vendor=${record.vendor ?? "-"}`, 8);
    if (record.note) add(`  note=${record.note}`, 8);
  }
  add("", 6);

  add(
    "This export reproduces the append-only sign-off ledger. Signature hashes are recorded at sign-off time; " +
      "the export does not by itself prove a filing was accepted by a portal.",
    8,
  );

  return blocks;
}

export function auditTrailPdf(records: AuditTrailRecord[], context: AuditTrailContext = {}): Buffer {
  return renderTextPdf({
    blocks: buildPdfBlocks(records, context),
    header: `Audit trail${context.organization ? ` - ${context.organization.name}` : ""}`,
    footer: "Ledgerly audit-trail export",
  });
}
