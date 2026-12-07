/**
 * Invoice GST oracle for `issuePracticeInvoice`.
 *
 * The dashboard redesign did not touch billing, but the invoice-issuance path
 * (`lib/server/practice-economics.ts`) computes a statutory tax amount and had
 * no test at all — `issuePracticeInvoice` appeared only in its own module. This
 * suite pins the arithmetic without a database: the persistence layer and the
 * two role guards are mocked, and every expected figure below is hand-computed.
 *
 * Conventions under test (see the module docs): money is integer paise, the GST
 * rate is a percentage of the taxable subtotal, and the total is exactly
 * `subtotal + tax` — no further rounding step.
 */

jest.mock("@/lib/db", () => ({
  prisma: {
    practiceTimeEntry: { findMany: jest.fn(), updateMany: jest.fn() },
    practiceInvoice: { create: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock("@/lib/server/engagement", () => ({
  requireEngagementRole: jest.fn(),
}));

jest.mock("@/lib/server/members", () => ({
  requireOrgRole: jest.fn(),
}));

jest.mock("@/lib/server/activity", () => ({
  logActivity: jest.fn(),
}));

import type { AuthContext } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { requireEngagementRole } from "@/lib/server/engagement";
import { issuePracticeInvoice } from "@/lib/server/practice-economics";

const findMany = prisma.practiceTimeEntry.findMany as unknown as jest.Mock;
const transaction = prisma.$transaction as unknown as jest.Mock;

/** Capture what the transaction actually writes. */
function mockTransaction(): { create: jest.Mock; updateMany: jest.Mock } {
  const tx = {
    practiceInvoice: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "inv_1", ...data })),
    },
    practiceTimeEntry: { updateMany: jest.fn(async () => ({ count: 1 })) },
  };
  transaction.mockImplementation(async (fn: (client: typeof tx) => unknown) => fn(tx));
  return { create: tx.practiceInvoice.create, updateMany: tx.practiceTimeEntry.updateMany };
}

const ctx = {
  user: { id: "usr_1", name: "Auditor", isAdmin: false },
  workspace: { id: "ws_1" },
  settings: {},
  organization: { id: "org_1" },
  organizationRole: "MANAGER",
  isAdmin: false,
} as unknown as AuthContext;

/** One billable entry worth exactly `minor` paise: minutes × rate / 60. */
function entryWorth(minor: number) {
  return { id: "entry_1", minutes: 60, ratePerHourMinor: minor, billable: true };
}

beforeEach(() => {
  jest.clearAllMocks();
  (requireEngagementRole as unknown as jest.Mock).mockResolvedValue({
    engagement: { id: "eng_1", organizationId: "org_1", name: "Acme" },
  });
});

describe("issuePracticeInvoice — GST and total", () => {
  it("applies the documented 18% default and adds it exactly once", async () => {
    // ₹10,000.00 = 1,000,000 paise. 18% = 180,000 paise. Total = 1,180,000.
    findMany.mockResolvedValue([entryWorth(1_000_000)]);
    const { create } = mockTransaction();

    await issuePracticeInvoice(ctx, { engagementId: "eng_1", issuedOn: "2026-01-01" });

    const data = create.mock.calls[0]![0].data;
    expect(data.subtotalMinor).toBe(1_000_000);
    expect(data.taxMinor).toBe(180_000);
    expect(data.totalMinor).toBe(1_180_000);
    // Additivity is the invariant that matters for a payable total.
    expect(data.totalMinor).toBe(data.subtotalMinor + data.taxMinor);
  });

  it("rounds a fractional paise result to the nearest paise", async () => {
    // 100,005 paise at 18% = 18,000.9 → 18,001 (not truncated to 18,000).
    findMany.mockResolvedValue([entryWorth(100_005)]);
    const { create } = mockTransaction();

    await issuePracticeInvoice(ctx, { engagementId: "eng_1", issuedOn: "2026-01-01" });

    const data = create.mock.calls[0]![0].data;
    expect(data.subtotalMinor).toBe(100_005);
    expect(data.taxMinor).toBe(18_001);
    expect(data.totalMinor).toBe(118_006);
  });

  it("honours an explicit rate and clamps it to the 0–28% range", async () => {
    findMany.mockResolvedValue([entryWorth(500_000)]);
    const { create } = mockTransaction();

    await issuePracticeInvoice(ctx, { engagementId: "eng_1", gstRatePct: 12 });
    expect(create.mock.calls[0]![0].data.taxMinor).toBe(60_000);

    create.mockClear();
    await issuePracticeInvoice(ctx, { engagementId: "eng_1", gstRatePct: 40 });
    // Clamped to 28%, not 40%: 500,000 × 28 / 100.
    expect(create.mock.calls[0]![0].data.taxMinor).toBe(140_000);
  });

  it("derives the due date from issuedOn + credit days", async () => {
    findMany.mockResolvedValue([entryWorth(100_000)]);
    const { create } = mockTransaction();

    await issuePracticeInvoice(ctx, { engagementId: "eng_1", issuedOn: "2026-01-01", creditDays: 15 });

    const data = create.mock.calls[0]![0].data;
    expect(data.issuedOn).toBe("2026-01-01");
    expect(data.dueDate).toBe("2026-01-16");
  });

  it("refuses to issue an invoice with no unbilled billable time", async () => {
    findMany.mockResolvedValue([]);
    const { create } = mockTransaction();

    await expect(issuePracticeInvoice(ctx, { engagementId: "eng_1" })).rejects.toMatchObject({
      status: 400,
      code: "NO_UNBILLED_TIME",
    });
    expect(create).not.toHaveBeenCalled();
  });

  it("does not bill entries that are not billable", async () => {
    // A single non-billable entry values at zero, so the subtotal guard fires.
    findMany.mockResolvedValue([{ id: "entry_1", minutes: 120, ratePerHourMinor: 1_000_000, billable: false }]);
    mockTransaction();

    await expect(issuePracticeInvoice(ctx, { engagementId: "eng_1" })).rejects.toMatchObject({
      code: "NO_UNBILLED_TIME",
    });
  });
});
