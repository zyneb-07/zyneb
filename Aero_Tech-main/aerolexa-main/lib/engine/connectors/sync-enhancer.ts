/// Sync Enhancer
/// Idempotent sync with watermarks, bounded retries, and circuit breakers.

import crypto, { createHash } from "node:crypto"

import type { ConnectorPullResult, ConnectorPullRequest } from "@/lib/engine/connector-contract"

import { ConnectorError } from "./errors"
import { isTransientError } from "./retry"

// ---------------------------------------------------------------------------
// Watermark types
// ---------------------------------------------------------------------------

export type WatermarkValue = string | number // date ISO string or numeric column value

export interface Watermark {
  /** The kind of watermark (date or numeric) */
  kind: "date" | "numeric"
  /** The last successfully processed value */
  value: WatermarkValue
  /** When the watermark was set */
  setAt: Date
  /** Tenant isolation */
  tenantId: string
  /** Connector kind */
  connectorKind: string
  /** Table name */
  tableName: string
}

// -------------------------------------------------------------------------//
// Circuit Breaker
//

export type CircuitState = "closed" | "open" | "half-open"

export interface CircuitBreakerOptions {
  failureThreshold: number // number of failures before opening
  resetTimeoutMs: number // how long to stay open before half-open probe
  halfOpenMaxCalls: number // max calls in half-open before closing
}

export class CircuitBreaker {
  private state: CircuitState = "closed"
  private failureCount: number = 0
  private lastFailureAt: Date | null = null
  private timer: NodeJS.Timeout | null = null
  private callsInHalfOpen: number = 0
  private options: CircuitBreakerOptions

  constructor(options: CircuitBreakerOptions) {
    this.options = options
  }

  /// Call the circuit-protected function
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === "open") {
      throw new ConnectorError(
        "Circuit breaker is open — too many concurrent calls.",
        { status: 503, code: "CIRCUIT_BREAKER_OPEN" }
      )
    }

    if (this.state === "half-open") {
      if (this.callsInHalfOpen >= this.options.halfOpenMaxCalls) {
        throw new ConnectorError(
          "Circuit breaker is half-open — probe limit reached.",
          { status: 503, code: "CIRCUIT_BREAKER_OPEN" }
        )
      }
      // half-open: allow one probe call
      this.callsInHalfOpen++
      try {
        const result = await fn()
        this.reset()
        return result
      } catch (err) {
        this.failureCount++
        throw err
      }
    }

    // closed: normal execution
    try {
      return await fn()
    } catch (err) {
      this.recordFailure()
      throw err
    }
  }

  private recordFailure(): void {
    this.failureCount++
    this.lastFailureAt = new Date()

    if (this.failureCount >= this.options.failureThreshold && this.state !== "open") {
      this.state = "open"
      this.callsInHalfOpen = 0
      // Schedule reset
      if (this.timer) clearTimeout(this.timer)
      this.timer = setTimeout(() => {
        this.state = "half-open"
        this.callsInHalfOpen = 0
      }, this.options.resetTimeoutMs)
    }
  }

  private reset(): void {
    this.failureCount = 0
    this.lastFailureAt = null
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.state = "closed"
    this.callsInHalfOpen = 0
  }
}

// -------------------------------------------------------------------------//
// Idempotent Sync with Watermarks
//

/** A stable idempotency key for a sync operation */
export interface SyncIdempotencyKey {
  tenantId: string
  connectorKind: string
  tableName: string
  watermark: string // the start date / watermark value
  contentHash: string // hash of the fetched rows' content
}

// Compute an idempotency key from a pull request + row hash
export function computeIdempotencyKey(
  request: ConnectorPullRequest,
  rowsHash: string
): SyncIdempotencyKey {
  const base = `${request.tenantId}:${request.connectorKind}:${request.tableName}:${request.startDate || "full"}`
  const hash = createHash("sha256").update(base + ":" + rowsHash).digest("hex")
  return {
    tenantId: request.tenantId,
    connectorKind: request.connectorKind,
    tableName: request.tableName,
    watermark: request.startDate ? String(request.startDate) : "full",
    contentHash: hash,
  }
}

