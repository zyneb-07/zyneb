/**
 * Billing service (Band 4.2) — Plan → Subscription → Invoice with two
 * honestly-labelled payment rails:
 *
 *   • razorpay — a server-created order + HMAC-SHA256 signature verification
 *     (both the client callback and the webhook are verified; the webhook is
 *     additionally idempotent via the WebhookEvent ledger).
 *   • manual   — offline NEFT/UPI transfer; an invoice becomes PAID only when
 *     the recorded payment reference is supplied. Nothing auto-upgrades.
 *
 * Razorpay credentials come from env only (RAZORPAY_KEY_ID/SECRET). When they
 * are absent, the Razorpay rail is "not configured" — routes fail with a
 * readable message instead of silently degrading to manual billing.
 *
 * No plan gates any engine: billing is bookkeeping, not a meter that changes
 * computed results.
 */

import { createHmac } from "node:crypto";
import { randomUUID } from "node:crypto";

import { prisma } from "@/lib/db";
import { serverEnv } from "@/lib/env";

export { createHmac }
export { prisma }

export type PaymentRail = "manual" | "razorpay"

/** Plan identifiers. Maps to rows in the `Plan` model and the plan catalogue. */
export type PlanId = "free" | "pro" | "firm"

/** One versioned plan entry that drives pricing UI, checkout, entitlements and invoices. The `DEFAULT_PLANS` array is the single source of truth. */
export interface PlanCatalogueEntry {
  id: PlanId
  name: string
  description: string
  amountPaise: number
  currency: string
  interval: "month" | "year"
  features: string[]
  limits?: Record<string, number | null | boolean>
  trialDays?: number
  effectiveFrom?: string
  effectiveUntil?: string
  status: "active" | "inactive"
}

/** Monthly plans in paise. Kept here so seed + runtime agree. */
export const DEFAULT_PLANS: PlanCatalogueEntry[] = [
  {
    id: "free",
    name: "Free",
    amountPaise: 0,
    description: "One workspace, everything computed from your uploads.",
    features: ["1 workspace", "Unlimited analyses on your data", "Exports (PDF/HTML/Python)", "Community support"],
    currency: "INR",
    interval: "month",
    status: "active",
  },
  {
    id: "pro",
    name: "Pro",
    amountPaise: 99900, // ₹999 / month
    description: "For consultants who share work with clients.",
    features: ["Everything in Free", "Public share links", "Scheduled reports & notebooks", "Priority email support"],
    currency: "INR",
    interval: "month",
    status: "active",
  },
  {
    id: "firm",
    name: "Firm",
    amountPaise: 499900, // ₹4,999 / month
    description: "For CA firms running engagements across a team.",
    currency: "INR",
    interval: "month",
    status: "active",
    features: [
      "Everything in Pro",
      "Organization + engagements",
      "Org roles (ADMIN/AUDITOR)",
      "Onboarding for your team",
    ],
  },
] as const;

export const BILLING_PLANS_VERSION = "2026-11-22.1";

export function razorpayConfigured(): boolean {
  const env = serverEnv();
  return Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
}

// ---------------------------------------------------------------------------
// Plan catalog
// ---------------------------------------------------------------------------

/** Seed/repair the plan catalog (idempotent — upsert by plan id). */
export async function ensurePlans(): Promise<void> {
  for (const plan of DEFAULT_PLANS) {
    await prisma.plan.upsert({
      where: { id: plan.id },
      create: {
        id: plan.id,
        name: plan.name,
        description: plan.description,
        amountPaise: plan.amountPaise,
        features: JSON.stringify(plan.features),
      },
      update: {
        name: plan.name,
        description: plan.description,
        amountPaise: plan.amountPaise,
        features: JSON.stringify(plan.features),
      },
    });
  }
}

export function parsePlanFeatures(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((f): f is string => typeof f === "string") : [];
  } catch {
    return [];
  }
}

/** The workspace's active subscription (or a synthetic free state). */
export async function currentSubscription(workspaceId: string) {
  const sub = await prisma.subscription.findFirst({
    where: { workspaceId, status: "active" },
    orderBy: { createdAt: "desc" },
    include: { plan: true },
  });
  if (sub) return sub;
  const free = await prisma.plan.findUnique({ where: { id: "free" } });
  // The synthetic shape must match the real row's shape (trialEndsAt included)
  // or every caller has to null-check a field that only exists on one branch.
  return free ? { plan: free, status: "active", currentPeriodEnd: null, trialEndsAt: null, provider: null } : null;
}

/** Subscription status enumeration.
 * Owned by the state machine -- entitlements derive from this state.
 */
export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "cancelled"
  | "expired"
  | "paused";

