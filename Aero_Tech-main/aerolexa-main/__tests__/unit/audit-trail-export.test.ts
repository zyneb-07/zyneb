import {
  auditTrailCsv,
  auditTrailJson,
  auditTrailPdf,
  summarizeAuditTrail,
  type AuditTrailRecord,
} from "@/lib/server/audit-trail-export";

const records: AuditTrailRecord[] = [
  {
    id: "so_2",
    organizationId: "org_1",
    engagementId: "eng_1",
    versionId: "ver_1",
    signer: "user_a",
    role: "PARTNER",
    action: "SIGN_OFF",
    timestamp: "2026-04-02T10:00:00.000Z",
    signatureHash: "abc123",
    certSerial: "SER-1",
    vendor: "remote",
    note: "approved",
  },
  {
    id: "so_1",
    organizationId: "org_1",
    engagementId: "eng_1",
    versionId: "ver_1",
    signer: "user_b",
    role: "MANAGER",
    action: "SUBMIT",
    timestamp: "2026-04-01T09:00:00.000Z",
    signatureHash: null,
    certSerial: null,
    vendor: null,
    note: "contains, comma",
  },
];

describe("audit trail export", () => {
  it("summarizes signature coverage and the timeline", () => {
    expect(summarizeAuditTrail(records)).toMatchObject({
      totalRecords: 2,
      signOffs: 1,
      signedRecords: 1,
      unsignedRecords: 1,
      distinctSigners: 2,
      firstEventAt: "2026-04-01T09:00:00.000Z",
      lastEventAt: "2026-04-02T10:00:00.000Z",
      organizations: ["org_1"],
      engagements: ["eng_1"],
    });
  });

  it("quotes CSV fields and includes the signature hash column", () => {
    const csv = auditTrailCsv(records);
    const [header] = csv.split("\n");

    expect(header).toContain("Signature Hash");
    expect(csv).toContain('"abc123"');
    expect(csv).toContain('"contains, comma"');
  });

  it("carries organization context and summary in JSON", () => {
    const payload = auditTrailJson(records, {
      organization: { id: "org_1", name: "Sharma & Co" },
      filters: { organizationId: "org_1" },
      generatedAt: "2026-04-03T00:00:00.000Z",
    });

    expect(payload.metadata.totalRecords).toBe(2);
    expect(payload.metadata.organization?.name).toBe("Sharma & Co");
    expect(payload.metadata.filters.organizationId).toBe("org_1");
    expect(payload.metadata.summary.signedRecords).toBe(1);
    expect(payload.data[0]!.signatureHash).toBe("abc123");
  });

  it("renders a PDF with the organization and signature hash", () => {
    const raw = auditTrailPdf(records, {
      organization: { id: "org_1", name: "Sharma & Co" },
      generatedAt: "2026-04-03T00:00:00.000Z",
    }).toString("latin1");

    expect(raw.startsWith("%PDF-1.4")).toBe(true);
    expect(raw).toContain("AUDIT TRAIL");
    expect(raw).toContain("Sharma & Co");
    expect(raw).toContain("abc123");
  });
});