/** Persisted watermark record (simplified — in production would be in DB) */
export interface PersistedWatermark {
  id: string
  tenantId: string
  connectorKind: string
  tableName: string
  watermarkValue: string
  watermarkKind: "date" | "numeric"
  lastSuccessfulPullAt: Date
  pullCount: number
  lastError?: string
  lastErrorAt?: Date
}

// Compute a new watermark from a pull result
export function computeNewWatermark(
  result: ConnectorPullResult,
  previous: Watermark | null
): Watermark {
  const now = new Date()

  // If the pull had failures, don't advance the watermark (conservative)
  if (result.rowsFailed > 0) {
    // Return the previous watermark unchanged
    if (previous) {
      return {
        kind: previous.kind,
        value: previous.value,
        setAt: previous.setAt,
        tenantId: previous.tenantId,
        connectorKind: previous.connectorKind,
        tableName: previous.tableName,
      }
    }
    // No previous watermark — return current time as a placeholder
    return {
      kind: "date",
      value: now.toISOString(),
      setAt: now,
      tenantId: "",
      connectorKind: "",
      tableName: "",
    }
  }

  // Determine the new watermark value from the result
  // The new watermark should be the latest date/value processed
  const newValue: WatermarkValue = now.toISOString() // default to now

  return {
    kind: "date",
    value: newValue,
    setAt: now,
    tenantId: "",
    connectorKind: "",
    tableName: "",
  }
}

/** Advance watermark only after complete processing */
export function shouldAdvanceWatermark(result: ConnectorPullResult): boolean {
  // Advance only if no rows failed and at least some rows were processed
  return result.rowsFailed === 0 && (result.rowsInserted > 0 || result.rowsUpdated > 0)
}

// -------------------------------------------------------------------------//
// Circuit Breaker Factory
//

/** Create a circuit breaker for a connector kind */
export function createCircuitBreaker(
  kind: string,
  options: {
    failureThreshold?: number
    resetTimeoutMs?: number
    halfOpenMaxCalls?: number
  } = {}
) {
  return new CircuitBreaker({
    failureThreshold: options.failureThreshold ?? 5,
    resetTimeoutMs: options.resetTimeoutMs ?? 300000, // 5 minutes
    halfOpenMaxCalls: options.halfOpenMaxCalls ?? 3,
  })
}

// -------------------------------------------------------------------------//
// Sync runner with full resilience
//

export interface SyncRunRecord {
  id: string
  tenantId: string
  connectorKind: string
  tableName: string
  startTime: Date
  endTime: Date | null
  durationMs: number
  status: "success" | "partial" | "failed"
  rowsFetched: number
  rowsMapped: number
  rowsInserted: number
  rowsUpdated: number
  rowsSkipped: number
  rowsFailed: number
  watermarkBefore: WatermarkValue
  watermarkAfter: WatermarkValue | null
  error?: string
  circuitBreakerOpen: boolean
  rateLimited: boolean
}

/** Run a sync operation with full resilience */
export async function runSyncWithResilience<
  T extends ConnectorPullResult = ConnectorPullResult
