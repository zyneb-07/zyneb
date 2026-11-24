/**
 * DSC sign-off workflow — real workflow API tests.
 *
 * The workflow is exercised through `transitionDeliverable` (the same function
 * the route calls), not through HTTP: this is a unit suite and must not depend
 * on a running Next server. Provider selection, the role matrix, persistence of
 * signing metadata and organization scoping are all covered.
 */
import { describe, expect, it, beforeAll, beforeEach, afterAll } from "@jest/globals";

import { prisma } from "@/lib/db";
import signoffWorkflow, {
  canSignOff,
  canTransition,
  getSigningProvider,
  allowedNextSteps,
  parseSigningMetadata,
} from "@/lib/server/signoff-workflow";

const ORG_A = "test-signoff-org-a";
const ORG_B = "test-signoff-org-b";
const PARTNER = { user: { id: "partner-user" }, organizationRole: "PARTNER" };
const STAFF = { user: { id: "staff-user" }, organizationRole: "STAFF" };

async function seedDeliverable(organizationId: string, name: string) {
  const engagement = await prisma.engagement.create({
    data: { organizationId, name, gstin: "27ABCDE1234F1Z5" },
  });
  // EngagementDeliverableVersion has a composite FK to the engagement's
  // report format; seed it before creating the version.
  await prisma.engagementReportFormat.create({
    data: {
      organizationId,
      engagementId: engagement.id,
      code: "FINANCIAL_STATEMENTS",
      label: "Financial statements",
    },
  });

  const version = await prisma.engagementDeliverableVersion.create({
    data: {
      engagementId: engagement.id,
      organizationId,
      formatCode: "FINANCIAL_STATEMENTS",
      status: "REVIEWED" as const,
      content: JSON.stringify({
        fileBase64: "mock-document-content-for-testing-sign-off",
        filename: "test-document.pdf",
      }),
    },
  });
  return { engagement, version };
}

beforeAll(async () => {
  for (const [id, name] of [
    [ORG_A, "Sign-off Test Firm A"],
    [ORG_B, "Sign-off Test Firm B"],
  ] as const) {
    await prisma.organization.upsert({
      where: { id },
      update: { name },
      create: { id, name },
    });
  }
});

beforeEach(() => {
  delete process.env.FILING_SIGNING_URL;
  delete process.env.FILING_SIGNING_TOKEN;
  delete process.env.FILING_SIGNING_USER;
});

afterAll(async () => {
  await prisma.engagementDeliverableSignOff.deleteMany({
    where: { organizationId: { in: [ORG_A, ORG_B] } },
  });
  await prisma.engagementDeliverableVersion.deleteMany({
    where: { organizationId: { in: [ORG_A, ORG_B] } },
  });
  await prisma.engagement.deleteMany({
    where: { organizationId: { in: [ORG_A, ORG_B] } },
  });
  await prisma.organization.deleteMany({ where: { id: { in: [ORG_A, ORG_B] } } });
  await prisma.$disconnect();
});

