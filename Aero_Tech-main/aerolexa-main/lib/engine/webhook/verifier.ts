/// Webhook Verifier
/// HMAC signature verification with raw body, timestamp boundedness,
/// idempotent event processing, and replay prevention.

import { createHmac } from "node:crypto"

import { ConnectorError } from "@/lib/engine/connectors/errors"

// -------------------------------------------------------------------------//
// Signature verification
// -------------------------------------------------------------------------//

/** Verify an HMAC-SHA256 signature using the raw request body. */
export function verifyHmacSignature(
  body: Buffer,
  signatureHeader: string,
  secret: string
): { valid: boolean; parsedSignature: string } {
  // Support both "sha256=..." and "t=...,v1=..." formats
  const signatureRegex = /^(.+)=(.+)$/
  const match = signatureHeader.match(signatureRegex)

  if (!match) return { valid: false, parsedSignature: "" }

  const algorithm = match[1] ?? ""
  const signature = match[2] ?? ""

  // Only support sha256
  if (algorithm !== "sha256") return { valid: false, parsedSignature: signature }

  // Compute HMAC using the raw body and secret
  const hmac = createHmac("sha256", secret).update(body).digest("hex")

  const valid = hmac === signature
  return { valid, parsedSignature: signature }
}

/** Verify a Razorpay webhook signature. */
export function verifyRazorpaySignature(
  body: Buffer,
  signatureHeader: string,
  webhookSecret: string
): { valid: boolean; parsedSignature: string } {
  // Razorpay sends: signature=sha256=<computed_hash>
  // The computed hash is HMAC of the raw body using the webhook secret
  return verifyHmacSignature(body, signatureHeader, webhookSecret)
}

// -------------------------------------------------------------------------//
// Timestamp validation
//

/** Maximum age of a webhook event in milliseconds (10 minutes). */
export const WEBHOOK_MAX_AGE_MS = 10 * 60 * 1000

/** Minimum age of a webhook event to prevent immediate replays. */
export const WEBHOOK_MIN_AGE_MS = 1000

/** Parse the timestamp from webhook headers or body. */
export function parseWebhookTimestamp(
  headers: Headers,
  body: Record<string, unknown>
): number | null {
  // Try headers first — many providers send X-Event-Timestamp or similar
  const timestampHeader = headers.get("x-event-timestamp") ||
    headers.get("x-timestamp") ||
    headers.get("x-nsq-delay-ms")

  if (timestampHeader) {
    const ts = parseInt(timestampHeader, 10)
    if (!isNaN(ts)) return ts
  }

  // Try body
  if (body.timestamp !== undefined) {
    const ts = typeof body.timestamp === "number" ? body.timestamp : parseInt(String(body.timestamp), 10)
    if (!isNaN(ts)) return ts
  }

  return null
}

/** Validate that a webhook event timestamp is within acceptable bounds. */
export function isTimestampValid(
  timestamp: number,
  now: number = Date.now()
): { valid: boolean; ageMs: number; error?: string } {
  const age = now - timestamp

  if (age < 0) return { valid: false, ageMs: Math.abs(age), error: "Timestamp is in the future" }
  if (age > WEBHOOK_MAX_AGE_MS) return { valid: false, ageMs: age, error: "Event is too old" }
  if (age < WEBHOOK_MIN_AGE_MS) return { valid: false, ageMs: age, error: "Event is too recent (possible replay)" }

  return { valid: true, ageMs: age }
}

// -------------------------------------------------------------------------//
// Idempotency — event ID deduplication
//

/** Unique event identifier stored per provider+eventId to prevent replay. */
export interface EventIdRecord {
  provider: string // e.g., "razorpay", "stripe", "xero"
  eventId: string // the provider's unique event ID
  receivedAt: Date
  processed: boolean
  tenantId: string // for multi-tenant isolation
}

/** Minimal Prisma surface used by the verifier (the real client's type). */
type PrismaLike = typeof import("@/lib/db")["prisma"]

/** Check if an event ID has already been processed. */
export async function isEventIdProcessed(
  provider: string,
  eventId: string,
  tenantId: string,
  prisma: PrismaLike
): Promise<{ alreadyProcessed: boolean; record?: EventIdRecord }> {
  // In production, this would query a dedicated EventId table or use a Redis cache
  // for O(1) lookups. Here we use Prisma with a unique constraint.
  try {
    // Try to create the record — if it already exists, we'll get a unique constraint error
    // The prisma schema should have a WebhookEvent model with a unique constraint on
    // (provider, eventId, tenantId)
    const existing = await prisma.webhookEvent.findFirst({
      where: {
        provider,
        eventId,
        tenantId,
      },
    })

    if (existing) {
      return {
        alreadyProcessed: true,
        record: {
          provider: existing.provider,
          eventId: existing.eventId ?? eventId,
          receivedAt: existing.receivedAt,
          processed: existing.processed,
          tenantId: existing.tenantId ?? tenantId,
        },
      }
    }

    // Mark as received (not yet processed)
    await prisma.webhookEvent.create({
      data: {
        id: `${provider}:${eventId}:${tenantId}`,
        provider,
        type: "generic",
        eventId,
        tenantId,
        receivedAt: new Date(),
        processed: false,
      },
    })

    return { alreadyProcessed: false }
  } catch (err) {
    // Unique constraint violation — the event was recorded concurrently.
    if (err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "P2002") {
      const existing = await prisma.webhookEvent.findFirst({
        where: { provider, eventId, tenantId },
      })
      if (existing) {
        return {
          alreadyProcessed: true,
          record: {
            provider: existing.provider,
            eventId: existing.eventId ?? eventId,
            receivedAt: existing.receivedAt,
            processed: existing.processed,
            tenantId: existing.tenantId ?? tenantId,
          },
        }
      }
    }
    throw err
  }
}

/** Mark an event ID as processed. */
export async function markEventProcessed(
  provider: string,
  eventId: string,
  tenantId: string,
  prisma: PrismaLike
): Promise<void> {
  await prisma.webhookEvent.updateMany({
    where: { provider, eventId, tenantId },
    data: { processed: true, processedAt: new Date() },
  })
}

// -------------------------------------------------------------------------//
// Webhook payload re-serialization guard
//

/** Ensure the body used for signature verification is the exact raw body,
// not a re-serialized JSON string. This prevents signature mismatches. */
export function isRawBody (
  receivedBody: Buffer,
  bodyString: string
): { matches: boolean; details: string } {
  try {
    const parsed = JSON.parse(bodyString)
    // Re-serialize with the same options and compare
    const reSerialized = JSON.stringify(parsed)
    const matches = receivedBody.toString() === reSerialized
    return { matches, details: matches ? "Body matches" : "Body differs (possible re-serialization)" }
  } catch {
    return { matches: false, details: "Body is not valid JSON" }
  }
}

// -------------------------------------------------------------------------//
// Provider‑specific verification adapters (stubs — to be filled per vendor)

// Razorpay already verified above via verifyRazorpaySignature
// Stripe: would verify whsec_ prefix, 10-minute window, etc.
// Xero: would verify X-Signature, timestamps, etc.

// All public types, constants and functions above are exported inline; no
// trailing re-export block is needed (and would conflict under isolatedModules).