>(
  connectorKind: string,
  tenantId: string,
  tableName: string,
  pullFn: () => Promise<T>,
  options: {
    /** Maximum retry attempts (initial try + retries) */
    maxRetries?: number
    /** Base backoff in ms */
    baseDelayMs?: number
    /** Maximum backoff in ms */
    maxDelayMs?: number
    /** Rate limit scope */
    rateLimitScope?: "tenant" | "connector" | "endpoint"
    /** Skip rate limiting */
    skipRateLimit?: boolean
    /** Circuit breaker options */
    circuitBreakerOptions?: {
      failureThreshold?: number
      resetTimeoutMs?: number
    }
    /** Watermark start value */
    startWatermark?: Date
  }
): Promise<{
  result: T
  run: SyncRunRecord
}> {
  const id = crypto.randomUUID()
  const now = new Date()
  const maxRetries = options.maxRetries ?? 2
  const baseDelayMs = options.baseDelayMs ?? 250
  const maxDelayMs = options.maxDelayMs ?? 8000
  const startWatermark = options.startWatermark ?? new Date("2000-01-01")

  const circuitBreaker = options.circuitBreakerOptions
    ? createCircuitBreaker(connectorKind, {
        failureThreshold: options.circuitBreakerOptions?.failureThreshold ?? 5,
        resetTimeoutMs: options.circuitBreakerOptions?.resetTimeoutMs ?? 300000,
      })
    : null

  let lastError: unknown = null
  const retryCount = 0
  const watermarkAfter: WatermarkValue = startWatermark.toISOString()

  // Run the circuit-breaker-protected function
  let result: T
  try {
    result = circuitBreaker
      ? await circuitBreaker.execute(() => runWithRetries(pullFn, maxRetries, baseDelayMs, maxDelayMs))
      : await runWithRetries(pullFn, maxRetries, baseDelayMs, maxDelayMs)
  } catch (err) {
    lastError = err
    result = {} as T // fallback
  }

  const endTime = new Date()
  const durationMs = endTime.getTime() - now.getTime()

  // Determine final watermark
  // In a real implementation, we'd have the actual watermark from the pull result
  // For now, use the start watermark if there were failures, or compute new one
  const newWatermark = (result as ConnectorPullResult).newWatermark
  const finalWatermark: WatermarkValue =
    shouldAdvanceWatermark(result as ConnectorPullResult) && newWatermark
      ? newWatermark instanceof Date
        ? newWatermark.toISOString()
        : String(newWatermark)
      : startWatermark.toISOString()

  const run: SyncRunRecord = {
    id,
    tenantId,
    connectorKind,
    tableName,
    startTime: now,
    endTime,
    durationMs,
    status: lastError === null ? "success" : "failed",
    rowsFetched: (result as any)?.rowsFetched ?? 0,
    rowsMapped: (result as any)?.rowsMapped ?? 0,
    rowsInserted: (result as any)?.rowsInserted ?? 0,
    rowsUpdated: (result as any)?.rowsUpdated ?? 0,
    rowsSkipped: (result as any)?.rowsSkipped ?? 0,
    rowsFailed: (result as any)?.rowsFailed ?? 0,
    watermarkBefore: startWatermark.toISOString(),
    watermarkAfter: finalWatermark,
    error: lastError instanceof Error ? lastError.message : String(lastError),
    circuitBreakerOpen: !!circuitBreaker && circuitBreaker["state"] === "open",
    rateLimited: false, // would be set by rate limiter middleware
  }

  return { result, run }
}

// Internal: run with retries
async function runWithRetries<
  T extends ConnectorPullResult = ConnectorPullResult
>(
  pullFn: () => Promise<T>,
  maxRetries: number,
  baseDelayMs: number,
  maxDelayMs: number
): Promise<T> {
  let lastError: unknown = null

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await pullFn()
    } catch (err) {
      lastError = err

      // Classify whether to retry
      if (!isTransientError(err)) {
        // Not transient — fail fast, don't retry
        throw err
      }

      // If we've exhausted retries, throw
      if (attempt >= maxRetries) {
        throw err
      }

      // Exponential backoff with full jitter (AWS recipe)
      const cap = Math.min(baseDelayMs * 2 ** attempt, maxDelayMs)
      const jitter = Math.random() * cap
      const delayMs = jitter

      // Sleep
      await new Promise<void>((resolve) => setTimeout(resolve, delayMs))
    }
  }

  // Should never reach here, but TypeScript needs it
  throw lastError
}

// All public types, classes and functions above are exported inline; no trailing
// re-export block is needed (and would conflict under isolatedModules).

/// Default circuit breaker options per connector kind
export const DEFAULT_CIRCUIT_BREAKERS: Record<string, CircuitBreakerOptions> = {
  tally: {
    failureThreshold: 5,
    resetTimeoutMs: 300000,
    halfOpenMaxCalls: 3,
  },
  xero: {
    failureThreshold: 3,
    resetTimeoutMs: 600000,
    halfOpenMaxCalls: 2,
  },
  zoho: {
    failureThreshold: 5,
    resetTimeoutMs: 300000,
    halfOpenMaxCalls: 3,
  },
  // defaults for any connector not listed
  default: {
    failureThreshold: 5,
    resetTimeoutMs: 300000,
    halfOpenMaxCalls: 3,
  },
}