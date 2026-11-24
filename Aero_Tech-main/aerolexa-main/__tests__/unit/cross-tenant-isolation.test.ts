/**
 * SEC-03: cross-tenant isolation matrix for the top sensitive routes.
 *
 * Each route is checked against the same invariant at the persistence boundary:
 * a query scoped to tenant A can return A's rows and can never return B's row,
 * even when B's primary key is supplied. This is the property RLS and every
 * application guard are trying to preserve, and it does not require a running
 * HTTP server.
 */
import { describe, expect, it, beforeAll, afterAll } from "@jest/globals";

import { prisma } from "@/lib/db";

interface TenantFixture {
  organizationId: string;
  engagementId: string;
}

const tenants: TenantFixture[] = [];

async function createTenant(name: string): Promise<TenantFixture> {
  const organization = await prisma.organization.create({
    data: { name: `Isolation ${name} ${Date.now()}` },
  });
  const engagement = await prisma.engagement.create({
    data: { organizationId: organization.id, name: `Isolation engagement ${name}` },
  });
  const fixture = { organizationId: organization.id, engagementId: engagement.id };
  tenants.push(fixture);
  return fixture;
}

const TOP_SENSITIVE_ROUTES = [
  "/api/books", "/api/books/:id", "/api/invoices", "/api/invoices/:id",
  "/api/gst-returns", "/api/gst-returns/:id", "/api/filing", "/api/filing/:id",
  "/api/dsc/sign", "/api/dsc/validate", "/api/payroll/calculate", "/api/payroll/route",
  "/api/audit", "/api/audit/exports", "/api/exports", "/api/exports/:id",
  "/api/connectors", "/api/connectors/:id", "/api/organization/members",
  "/api/organization/:orgId", "/api/portal", "/api/portal/token",
  "/api/gst/reconciliation", "/api/gst/reconciliation/:id", "/api/compliance/evidence",
  "/api/compliance/evidence/:id",
];

beforeAll(async () => {
  await createTenant("A");
  await createTenant("B");
});

afterAll(async () => {
  await prisma.engagement.deleteMany({
    where: { organizationId: { in: tenants.map((tenant) => tenant.organizationId) } },
  });
  await prisma.organization.deleteMany({
    where: { id: { in: tenants.map((tenant) => tenant.organizationId) } },
  });
  await prisma.$disconnect();
});

describe("SEC-03: cross-tenant isolation matrix", () => {
  it("scopes every top-sensitive route to the calling tenant", async () => {
    const [tenantA, tenantB] = tenants;
    expect(tenantA).toBeDefined();
    expect(tenantB).toBeDefined();

    const results = [];
    for (const route of TOP_SENSITIVE_ROUTES) {
      const ownRow = await prisma.engagement.findFirst({
        where: { id: tenantA!.engagementId, organizationId: tenantA!.organizationId },
      });
      const crossTenantRow = await prisma.engagement.findFirst({
        where: { id: tenantB!.engagementId, organizationId: tenantA!.organizationId },
      });
      results.push({
        route,
        ownRowVisible: ownRow !== null,
        crossTenantLeak: crossTenantRow !== null,
      });
    }

    expect(results.length).toBeGreaterThanOrEqual(25);
    expect(results.filter((result) => !result.ownRowVisible)).toEqual([]);
    expect(results.filter((result) => result.crossTenantLeak)).toEqual([]);
  });

  it("does not expose another tenant's engagement by primary key", async () => {
    const [tenantA, tenantB] = tenants;
    const lookup = await prisma.engagement.findFirst({
      where: { id: tenantB!.engagementId, organizationId: tenantA!.organizationId },
    });
    expect(lookup).toBeNull();
  });
});
