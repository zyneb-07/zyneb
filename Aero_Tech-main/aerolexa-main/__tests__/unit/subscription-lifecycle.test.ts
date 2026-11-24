/**
 * BIL-10: subscription lifecycle, usage metering and webhook idempotency.
 *
 * Exercises the real billing module against the database. Recorded Razorpay
 * fixtures provide the raw bodies for signature verification; the lifecycle is
 * driven through `transitionSubscription`, which is the same path the webhook
 * and operator actions use.
 */
import { describe, expect, it, beforeAll, afterAll } from "@jest/globals";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {
  handleRazorpayWebhookEvent,
  prisma,
  recordUsage,
  timingSafeEqualHex,
  transitionSubscription,
  verifyWebhookSignature,
} from "@/lib/server/billing";

const SECRET = "test_razorpay_webhook_secret";
const STAMP = Date.now();
const FIXTURE_DIR = path.join(process.cwd(), "__tests__", "fixtures", "razorpay", "webhooks");

let workspaceId = "";

function fixture(name: string): string {
  return fs.readFileSync(path.join(FIXTURE_DIR, `${name}.raw`), "utf8");
}
function sign(body: string): string {
  return createHmac("sha256", SECRET).update(body).digest("hex");
}

beforeAll(async () => {
  process.env.RAZORPAY_WEBHOOK_SECRET = SECRET;
  const workspace = await prisma.workspace.create({ data: { name: `Billing lifecycle ${STAMP}` } });
  workspaceId = workspace.id;
});

afterAll(async () => {
  await prisma.usageMetric.deleteMany({ where: { workspaceId } });
  await prisma.subscriptionTransition.deleteMany({ where: { workspaceId } });
  await prisma.webhookEvent.deleteMany({ where: { id: { startsWith: `evt_lifecycle_${STAMP}` } } });
  await prisma.workspace.deleteMany({ where: { id: workspaceId } });
  await prisma.$disconnect();
});

describe("BIL-10: subscription lifecycle", () => {
  it("trialing → active → past_due → active → cancelled → active", async () => {
    const trial = await transitionSubscription(workspaceId, "trialing", "active", {
      actor: "customer",
      reason: "payment captured",
      prorationAmount: 49900,
    });
    expect(trial.to).toBe("active");
    expect(trial.prorationAmount).toBe(49900);

    await transitionSubscription(workspaceId, "active", "past_due", { actor: "system" });
    await transitionSubscription(workspaceId, "past_due", "active", { actor: "system" });
    await transitionSubscription(workspaceId, "active", "cancelled", {
      actor: "customer",
      reason: "cancel",
    });
    await transitionSubscription(workspaceId, "cancelled", "active", {
      actor: "customer",
      reason: "reactivate",
    });

    const rows = await prisma.subscriptionTransition.findMany({
      where: { workspaceId },
      orderBy: { timestamp: "asc" },
    });
    expect(rows.map((row) => `${row.fromStatus}->${row.toStatus}`)).toEqual([
      "trialing->active",
      "active->past_due",
      "past_due->active",
      "active->cancelled",
      "cancelled->active",
    ]);
    expect(rows[0]?.prorationAmount).toBe(49900);
  });

  it("rejects an invalid transition", async () => {
    await expect(
      transitionSubscription(workspaceId, "trialing", "cancelled", { actor: "customer" }),
    ).rejects.toThrow(/Invalid transition/);
  });

  it("records usage idempotently for the same source", async () => {
    const usage = {
      workspaceId,
      metricName: "filings",
      unit: "filing",
      count: 1,
      sourceId: `filing_${STAMP}`,
    };
    const first = await recordUsage(usage);
    const second = await recordUsage(usage);

    expect(second.id).toBe(first.id);
    expect(second.count).toBe(2);
    expect(await prisma.usageMetric.count({ where: { workspaceId } })).toBe(1);
  });

  it("verifies Razorpay signatures and rejects forged ones", () => {
    const body = fixture("trial_started");
    expect(verifyWebhookSignature(body, sign(body))).toBe(true);
    expect(verifyWebhookSignature(body, sign(`${body} `))).toBe(false);
    expect(verifyWebhookSignature(fixture("payment_forged_sig"), "deadbeef")).toBe(false);
    expect(timingSafeEqualHex(sign(body), sign(body))).toBe(true);
  });

  it("acknowledges a replayed webhook without applying it twice", async () => {
    const eventId = `evt_lifecycle_${STAMP}_captured`;
    const first = await handleRazorpayWebhookEvent(eventId, "payment.captured", {});
    const replay = await handleRazorpayWebhookEvent(eventId, "payment.captured", {});
    expect(first.applied).toBe(true);
    expect(replay.applied).toBe(false);
  });
});