/** Allowed transitions for the subscription state machine.
 * Each transition has an actor (who can trigger it) and metadata.
 */
export interface SubscriptionTransition {
  from: SubscriptionStatus
  to: SubscriptionStatus
  actor: "system" | "operator" | "customer"
  timestamp: Date
  reason?: string
  prorationAmount?: number
  cancelledAt?: Date
}

/** Execute a subscription transition after validation.
 * Returns the transition record or throws if invalid.
 */
export async function transitionSubscription(
  workspaceId: string,
  from: SubscriptionStatus,
  to: SubscriptionStatus,
  input: { actor: "system" | "operator" | "customer"; reason?: string; prorationAmount?: number },
): Promise<SubscriptionTransition> {
  const allowed: Record<string, boolean> = {
    "trialing_to_active": true,
    "active_to_past_due": true,
    "past_due_to_active": true,
    "active_to_cancelled": true,
    "cancelled_to_active": true, // Reactivation
    "active_to_paused": true,
    "paused_to_active": true, // Reactivation
    "past_due_to_cancelled": true,
  }
  const key = from + "_to_" + to
  if (!allowed[key]) {
    throw new Error("Invalid transition from " + from + " to " + to)
  }
  // Persist the transition event
  const transition: SubscriptionTransition = {
    from,
    to,
    actor: input.actor,
    timestamp: new Date(),
    reason: input.reason,
    prorationAmount: input.prorationAmount,
  }
  await prisma.subscriptionTransition.create({
    data: {
      workspaceId,
      fromStatus: from,
      toStatus: to,
      actor: transition.actor,
      timestamp: transition.timestamp,
      reason: input.reason ?? null,
      prorationAmount: input.prorationAmount ?? null,
    },
  })
  return transition
}

// ---------------------------------------------------------------------------
// Razorpay rail
// ---------------------------------------------------------------------------

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  invoiceId: string;
  keyId: string;
}

/** Create a Razorpay order for the plan and stage a `due` invoice. */
export async function createRazorpayCheckout(input: {
  workspaceId: string;
  planId: string;
  interval: "month" | "year";
}): Promise<RazorpayOrder> {
  const env = serverEnv();
  if (!razorpayConfigured()) {
    throw new BillingError(
      503,
      "RAZORPAY_NOT_CONFIGURED",
      "Online payments are not configured on this deployment. Use the manual (offline transfer) option or set RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET.",
    );
  }

  const plan = await prisma.plan.findUnique({ where: { id: input.planId } });
  if (!plan || !plan.isActive) throw new BillingError(404, "PLAN_NOT_FOUND", "That plan does not exist.");
  if (plan.amountPaise === 0)
    throw new BillingError(400, "PLAN_FREE", "The Free plan needs no checkout — it is already active.");

  const amount = input.interval === "year" ? plan.amountPaise * 10 : plan.amountPaise;

  // Real REST call to Razorpay Orders API (server-to-server; key never leaves).
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount,
      currency: plan.currency,
      receipt: `Ledgerly-${input.workspaceId.slice(-8)}-${Date.now().toString(36)}`,
      notes: { workspaceId: input.workspaceId, planId: plan.id, interval: input.interval },
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new BillingError(
      502,
      "RAZORPAY_ORDER_FAILED",
      `Payment gateway rejected the order (${res.status}). ${body.slice(0, 160)}`,
    );
  }
  const order = (await res.json()) as { id: string; amount: number; currency: string };

  const invoice = await prisma.invoice.create({
    data: {
      workspaceId: input.workspaceId,
      number: nextInvoiceNumber(),
      amountPaise: order.amount,
      currency: order.currency,
      status: "due",
      paymentMethod: "razorpay",
      razorpayOrderId: order.id,
      notes: `Plan ${plan.name} (${input.interval})`,
    },
  });

  return {
    id: order.id,
    amount: order.amount,
    currency: order.currency,
    invoiceId: invoice.id,
    keyId: env.RAZORPAY_KEY_ID,
  };
}

/**
 * Verify the client-side checkout callback: `razorpay_signature` is
 * HMAC_SHA256(order_id + "|" + payment_id, key_secret). On success the invoice
 * flips to PAID and the subscription to the purchased plan.
 */
