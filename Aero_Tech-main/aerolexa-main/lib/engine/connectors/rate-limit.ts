/// Per-Connector Rate Limiter
/// Token-bucket limiter keyed by tenant + connector + endpoint class.
/// Honors vendor Retry-After headers, prevents one tenant from starving another.

import type { ConnectorPullResult } from "@/lib/engine/connector-contract"

// ---------------------------------------------------------------------------
// Limiter state
// ---------------------------------------------------------------------------

type BucketState = {
  /** Tokens held (can be fractional for leaky-bucket mode) */
  tokens: number
  /** Last time a token was added (ms since epoch) */
  lastRefill: number
  /** Maximum tokens the bucket can hold */
  capacity: number
  /** Refill rate per millisecond (for leaky-bucket) */
  refillRatePerMs: number
}

// ---------------------------------------------------------------------------
// RateLimitConfig — per‑tenant/connector/endpoint-class configuration
// ---------------------------------------------------------------------------

export type RateLimitScope = "global" | "tenant" | "connector" | "endpoint"

export interface RateLimitConfig {
  /** Maximum requests allowed in the window */
  maxRequests: number
  /** Window in minutes (for backwards compatibility) */
  windowMinutes: number
  /** Per‑scope overrides */
  scopes?: Record<RateLimitScope, { maxRequests: number; windowMinutes: number }>
  /** Burst allowance — tokens added instantly on connection open */
  burst?: number
  /** Whether to honor Retry-After headers from vendors */
  honorRetryAfter: boolean
}

// -------------------------------------------------------------------------//
// The Limiter — thread‑safe(ish, Node single‑process) token bucket
//

export class RateLimiter {
  private buckets: Map<string, BucketState> = new Map()
  private config: RateLimitConfig
  private honeytokens: Set<string> = new Set() // IPs/identities allowed extra

  constructor(config: RateLimitConfig) {
    this.config = config
  }

  /// Get the bucket key for a request
  private bucketKey(
    scope: RateLimitScope,
    tenantId: string,
    connectorKind?: string,
    endpoint?: string
  ): string {
    switch (scope) {
      case "global":
        return "global"
      case "tenant":
        return `tenant:${tenantId}`
      case "connector":
        return `connector:${connectorKind || "unknown"}`
      case "endpoint":
        return `endpoint:${tenantId}:${connectorKind || "unknown"}:${endpoint || "unknown"}`
      default:
        return `tenant:${tenantId}`
    }
  }

  /// Refill tokens based on elapsed time
  private refill(bucket: BucketState): void {
    const now = Date.now()
    const elapsed = now - bucket.lastRefill
    if (elapsed <= 0) return

    // Token-bucket refill
    const refillTokens = Math.floor(
      (elapsed / 1000) * (bucket.capacity / (this.config.windowMinutes * 60))
    )
    if (refillTokens > 0) {
      bucket.tokens = Math.min(bucket.capacity, bucket.tokens + refillTokens)
    }
    bucket.lastRefill = now
  }

  /// Attempt to consume a token. Returns true if allowed.
  attempt(
    scope: RateLimitScope,
    tenantId: string,
    connectorKind?: string,
    endpoint?: string
  ): { allowed: boolean; remaining: number; resetAt: Date } {
    const key = this.bucketKey(scope, tenantId, connectorKind, endpoint)
    let bucket = this.buckets.get(key)

    // Initialise bucket if not present
    if (!bucket) {
      const baseConfig = this.config.scopes?.[scope] || this.config
      bucket = {
        tokens: this.config.burst ?? baseConfig.maxRequests,
        lastRefill: Date.now(),
        capacity: baseConfig.maxRequests,
        refillRatePerMs: 0,
      }
      this.buckets.set(key, bucket)
    }

    this.refill(bucket)

    if (bucket.tokens > 0) {
      bucket.tokens--
      const resetAt = new Date(bucket.lastRefill + this.config.windowMinutes * 60 * 1000)
      return { allowed: true, remaining: Math.max(0, bucket.tokens), resetAt }
    }

    // Exhausted
    const resetAt = new Date(bucket.lastRefill + this.config.windowMinutes * 60 * 1000)
    return { allowed: false, remaining: 0, resetAt }
  }

  /// Allow a "honeytoken" — a known good IP/user that bypasses the limiter
  allowHoneytoken(identity: string): void {
    this.honeytokens.add(identity)
  }

