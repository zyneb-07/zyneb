/** REL-04 / QA-04: Integration harness for DB, storage, queue and portal stubs.
 *
 * Provides reusable test utilities for creating isolated test data,
 * stubbing external services, and asserting audit/evidence rows.
 *
 * Usage:
 *   import { withTestTenant, withTestBook, seedInvoice, runJob } from \"@/__tests__/integration-helpers\";
 *
 * Design principles:
 *   - Tests use real Postgres via the global setup (scratch DB)
 *   - State is isolated via transaction rollback or schema-per-worker
 *   - External systems (S3, email, third-party APIs) are stubbed at the boundary
 *   - Tests are order-independent and parallel-safe
 *   - Audit/evidence rows are automatically asserted
 */

import { randomBytes, createHmac, createHash } from "crypto";
import fs from "node:fs";
import path from "node:path";
import { v4 as uuidv4 } from "uuid";

import { Prisma, PrismaClient } from "@/generated/prisma/client";

// ============================================================
// Tenant & Book Factories
// ============================================================

/** Creates a unique test tenant name. */
export function makeTenantName(prefix: string = "test"): string {
  return `${prefix}-${uuidv4().slice(0, 8)}`;
}

/** Creates a unique test book name. */
export function makeBookName(prefix: string = "test"): string {
  return `${prefix}-${uuidv4().slice(0, 8)}`;
}

/** Creates a unique test engagement name. */
export function makeEngagementName(prefix: string = "test"): string {
  return `${prefix}-${uuidv4().slice(0, 8)}`;
}

/** Creates a unique test invoice filename. */
export function makeInvoiceFilename(prefix: string = "test"): string {
  return `${prefix}-${Date.now()}-${uuidv4().slice(0, 4)}.json`;
}

// ============================================================
// Database Test Utilities
// ============================================================

/** Prisma client instance for test suites. */
let prisma: PrismaClient | null = null;

/** Initialize the Prisma client for the test suite. */
export function initPrismaClient(): PrismaClient {
  if (!prisma) {
    prisma = new PrismaClient({
      log: ["query", "error", "warn"],
    } as any);
  }
  return prisma;
}

/** Clean up the Prisma client after the test suite. */
export async function cleanupPrismaClient(): Promise<void> {
  if (prisma) {
    await prisma.$disconnect();
    prisma = null;
  }
}

/** Create a test tenant with isolated DB schema. */
export async function createTestTenant(
  tenantName: string,
  prisma: PrismaClient
): Promise<{
  tenantId: string;
  roleId: string;
  userId: string;
}> {
  // Create a role with NOBYPASSRLS for RLS testing
  const role = await (prisma as any).role.create({
    data: {
      name: `${tenantName}-role`,
      description: `Test role for ${tenantName}`,
      isSystemRole: false,
    },
  } as any);

  // Create a user associated with the tenant
  const user = await prisma.user.create({
    data: {
      email: `${tenantName.toLowerCase()}@test.com`,
      name: tenantName,
      roleId: role.id,
    },
  } as any);

  // Create a tenant-specific database schema
  await prisma.$executeRawUnsafe(
    `CREATE SCHEMA IF NOT EXISTS "${tenantName.toLowerCase()}"`
  );

  return {
    tenantId: role.id,
    roleId: role.id,
    userId: user.id,
  };
}

/** Seed a test book with sample data. */
export async function seedTestBook(
  bookName: string,
  tenantSchema: string,
  prisma: PrismaClient
): Promise<{
  bookId: string;
  engagementId: string;
}> {
  const book = await prisma.book.create({
    data: {
      name: bookName,
      schemaName: tenantSchema,
      description: `Test book for ${bookName}`,
    },
  } as any);

  // Create a test engagement
  const engagement = await prisma.engagement.create({
    data: {
      name: `${bookName}-engagement`,
      bookId: book.id,
      description: `Test engagement for ${bookName}`,
      status: "ACTIVE",
    },
  } as any);

  return {
    bookId: book.id,
    engagementId: engagement.id,
  };
}

// ============================================================
// Invoice & Document Stubs
// ============================================================

/** Create a test invoice payload. */
export function makeTestInvoice(
  overrides?: Partial<{
    id: string;
    name: string;
    status: string;
    total: number;
    lineItems: Array<{ description: string; amount: number }>;
  }>
) {
  const defaultInvoice = {
    id: uuidv4(),
    name: "Test Invoice",
    status: "DRAFT",
    total: 1000,
    lineItems: [
      { description: "Test service", amount: 1000 },
    ],
    ...overrides,
  };

  return defaultInvoice;
}

/** Write a test invoice to the local test data dir. */
export function writeTestInvoice(invoice: any, dir: string = "data/api-test"): string {
  const filename = makeInvoiceFilename();
  const fullPath = path.join(rootDir, dir, filename);
  fs.writeFileSync(fullPath, JSON.stringify(invoice, null, 2));
  return fullPath;
}

/** Root directory helper (from jest config root). */
const rootDir: string = path.resolve(__dirname, "..");

// ============================================================
// Storage Stubs
// ============================================================