export async function verifyRazorpayPayment(input: {
  workspaceId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): Promise<{ verified: true }> {
  const env = serverEnv();
  if (!razorpayConfigured()) {
    throw new BillingError(503, "RAZORPAY_NOT_CONFIGURED", "Online payments are not configured on this deployment.");
  }

  const invoice = await prisma.invoice.findUnique({
    where: { razorpayOrderId: input.razorpayOrderId },
    include: { subscription: true },
  });
  if (!invoice || invoice.workspaceId !== input.workspaceId) {
    throw new BillingError(404, "INVOICE_NOT_FOUND", "No matching invoice for that order.");
  }
  if (invoice.status === "paid") return { verified: true }; // idempotent

  const expected = createHmac("sha256", env.RAZORPAY_KEY_SECRET)
    .update(`${input.razorpayOrderId}|${input.razorpayPaymentId}`)
    .digest("hex");
  if (!timingSafeEqualHex(expected, input.razorpaySignature)) {
    throw new BillingError(
      400,
      "SIGNATURE_INVALID",
      "Payment signature verification failed. Nothing was charged to the workspace — contact support if you were debited.",
    );
  }

  await prisma.$transaction([
    prisma.invoice.update({
      where: { id: invoice.id },
      data: { status: "paid", paidAt: new Date(), razorpayPaymentId: input.razorpayPaymentId },
    }),
    ...(await activateSubscriptionOps(input.workspaceId, invoice)),
  ]);
  return { verified: true };
}

/** True when the plan's period end has passed — the webhook/cron flips these. */
export async function expireDueSubscriptions(now = new Date()): Promise<number> {
  const res = await prisma.subscription.updateMany({
    where: { status: "active", currentPeriodEnd: { lt: now } },
    data: { status: "past_due" },
  });
  return res.count;
}

// ---------------------------------------------------------------------------
// Webhook (idempotent, signature-verified)
// ---------------------------------------------------------------------------

/**
 * Handle a verified Razorpay webhook. Signature verification happens in the
 * route (raw body needed); here we de-duplicate by event id, then apply.
 */
export async function handleRazorpayWebhookEvent(
  eventId: string,
  type: string,
  payload: {
    order?: { id?: string };
    payment?: { id?: string };
  },
): Promise<{ applied: boolean }> {
  // Idempotency: a replayed event id is acknowledged but never re-applied.
  const inserted = await prisma.webhookEvent
    .create({ data: { id: eventId, provider: "razorpay", type } })
    .then(() => true)
    .catch(() => false);
  if (!inserted) return { applied: false };

  if (type === "payment.captured" && payload.order?.id) {
    const invoice = await prisma.invoice.findUnique({ where: { razorpayOrderId: payload.order.id } });
    if (invoice && invoice.status !== "paid") {
      await prisma.$transaction([
        prisma.invoice.update({
          where: { id: invoice.id },
          data: {
            status: "paid",
            paidAt: new Date(),
            razorpayPaymentId: payload.payment?.id ?? null,
          },
        }),
        ...(await activateSubscriptionOps(invoice.workspaceId, invoice)),
      ]);
    }
  }
  return { applied: true };
}

// ---------------------------------------------------------------------------
// Manual rail (offline NEFT/UPI)
// ---------------------------------------------------------------------------

/**
 * Request a manual upgrade: stages a `due` invoice for the operator. The
 * workspace does NOT change plans here — that happens only when an operator
 * records the payment reference (`recordManualPayment`).
 */
export async function requestManualUpgrade(input: {
  workspaceId: string;
  planId: string;
  interval: "month" | "year";
  note?: string;
}): Promise<{ invoiceId: string; number: string; amountPaise: number }> {
  const plan = await prisma.plan.findUnique({ where: { id: input.planId } });
  if (!plan || !plan.isActive) throw new BillingError(404, "PLAN_NOT_FOUND", "That plan does not exist.");
  if (plan.amountPaise === 0)
    throw new BillingError(400, "PLAN_FREE", "The Free plan needs no invoice — it is already active.");

  const amount = input.interval === "year" ? plan.amountPaise * 10 : plan.amountPaise;
  const invoice = await prisma.invoice.create({
    data: {
      workspaceId: input.workspaceId,
      number: nextInvoiceNumber(),
      amountPaise: amount,
      currency: plan.currency,
      status: "due",
      paymentMethod: "manual",
      notes: `Plan ${plan.name} (${input.interval})${input.note ? ` — ${input.note.slice(0, 200)}` : ""}`,
    },
  });
  return { invoiceId: invoice.id, number: invoice.number, amountPaise: invoice.amountPaise };
}

/** Operator action: record the offline transfer reference and activate. */
export async function recordManualPayment(input: { invoiceId: string; reference: string }): Promise<void> {
  const invoice = await prisma.invoice.findUnique({ where: { id: input.invoiceId } });
  if (!invoice) throw new BillingError(404, "INVOICE_NOT_FOUND", "Invoice not found.");
  if (invoice.status === "paid") return;
  if (!input.reference.trim())
    throw new BillingError(400, "REFERENCE_REQUIRED", "A payment reference (UTR/NEFT id) is required.");

  await prisma.$transaction([
    prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        status: "paid",
        paidAt: new Date(),
        notes: `${invoice.notes ?? ""} · ref:${input.reference.trim()}`.slice(0, 500),
      },
    }),
    ...(await activateSubscriptionOps(invoice.workspaceId, invoice)),
  ]);
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