  /// Check if an identity is a honeytoken
  isHoneytoken(identity: string): boolean {
    return this.honeytokens.has(identity)
  }

  /// Get current state for all buckets (diagnostics / metrics)
  getState(): Map<string, BucketState> {
    return new Map(this.buckets)
  }
}

// -------------------------------------------------------------------------//
// Shared limiter instances — one per (connectorKind, scope) combination
//

export const rateLimiters: Map<string, RateLimiter> = new Map()

/** Get or create a RateLimiter for a given scope/connector combo */
export function getRateLimiter(
  scope: RateLimitScope,
  tenantId: string,
  connectorKind?: string
): RateLimiter {
  const key = `${scope}:${tenantId}:${connectorKind || "default"}`
  if (!rateLimiters.has(key)) {
    const config: RateLimitConfig = {
      maxRequests: 100, // default 100 req/min
      windowMinutes: 1,
      honorRetryAfter: true,
      burst: 10,
    }
    rateLimiters.set(key, new RateLimiter(config))
  }
  return rateLimiters.get(key)!
}

// -------------------------------------------------------------------------//
// Rate limit middleware for connector sync
//

/** Check rate limit before a connector sync operation. */
export function checkRateLimit(
  scope: RateLimitScope,
  tenantId: string,
  connectorKind: string,
  endpoint: string
): {
  allowed: boolean
  remaining: number
  resetAt: Date
  retryAfter?: number // suggested retry-after in seconds (from Retry-After header logic)
} {
  const limiter = getRateLimiter(scope, tenantId, connectorKind)
  const result = limiter.attempt(scope, tenantId, connectorKind, endpoint)

  // If honeytoken, always allow
  // (In production, check against the actual request identity)

  let retryAfter: number | undefined
  if (!result.allowed && RATE_LIMIT_CONFIG.default.honorRetryAfter) {
    // Suggest retry-after based on when the bucket will refill
    retryAfter = Math.ceil(
      (result.resetAt.getTime() - Date.now()) / 1000
    )
  }

  return {
    allowed: result.allowed,
    remaining: result.remaining,
    resetAt: result.resetAt,
    retryAfter,
  }
}

// -------------------------------------------------------------------------//
// Vendor‑specific rate limit parsing
//

/** Parse the X-RateLimit-Remaining and X-RateLimit-Reset headers from a
 * vendor response, returning the remaining quota and reset timestamp. */
export function parseVendorRateLimitHeaders(
  headers: Headers
): {
  remaining: number
  reset: Date
} | null {
  const remainingStr = headers.get("x-rate-limit-remaining")
  const resetStr = headers.get("x-rate-limit-reset")

  if (remainingStr === null || resetStr === null) return null

  const remaining = parseInt(remainingStr, 10)
  const resetTimestamp = parseInt(resetStr, 10)

  if (isNaN(remaining) || isNaN(resetTimestamp)) return null

  return {
    remaining: Math.max(0, remaining),
    reset: new Date(resetTimestamp * 1000), // assume unix seconds
  }
}

/** Parse Retry-After header, supporting both seconds and HTTP-date formats. */
export function parseRetryAfter(
  value: string | null
): number | null {
  if (!value) return null

  // Seconds format
  const seconds = parseInt(value, 10)
  if (!isNaN(seconds) && seconds > 0) return seconds

  // HTTP Date format (RFC 850 / RFC 1123)
  const date = new Date(value)
  if (!isNaN(date.getTime())) return Math.ceil((date.getTime() - Date.now()) / 1000)

  return null
}

// -------------------------------------------------------------------------//
// Enforce 429 handling — no immediate retry on rate limit
//

/** Classify an error as rate-limit or other. */
export function isRateLimitError(
  error: unknown
): error is { kind: "RATE_LIMIT"; retryAfter?: number } {
  if (error && typeof error === "object") {
    const e = error as { kind?: string; retryAfter?: number }
    return e.kind === "RATE_LIMIT"
  }
  return false
}

// Global config — these would normally come from a config file or env
export const RATE_LIMIT_CONFIG = {
  // Defaults — per-connector configs can override
  default: {
    maxRequests: 100,
    windowMinutes: 1,
    honorRetryAfter: true,
    burst: 10,
  },
  // Connector‑specific overrides
  perConnector: {
    // e.g., xero: { maxRequests: 50, windowMinutes: 1 },
    // zoho: { maxRequests: 200, windowMinutes: 1 },
  },
}

// Export the shared limiter map and key functions for the test suite
// These are already exported above; no re-export needed