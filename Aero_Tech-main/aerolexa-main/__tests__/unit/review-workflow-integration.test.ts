/**
 * DB-backed integration tests for the Sprint 3 review workflow.
 *
 * The pure policy is covered by `review-workflow.test.ts`; this suite proves the
 * properties that only a real database can show:
 *
 *  - a review request links to a real artifact on the right engagement,
 *  - submit → start → approve persists the expected statuses and ledger entries,
 *  - another firm's member cannot read the review (404, never a data leak),
 *  - approving a version that has since changed is refused.
 *
 * It runs against the configured Prisma database, like the retention suite.
 */

import type { AuthContext } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import {
  approveReview,
  createReviewRequest,
  getReviewDetail,
  startReview,
  submitReview,
} from "@/lib/server/reviews";

const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function ctxFor(args: {
  userId: string;
  workspaceId: string;
  organizationId: string;
  organizationRole: string;
}): AuthContext {
  const now = new Date();
  return {
    user: {
      id: args.userId,
      email: `${args.userId}@test.local`,
      name: args.userId,
      passwordHash: "x",
      workspaceId: args.workspaceId,
      profileRole: null,
      goals: null,
      organization: null,
      industry: null,
      experience: null,
      onboardedAt: null,
      emailVerifiedAt: null,
      phoneNumber: null,
      phoneVerifiedAt: null,
      state: null,
      country: null,
      sessionVersion: 1,
      mfaSecret: null,
      mfaPendingSecret: null,
      mfaEnabledAt: null,
      mfaRecoveryCodes: null,
      mfaLastUsedStep: null,
      isAdmin: false,
      createdAt: now,
      updatedAt: now,
    },
    workspace: { id: args.workspaceId, name: "Review IT Workspace", settings: null, createdAt: now, updatedAt: now },
    settings: { numberFormat: "comma", aiDemoMode: false },
    organization: {
      id: args.organizationId,
      name: "Review IT Org",
      gstin: null,
      partnerDigestLastSentOn: null,
      ownerId: null,
      settings: null,
      createdAt: now,
      updatedAt: now,
    },
    organizationRole: args.organizationRole,
    isAdmin: false,
  } as unknown as AuthContext;
}

async function seedMember(label: string, organizationId: string) {
  const user = await prisma.user.create({
    data: {
      email: `review-it-${label}-${suffix}@test.local`,
      name: label,
      passwordHash: "x",
      workspace: { create: { name: `Review IT ${label} ${suffix}` } },
    },
    include: { workspace: true },
  });
  await prisma.organizationMember.create({
    data: { organizationId, userId: user.id, role: "MEMBER" },
  });
  return { user, workspaceId: user.workspace!.id };
}

describe("Review workflow (DB-backed)", () => {
  let organizationId: string;
  let engagementId: string;
  let preparer: { userId: string; workspaceId: string };
  let approver: { userId: string; workspaceId: string };
  let outsider: { userId: string; workspaceId: string; organizationId: string };
  let preparerCtx: AuthContext;
  let approverCtx: AuthContext;

  beforeAll(async () => {
    const org = await prisma.organization.create({ data: { name: `Review IT ${suffix}` } });
    organizationId = org.id;

    const p = await seedMember("preparer", organizationId);
    const a = await seedMember("approver", organizationId);
    preparer = { userId: p.user.id, workspaceId: p.workspaceId };
    approver = { userId: a.user.id, workspaceId: a.workspaceId };

    const otherOrg = await prisma.organization.create({ data: { name: `Review IT outsider ${suffix}` } });
    const o = await seedMember("outsider", otherOrg.id);
    outsider = { userId: o.user.id, workspaceId: o.workspaceId, organizationId: otherOrg.id };

    preparerCtx = ctxFor({ ...preparer, organizationId, organizationRole: "MEMBER" });
    approverCtx = ctxFor({ ...approver, organizationId, organizationRole: "MEMBER" });

    const engagement = await prisma.engagement.create({
      data: {
        organizationId,
        name: `Review IT engagement ${suffix}`,
        code: `RIT-${suffix}`.slice(0, 20),
        status: "ACTIVE",
      },
    });
    engagementId = engagement.id;

    await prisma.engagementMember.createMany({
      data: [
        { organizationId, engagementId, userId: preparer.userId, practiceRole: "ASSISTANT", assignedById: approver.userId },
        { organizationId, engagementId, userId: approver.userId, practiceRole: "MANAGER", assignedById: approver.userId },
      ],
    });
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { id: { in: [organizationId, outsider.organizationId] } } });
    await prisma.workspace.deleteMany({ where: { name: { contains: suffix } } });
  });

  async function makeWorkingPaper(indexRef: string) {
    return prisma.workingPaper.create({
      data: {
        organizationId,
        engagementId,
        indexRef,
        title: `Working paper ${indexRef}`,
        status: "IN_REVIEW",
        version: 1,
        contentHash: "hash-1",
      },
    });
  }

  it("submits, starts review and approves, recording the workflow in the ledger", async () => {
    const wp = await makeWorkingPaper("A-100");
    const created = await createReviewRequest(preparerCtx, engagementId, {
      artifactType: "workingPaper",
      artifactId: wp.id,
      dueDate: null,
      priority: "HIGH",
    });
    expect(created.status).toBe("DRAFT");
    expect(created.versionReference).toContain("hash-1");

    const submitted = await submitReview(preparerCtx, engagementId, created.id);
    expect(submitted.status).toBe("SUBMITTED_FOR_REVIEW");
    expect(submitted.submittedById).toBe(preparer.userId);

    const started = await startReview(approverCtx, engagementId, created.id);
    expect(started.status).toBe("REVIEW_IN_PROGRESS");

    const approved = await approveReview(approverCtx, engagementId, created.id, "Reviewed and agreed.");
    expect(approved.status).toBe("APPROVED");
    expect(approved.decidedAt).not.toBeNull();

    const ledger = await prisma.engagementChangeLog.findMany({
      where: { engagementId, targetType: "reviewRequest", targetId: created.id },
    });
    const actions = ledger.map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["REVIEW_CREATED", "REVIEW_SUBMITTED", "REVIEW_APPROVED"]));
  });

  it("refuses approval when the artifact changed after submission", async () => {
    const wp = await makeWorkingPaper("A-200");
    const created = await createReviewRequest(preparerCtx, engagementId, {
      artifactType: "workingPaper",
      artifactId: wp.id,
    });
    await submitReview(preparerCtx, engagementId, created.id);
    await startReview(approverCtx, engagementId, created.id);

    // The preparer edits the paper after the reviewer started.
    await prisma.workingPaper.update({
      where: { id: wp.id },
      data: { version: 2, contentHash: "hash-2" },
    });

    await expect(approveReview(approverCtx, engagementId, created.id, "ship it")).rejects.toMatchObject({
      status: 409,
      code: "STALE_VERSION",
    });
  });

  it("returns 404 (not 403) when another firm asks for the review", async () => {
    const wp = await makeWorkingPaper("A-300");
    const created = await createReviewRequest(preparerCtx, engagementId, {
      artifactType: "workingPaper",
      artifactId: wp.id,
    });

    const outsiderCtx = ctxFor({
      userId: outsider.userId,
      workspaceId: outsider.workspaceId,
      organizationId: outsider.organizationId,
      organizationRole: "MEMBER",
    });

    await expect(getReviewDetail(outsiderCtx, engagementId, created.id)).rejects.toMatchObject({ status: 404 });
  });
});