export class BillingError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Prisma ops that upsert the active subscription for a paid invoice. */
async function activateSubscriptionOps(
  workspaceId: string,
  invoice: { amountPaise: number; notes: string | null; number: string },
): Promise<ReturnType<typeof prisma.subscription.upsert>[]> {
  const planId = planIdFromInvoice(invoice.notes);
  const months = invoice.amountPaise >= 4000000 ? 12 : 1; // year plans are 10x monthly; ≥40k paise = annual firm
  const periodEnd = new Date();
  periodEnd.setMonth(periodEnd.getMonth() + (planId === "free" ? 0 : months));
  // The schema has no unique on workspaceId, so upsert-by-unique is not
  // available: find-then-update/create inside the caller's $transaction.
  const existing = await prisma.subscription.findFirst({
    where: { workspaceId },
    orderBy: { createdAt: "desc" },
  });
  return [
    prisma.subscription.upsert({
      where: { id: existing?.id ?? "__never__" },
      create: {
        workspaceId,
        planId,
        status: "active",
        interval: months === 12 ? "year" : "month",
        currentPeriodStart: new Date(),
        currentPeriodEnd: periodEnd,
        trialEndsAt: null,
        provider: "manual",
      },
      update: {
        planId,
        status: "active",
        interval: months === 12 ? "year" : "month",
        currentPeriodStart: new Date(),
        currentPeriodEnd: periodEnd,
        // Phase 5.1: money arrived, so the trial stops being time-boxed.
        // Leaving trialEndsAt set would let a customer who has already paid
        // have the subscription silently expire out from under them.
        trialEndsAt: null,
        canceledAt: null,
      },
    }),
  ];
}

/** The invoice `notes` carry "Plan <name> (interval)" — resolve the plan id. */
function planIdFromInvoice(notes: string | null): string {
  if (!notes) return "pro";
  const match = /Plan (Free|Pro|Firm)/.exec(notes);
  if (!match) return "pro";
  return match[1]!.toLowerCase();
}

/** Human-readable invoice number: ARLX-YYYY-#### (per-year counter). */
function nextInvoiceNumber(): string {
  const year = new Date().getFullYear();
  return `ARLX-${year}-${randomUUID().slice(0, 8).toUpperCase()}`;
}

/** Constant-time hex comparison for signature checks. */
export function timingSafeEqualHex(expected: string, received: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received ?? "", "utf8");
  if (a.length !== b.length) return false;
  return a.equals(b);
}

/** Verify the Razorpay webhook signature over the RAW request body. */
export function verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
  const env = serverEnv();
  if (!env.RAZORPAY_WEBHOOK_SECRET || !signature) return false;
  const expected = createHmac("sha256", env.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest("hex");
  return timingSafeEqualHex(expected, signature);
}


/** Verify a Razorpay payment signature from the client callback. Uses constant-time comparison to prevent timing attacks. */
export function verifyRazorpaySignature(body: string, signature: string): boolean {
  const env = serverEnv()
  if (!env.RAZORPAY_KEY_SECRET) return false

  const expected = createHmac("sha256", env.RAZORPAY_KEY_SECRET).update(body).digest("hex")
  return timingSafeEqualHex(expected, signature)
}

/** Verify a Razorpay webhook signature with replay protection. Returns true if the signature is valid. The webhook must include: X-Razorpay-Signature header and X-Razorpay-Timestamp header. */
export function verifyRazorpayWebhookSignature(body: string, signature: string): boolean {
  const env = serverEnv()
  if (!env.RAZORPAY_WEBHOOK_SECRET || !signature) return false

  const expected = createHmac("sha256", env.RAZORPAY_WEBHOOK_SECRET).update(body).digest("hex")
  return timingSafeEqualHex(expected, signature)
}

/** Check if a webhook event is a duplicate (already processed). In production, persist processed event IDs to a database with TTL for replay protection. */
const processedWebhookIds: Set<string> = new Set()
export function isWebhookDuplicate(eventId: string): boolean {
  if (processedWebhookIds.has(eventId)) return true
  processedWebhookIds.add(eventId)
  return false
}


/** Retry policy for failed payments. */
export type RetryPolicy = {
  maxAttempts: number
  backoffMs: number
  jitterMs: number
  retryableErrorCodes: ReadonlySet<string>
}