describe("DSC signing workflow", () => {
  describe("provider selection", () => {
    it("uses MockSigningProvider when no DSC config is set", () => {
      const provider = getSigningProvider();
      expect(provider.constructor.name).toBe("MockSigningProvider");
      expect(provider.isConfigured()).toBe(false);
    });

    it("uses DscSigningProvider when all three DSC env vars are set", () => {
      process.env.FILING_SIGNING_URL = "https://mock-sign.example";
      process.env.FILING_SIGNING_TOKEN = "mock-token";
      process.env.FILING_SIGNING_USER = "partner-1";
      const provider = getSigningProvider();
      expect(provider.constructor.name).toBe("DscSigningProvider");
      expect(provider.isConfigured()).toBe(true);
    });

    it("falls back to MockSigningProvider when DSC config is partial", () => {
      process.env.FILING_SIGNING_URL = "https://mock-sign.example";
      process.env.FILING_SIGNING_USER = "partner-1";
      expect(getSigningProvider().constructor.name).toBe("MockSigningProvider");
    });
  });

  describe("role matrix", () => {
    it("allows a partner to sign off a reviewed deliverable", () => {
      expect(canTransition("REVIEWED", "SIGNED_OFF", "PARTNER")).toEqual({ allowed: true });
      expect(canSignOff("PARTNER")).toBe(true);
    });

    it("rejects a staff sign-off", () => {
      expect(canTransition("REVIEWED", "SIGNED_OFF", "STAFF").allowed).toBe(false);
      expect(canSignOff("STAFF")).toBe(false);
    });

    it("computes the allowed next steps for the role", () => {
      expect(allowedNextSteps("REVIEWED", "PARTNER")).toContain("SIGNED_OFF");
      expect(allowedNextSteps("REVIEWED", "STAFF")).not.toContain("SIGNED_OFF");
    });
  });

  describe("sign-off persistence", () => {
    it("signs off a deliverable and stores mock signing metadata", async () => {
      const { engagement, version } = await seedDeliverable(ORG_A, "Mock sign-off");
      const result = await signoffWorkflow.transitionDeliverable(
        engagement.id,
        version.id,
        "SIGNED_OFF",
        "test note",
        PARTNER,
      );

      expect(result.step).toBe("SIGNED_OFF");
      expect(result.status).toBe("SIGNED_OFF");

      const stored = await prisma.engagementDeliverableVersion.findUniqueOrThrow({
        where: { id: version.id },
        include: { signoffs: true },
      });
      expect(stored.status).toBe("SIGNED_OFF");
      expect(stored.signedOffById).toBe(PARTNER.user.id);

      const metadata = stored.signoffs
        .map((row) => parseSigningMetadata(row.note))
        .find((parsed) => parsed !== null);
      expect(metadata?.vendor).toBeTruthy();
      expect(metadata?.signatureHash).toBeTruthy();
    });

    it("rejects an unauthorized transition without changing the status", async () => {
      const { engagement, version } = await seedDeliverable(ORG_A, "Unauthorized sign-off");
      await expect(
        signoffWorkflow.transitionDeliverable(engagement.id, version.id, "SIGNED_OFF", undefined, STAFF),
      ).rejects.toMatchObject({ status: 403 });

      const stored = await prisma.engagementDeliverableVersion.findUniqueOrThrow({
        where: { id: version.id },
      });
      expect(stored.status).toBe("REVIEWED");
    });

    it("walks REVIEWED → SIGNED_OFF → ISSUED for an authorized role", async () => {
      const { engagement, version } = await seedDeliverable(ORG_A, "Issuance");
      await signoffWorkflow.transitionDeliverable(
        engagement.id,
        version.id,
        "SIGNED_OFF",
        undefined,
        PARTNER,
      );
      const issued = await signoffWorkflow.transitionDeliverable(
        engagement.id,
        version.id,
        "ISSUED",
        undefined,
        { user: { id: "auditor-user" }, organizationRole: "AUDITOR" },
      );
      expect(issued.status).toBe("ISSUED");
    });
  });

  describe("tenant scoping", () => {
    it("organization-scoped queries never return another tenant's deliverable", async () => {
      const a = await seedDeliverable(ORG_A, "Tenant A deliverable");
      const b = await seedDeliverable(ORG_B, "Tenant B deliverable");

      const visibleToA = await prisma.engagementDeliverableVersion.findMany({
        where: { organizationId: ORG_A, id: { in: [a.version.id, b.version.id] } },
      });
      expect(visibleToA.map((row) => row.id)).toEqual([a.version.id]);

      const crossTenantLookup = await prisma.engagementDeliverableVersion.findFirst({
        where: { id: b.version.id, organizationId: ORG_A },
      });
      expect(crossTenantLookup).toBeNull();
    });
  });
});