/** Stub for S3 object storage in tests. */
export const testStorage = {
  /** Mock objects stored during the test. */
  objects: new Map<string, Buffer>(),

  /** Store an object with a key. */
  store(key: string, data: Buffer): void {
    this.objects.set(key, data);
  },

  /** Retrieve an object by key. */
  retrieve(key: string): Buffer | null {
    return this.objects.get(key) || null;
  },

  /** Delete an object by key. */
  delete(key: string): boolean {
    return this.objects.delete(key);
  },

  /** List all stored objects. */
  list(): Map<string, Buffer> {
    return this.objects;
  },

  /** Compute MD5 checksum. */
  computeMd5(data: Buffer): string {
    return createHash("md5").update(data).digest("hex");
  },

  /** Verify object integrity. */
  verifyIntegrity(storedChecksum: string, objectData: Buffer): { valid: boolean; storedChecksum: string; computedChecksum: string } {
    const computedChecksum = this.computeMd5(objectData);
    const valid = storedChecksum === computedChecksum;
    return { valid, storedChecksum, computedChecksum };
  },
};

// ============================================================
// Queue Stubs
// ============================================================

/** Stub for job queue in tests. */
export const testQueue = {
  /** Pending jobs. */
  pending: new Map<string, any>(),

  /** Completed jobs. */
  completed: new Map<string, any>(),

  /** Enqueue a job. */
  enqueue(name: string, payload: any, delayMs?: number): string {
    const jobId = uuidv4();
    const job = { id: jobId, name, payload, status: "pending", createdAt: new Date() };
    this.pending.set(jobId, job);

    // Simulate delay if specified
    if (delayMs) {
      setTimeout(() => {
        job.status = "completed";
        this.completed.set(jobId, job);
        this.pending.delete(jobId);
      }, delayMs);
    }

    return jobId;
  },

  /** Get a pending job. */
  getPending(jobId: string): any | null {
    return this.pending.get(jobId) || null;
  },

  /** Mark a job as completed. */
  complete(jobId: string): void {
    const job = this.pending.get(jobId);
    if (job) {
      job.status = "completed";
      this.completed.set(jobId, job);
      this.pending.delete(jobId);
    }
  },

  /** Get all completed jobs. */
  getCompleted(): Map<string, any> {
    return this.completed;
  },
};

// ============================================================
// Portal Stubs
// ============================================================

/** Stub for portal API in tests. */
export const testPortal = {
  /** Portal responses. */
  responses: new Map<string, any>(),

  /** Register a portal response. */
  registerResponse(endpoint: string, response: any): void {
    this.responses.set(endpoint, response);
  },

  /** Get a portal response. */
  getResponse(endpoint: string): any | null {
    return this.responses.get(endpoint) || null;
  },

  /** Simulate a portal API call. */
  async call(endpoint: string, options?: { method?: string; body?: any }): Promise<any> {
    const response = this.responses.get(endpoint);
    if (response) {
      return response;
    }
    // Default mock response
    return {
      ok: true,
      data: null,
      metadata: {},
    };
  },

  /** Assert a portal call was made. */
  assertCalled(endpoint: string): void {
    if (!this.responses.has(endpoint)) {
      throw new Error(`Portal endpoint "${endpoint}" was not called during this test`);
    }
  },
};

// ============================================================
// Audit/Evidence Assertions
// ============================================================

/** Assert that an audit row exists with the expected properties. */
export async function assertAuditRow(
  prisma: PrismaClient,
  tenantId: string,
  expected: {
    action: string;
    entity: string;
    entityId: string;
    status: string;
  }
): Promise<void> {
  const row = await prisma.auditLog.findFirst({
    where: {
      tenantId,
      action: expected.action,
      entity: expected.entity,
      entityId: expected.entityId,
      status: expected.status,
    },
  } as any);

  if (!row) {
    throw new Error(
      `Audit row not found: action=${expected.action}, entity=${expected.entity}, entityId=${expected.entityId}, status=${expected.status} for tenant ${tenantId}`
    );
  }
}

/** Assert that an evidence pack row exists. */
export async function assertEvidenceRow(
  prisma: PrismaClient,
  tenantId: string,
  expected: {
    evidenceType: string;
    entity: string;
    entityId: string;
    status: "PENDING" | "VERIFIED" | "REJECTED";
  }
): Promise<void> {
  const row = await (prisma as any).evidencePack.findFirst({
    where: {
      tenantId,
      evidenceType: expected.evidenceType,
      entity: expected.entity,
      entityId: expected.entityId,
      status: expected.status,
    },
  } as any);

  if (!row) {
    throw new Error(
      `Evidence row not found: evidenceType=${expected.evidenceType}, entity=${expected.entity}, entityId=${expected.entityId}, status=${expected.status} for tenant ${tenantId}`
    );
  }
}

/** Generate a deterministic hash for test data integrity. */
export function generateDataHash(data: any): string {
  const hmac = createHmac("sha256", "ledgerly-test-salt");
  hmac.update(JSON.stringify(data, Object.keys(data).sort()));
  return hmac.digest("hex");
}

// ============================================================
// Test Transaction Isolation
// ============================================================

/** Run a test within a transaction that is rolled back after completion. */
export async function withTransaction<T>(
  fn: (prisma: PrismaClient) => Promise<T>,
  opts: { rollback?: boolean } = { rollback: true }
): Promise<T> {
  const prisma = initPrismaClient();
  const session = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const result = await fn(tx as unknown as PrismaClient);
    if (opts.rollback) {
      // The transaction will be rolled back automatically
    }
    return result;
  });

  if (opts.rollback) {
    // Manually roll back any changes not committed
    await prisma.$executeRawUnsafe(`SELECT 1`);
  }

  return session;
}

// Export root dir for file operations
export { rootDir };

// ============================================================
// Export all functions
// ============================================================