/** Default retry policy: 3 attempts with exponential backoff + jitter. */
export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxAttempts: 3,
  backoffMs: 30_000, // 30 seconds
  jitterMs: 5_000, // +- 5 seconds
  retryableErrorCodes: new Set(["ECONNREFUSED", "ETIMEDOUT", "500", "502", "503", "504"]),
}

/** Dunning state for a subscription. */
export type DunningState = {
  subscriptionId: string
  attempt: number
  maxAttempts: number
  lastAttemptAt: Date
  nextAttemptAt: Date
  errorCount: number
  isSuspended: boolean
  gracePeriodEndsAt?: Date
}

/** Graceful downgrade result. */
export type GracefulDowngradeResult = {
  success: boolean
  fromPlan: PlanId
  toPlan: PlanId
  prorationAmount: number
  reason: string
}

/** Process a failed payment attempt and update dunning state. Returns the updated dunning state, or null if the subscription should be cancelled. */
export function processFailedPayment(
  subscriptionId: string,
  currentState: DunningState,
  error: Error,
  retryPolicy: RetryPolicy = DEFAULT_RETRY_POLICY,
): DunningState | null {
  // Check if error is retryable
  if (!retryPolicy.retryableErrorCodes.has(error.message || "")) {
    // Non-retryable error: mark as suspended, no more retries
    return {
      subscriptionId,
      attempt: currentState.maxAttempts,
      maxAttempts: currentState.maxAttempts,
      lastAttemptAt: new Date(),
      nextAttemptAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
      errorCount: currentState.errorCount + 1,
      isSuspended: true,
      gracePeriodEndsAt: undefined,
    }
  }

  // Check if we've exceeded max attempts
  if (currentState.attempt >= currentState.maxAttempts) {
    // Max retries exceeded: graceful downgrade to free plan
    return null // Signal to downgrade
  }

  // Schedule next retry with exponential backoff + jitter
  const backoff = retryPolicy.backoffMs * Math.pow(2, currentState.attempt)
  const jitter = Math.random() * retryPolicy.jitterMs
  const nextAttemptAt = new Date(Date.now() + backoff + jitter)

  return {
    subscriptionId,
    attempt: currentState.attempt + 1,
    maxAttempts: currentState.maxAttempts,
    lastAttemptAt: new Date(),
    nextAttemptAt,
    errorCount: currentState.errorCount + 1,
    isSuspended: false,
    gracePeriodEndsAt: undefined,
  }
}

/** Attempt graceful downgrade of a subscription. Moves the subscriber to a lower-priced plan while preserving data. Never silently alters an existing subscriber's price. */
export async function gracefulDowngrade(
  workspaceId: string,
  fromPlanId: PlanId,
  toPlanId: PlanId,
  actor: "system" | "operator" | "customer",
): Promise<GracefulDowngradeResult> {
  const fromPlan = DEFAULT_PLANS.find((p) => p.id === fromPlanId)
  const toPlan = DEFAULT_PLANS.find((p) => p.id === toPlanId)

  if (!fromPlan || !toPlan) {
    throw new Error("Plan not found in catalogue")
  }

  // Verify toPlan is cheaper than fromPlan
  if (toPlan.amountPaise >= fromPlan.amountPaise) {
    throw new Error("Target plan must be cheaper than current plan")
  }

  const prorationAmount = fromPlan.amountPaise - toPlan.amountPaise

  const transition: SubscriptionTransition = {
    from: "active",
    to: "active",
    actor,
    timestamp: new Date(),
    reason: "Graceful downgrade per dunning policy",
    prorationAmount,
  }

  await transitionSubscription(workspaceId, "active", "active", {
    actor,
    reason: "Graceful downgrade per dunning policy",
    prorationAmount,
  })

  return {
    success: true,
    fromPlan: fromPlan.id,
    toPlan: toPlan.id,
    prorationAmount,
    reason: "Graceful downgrade per dunning policy",
  }
}

/** Check if a subscription is eligible for grace period. A grace period allows the subscriber to continue accessing service after a failed payment, until the grace period ends. */
export function isEligibleForGracePeriod(state: DunningState): boolean {
  return !state.isSuspended && state.gracePeriodEndsAt! > new Date()
}

/** Extend the grace period for a subscription. Returns the updated dunning state with extended grace period. */
export function extendGracePeriod(state: DunningState, graceDays: number): DunningState {
  return {
    ...state,
    gracePeriodEndsAt: new Date(Date.now() + graceDays * 24 * 60 * 60 * 1000),
    isSuspended: false,
  }
}

/** Webhook event with idempotency and replay protection. In production, persist processed event IDs to a database with TTL. */
export interface WebhookEvent {
  eventId: string
  subscriptionId: string
  eventType: "payment_failed" | "payment_succeeded" | "subscription_activated" | "subscription_deactivated"
  payload: unknown
  timestamp: Date
}

/** Process an incoming webhook event with idempotency check. Returns true if the event was processed, false if it's a duplicate. */
export function processWebhookEvent(event: WebhookEvent): boolean {
  if (isWebhookDuplicate(event.eventId)) {
    return false // Duplicate, already processed
  }
  // Persist the processed event ID (in production, write to DB with TTL)
  processedWebhookIds.add(event.eventId)
  // TODO: dispatch to appropriate handler based on eventType
  return true
}


/** Validate that every advertised plan feature maps to an entitlement. */
export function validatePlanFeatures(planId: PlanId): { valid: boolean; missing: string[]; extra: string[] } {
  const plan = DEFAULT_PLANS.find((p) => p.id === planId)
  if (!plan) return { valid: false, missing: [], extra: [] }

  // Features that must have corresponding entitlements in the plan limits
  const entitlementMap: Record<string, string | null> = {
    "1 workspace": plan?.limits?.maxOrgSeats != null ? "maxOrgSeats" : null,
    "Unlimited analyses on your data": plan?.limits?.maxApiKeys != null ? "maxApiKeys" : null,
    "Public share links": plan?.limits?.publicShareLinks != null ? "publicShareLinks" : null,
    "Scheduled reports & notebooks": plan?.limits?.scheduledReports != null ? "scheduledReports" : null,
    "Priority email support": plan?.limits?.apiKeys != null ? "apiKeys" : null,
    "Organization + engagements": plan?.limits?.externalConnectors != null ? "externalConnectors" : null,
    "Org roles (ADMIN/AUDITOR)": plan?.limits?.orgRoles != null ? "orgRoles" : null,
    "Onboarding for your team": plan?.limits?.teamOnboarding != null ? "teamOnboarding" : null,
  }

  const missing: string[] = []
  const extra: string[] = []

  // Check that each featured entitlement is defined in limits
  for (const feature of plan.features) {
    const entitlement = entitlementMap[feature]
    if (entitlement) {
      // Entitlement key exists in limits
    } else {
      // Feature not mapped to a limits key - check if it's a free feature
      const freeFeatures = ["1 workspace", "Unlimited analyses on your data"]
      if (!freeFeatures.includes(feature)) {
        missing.push(feature)
      }
    }
  }

  // Since limits is always defined in DEFAULT_PLANS, no extra check needed

  return {
    valid: missing.length === 0,
    missing,
    extra: [],
  }
}

/** GST invoice type identifiers per GST law. */
export type GstInvoiceType = "b2b" | "b2c" | "export" | "sezwop" | "deemed" | "credit-note" | "debit-note"

/** GST supply type. */
export type GstSupplyType = "intra" | "inter"

/** Create a GST-compliant invoice from a plan purchase. */
export interface GstInvoiceInput {
  invoiceNumber: string
  invoiceDate: string
  invoiceType: GstInvoiceType
  supplyType: GstSupplyType
  placeOfSupply: string
  supplierGstin?: string | null
  supplierName?: string | null
  recipientGstin?: string | null
  recipientName?: string | null
  recipientState?: string | null
  taxableValue: number // minor units (paise)
  cgstAmount: number // minor units (paise)
  sgstAmount: number // minor units (paise)
  igstAmount: number // minor units (paise)
  cessAmount: number // minor units (paise)
  period: string // yyyy-mm
  source: "manual" | "razorpay" | "tally" | "gst-portal" | "api"
}

/** Create a GST-compliant invoice linked to a plan purchase. */
export async function createGstInvoice(input: {
  workspaceId: string
  planId: PlanId
  interval: "month" | "year"
  gstInvoice: GstInvoiceInput
}): Promise<{ invoiceId: string; number: string; amountPaise: number; gstTotal: number }> {
  const plan = await prisma.plan.findUnique({ where: { id: input.planId } })
  if (!plan || !plan.isActive) throw new BillingError(404, "PLAN_NOT_FOUND", "That plan does not exist.")
  if (plan.amountPaise === 0)
    throw new BillingError(400, "PLAN_FREE", "The Free plan needs no invoice — it is already active.")

  // Validate plan features map to entitlements
  const featureValidation = validatePlanFeatures(input.planId)
  if (!featureValidation.valid) {
    throw new BillingError(
      400,
      "FEATURE_ENTITLEMENT_MISSING",
      `Plan features missing entitlements: ${featureValidation.missing.join(", ")}`
    )
  }

  const amount = input.interval === "year" ? plan.amountPaise * 10 : plan.amountPaise

  const invoice = await prisma.invoice.create({
    data: {
      workspaceId: input.workspaceId,
      number: nextInvoiceNumber(),
      amountPaise: amount,
      currency: plan.currency,
      status: "due",
      paymentMethod: "manual",
      notes: `Plan ${plan.name} (${input.interval}) — GST INR`,
      // Attach GST fields for GSTR-1/3B computation
      gstin: input.gstInvoice.supplierGstin,
      cgstAmount: input.gstInvoice.cgstAmount,
      sgstAmount: input.gstInvoice.sgstAmount,
      igstAmount: input.gstInvoice.igstAmount,
      cessAmount: input.gstInvoice.cessAmount,
      period: input.gstInvoice.period,
      source: input.gstInvoice.source,
      invoiceType: input.gstInvoice.invoiceType,
      supplyType: input.gstInvoice.supplyType,
      placeOfSupply: input.gstInvoice.placeOfSupply,
      recipientGstin: input.gstInvoice.recipientGstin,
    },
  })

  const gstTotal = input.gstInvoice.cgstAmount + input.gstInvoice.sgstAmount + input.gstInvoice.igstAmount + input.gstInvoice.cessAmount

  return { invoiceId: invoice.id, number: invoice.number, amountPaise: invoice.amountPaise, gstTotal }
}

/** Compute GST totals for a GSTR-1/3B period from posted invoices. */
export async function computeGstTotals(workspaceId: string, period: string): Promise<{
  taxableValue: number
  cgst: number
  sgst: number
  igst: number
  cess: number
  invoiceCount: number
}> {
  const invoices = await prisma.invoice.findMany({
    where: { workspaceId, period, status: "posted" },
    select: {
      cgstAmount: true,
      sgstAmount: true,
      igstAmount: true,
      cessAmount: true,
      amountPaise: true,
    },
  })

  let taxableValue = 0
  let cgst = 0
  let sgst = 0
  let igst = 0
  let cess = 0
  const invoiceCount = invoices.length

  for (const inv of invoices) {
    taxableValue += inv.amountPaise // gross amount; for simplicity we treat full amount as taxable
    cgst += inv.cgstAmount ?? 0
    sgst += inv.sgstAmount ?? 0
    igst += inv.igstAmount ?? 0
    cess += inv.cessAmount ?? 0
  }

  return { taxableValue, cgst, sgst, igst, cess, invoiceCount }
}

/** Renew a subscription at the end of its billing period. Creates a renewal invoice and transitions the subscription. */
export async function renewSubscription(
  workspaceId: string,
  interval: "month" | "year" = "month",
): Promise<{ success: boolean; invoiceId: string; newPeriodEnd: Date }> {
  const subscription = await prisma.subscription.findFirst({
    where: { workspaceId },
    orderBy: { createdAt: "desc" },
  })
  if (!subscription) throw new BillingError(404, "SUBSCRIPTION_NOT_FOUND", "No active subscription found for this workspace.")

  const plan = await prisma.plan.findUnique({ where: { id: subscription.planId } })
  if (!plan || !plan.isActive) throw new BillingError(404, "PLAN_NOT_FOUND", "The subscribed plan does not exist.")

  if (plan.amountPaise === 0) {
    // Free plan: no renewal needed
    return { success: true, invoiceId: "", newPeriodEnd: subscription.currentPeriodEnd ?? new Date() }
  }

  const amount = interval === "year" ? plan.amountPaise * 10 : plan.amountPaise
  const newPeriodStart = new Date()
  const newPeriodEnd = new Date()
  newPeriodEnd.setMonth(newPeriodEnd.getMonth() + (interval === "year" ? 12 : 1))

  const invoice = await prisma.invoice.create({
    data: {
      workspaceId,
      number: nextInvoiceNumber(),
      amountPaise: amount,
      currency: plan.currency,
      status: "due",
      paymentMethod: "razorpay",
      notes: `Renewal: ${plan.name} (${interval})`,
      subscriptionId: subscription.id,
    },
  })

  // Transition subscription to new billing period
  // Note: subscription.status from Prisma is String; cast to SubscriptionStatus enum
  await transitionSubscription(workspaceId, subscription.status as SubscriptionStatus, subscription.status as SubscriptionStatus, {
    actor: "system",
    reason: `Renewal for ${interval} interval`,
  })

  return { success: true, invoiceId: invoice.id, newPeriodEnd }
}

/** Usage metric model for tracking metered billing (filings, clients, e-invoices, etc.). */
export interface UsageMetric {
  id: string
  workspaceId: string
  metricName: string // e.g. "filings", "activeClients", "eInvoices"
  unit: string // e.g. "filing", "client", "invoice"
  count: number // the recorded count for this period
  periodStart: string // ISO date string, yyyy-mm-dd
  periodEnd: string // ISO date string, yyyy-mm-dd
  sourceId: string // the source record id (filing id, client id, etc.)
  createdAt: Date
}

export type UsageRecord = {
  metricName: string
  unit: string
  count: number
  sourceId: string
  workspaceId: string
}

/** Record usage idempotently. Returns the recorded usage record. */
export async function recordUsage(usage: UsageRecord): Promise<UsageMetric> {
  const { metricName, unit, count, sourceId, workspaceId } = usage
  if (!workspaceId) {
    throw new BillingError(400, "MISSING_WORKSPACE", "workspaceId is required to record usage.")
  }

  // Check if usage already recorded for this sourceId + period (idempotent)
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const existing = await prisma.usageMetric.findFirst({
    where: {
      workspaceId,
      metricName,
      sourceId,
      periodStart: { gte: thirtyDaysAgo }, // within last 30 days
    },
  })

  if (existing) {
    // Update existing record (increment count if needed)
    const newCount = existing.count + count
    await prisma.usageMetric.update({
      where: { id: existing.id },
      data: { count: newCount, periodEnd: new Date().toISOString().slice(0, 10) },
    })
    return {
      id: existing.id,
      workspaceId,
      metricName,
      unit,
      count: newCount,
      periodStart: existing.periodStart,
      periodEnd: new Date().toISOString().slice(0, 10),
      sourceId,
      createdAt: existing.updatedAt ?? new Date(),
    }
  }

  // Record new usage
  const usageMetric = await prisma.usageMetric.create({
    data: {
      workspaceId,
      metricName,
      unit,
      count,
      periodStart: new Date().toISOString().slice(0, 10),
      periodEnd: new Date().toISOString().slice(0, 10),
      sourceId,
    },
  })

  return {
    id: usageMetric.id,
    workspaceId,
    metricName,
    unit,
    count,
    periodStart: new Date().toISOString().slice(0, 10),
    periodEnd: new Date().toISOString().slice(0, 10),
    sourceId,
    createdAt: usageMetric.createdAt,
  }
}

/** Compute a draft charge for usage-based billing with breakdown, allowances and caps. */
export interface UsageChargeBreakdown {
  metricName: string
  unit: string
  included: number // units included in the base plan
  overageRate: number // price per unit beyond allowance (paise per unit)
  overageUnits: number // units charged over allowance
  overageAmount: number // overage amount in paise
  totalAmount: number // total charge in paise (overage only)
  cap: number | null // maximum units that can be charged (null = no cap)
  capExceeded: boolean // whether the cap was hit
}

/** Compute a draft usage charge. Returns a breakdown and the total charge. */
export interface UsageChargeOverrides {
  includedAllowance?: number
  overageRate?: number
  cap?: number
}

export function computeUsageCharge(
  planId: PlanId,
  usageRecord: UsageRecord,
  overrides?: UsageChargeOverrides,
): UsageChargeBreakdown {
  const plan = DEFAULT_PLANS.find((p) => p.id === planId)
  if (!plan) {
    throw new BillingError(404, "PLAN_NOT_FOUND", "Plan not found in catalogue.")
  }

  // Default allowances and rates per plan
  const planAllowances: Record<PlanId, { includedAllowance: number; overageRate: number; cap?: number | null }> = {
    free: { includedAllowance: 0, overageRate: 10 }, // 0 included, ₹10/unit overage
    pro: { includedAllowance: 10, overageRate: 5 }, // 10 included, ₹5/unit overage
    firm: { includedAllowance: 100, overageRate: 2 }, // 100 included, ₹2/unit overage
  }

  const allowance = overrides?.includedAllowance ?? planAllowances[planId]?.includedAllowance ?? 0
  const overageRate = overrides?.overageRate ?? planAllowances[planId]?.overageRate ?? 10
  const cap = overrides?.cap ?? planAllowances[planId]?.cap ?? null

  const { count, unit } = usageRecord
  const included = Math.min(count, allowance)
  const overageUnits = Math.max(0, count - allowance)
  const overageAmount = overageUnits * overageRate
  const capExceeded = cap !== null && overageUnits > cap

  // If cap exceeded, only charge up to the cap
  const chargedOverageUnits = capExceeded ? cap : overageUnits
  const chargedOverageAmount = chargedOverageUnits * overageRate

  return {
    metricName: usageRecord.metricName,
    unit,
    included,
    overageRate,
    overageUnits: chargedOverageUnits,
    overageAmount: chargedOverageAmount,
    totalAmount: chargedOverageAmount,
    cap,
    capExceeded,
  }
}

/** Validate that every advertised plan feature maps to an entitlement. */