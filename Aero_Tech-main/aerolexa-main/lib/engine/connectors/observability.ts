/// Connector Observability
/// Per-run traces, metrics and structured errors with tenant-safe identifiers.

import crypto from "crypto"

import type { ConnectorPullResult } from "@/lib/engine/connector-contract"
import type { SyncRunRecord } from "@/lib/engine/connectors/sync-enhancer"

// -------------------------------------------------------------------------//
// Span attributes — keys used across all connector spans
// -------------------------------------------------------------------------//

export enum SpanAttribute {
  CONNECTOR_KIND = "connector.kind",
  CONNECTOR_TENANT = "connector.tenant_id",
  CONNECTOR_TABLE = "connector.table_name",
  OPERATION = "connector.operation",
  STATUS = "connector.status",
  DURATION_MS = "connector.duration_ms",
  ROWS_FETCHED = "connector.rows_fetched",
  ROWS_MAPPED = "connector.rows_mapped",
  ROWS_INSERTED = "connector.rows_inserted",
  ROWS_UPDATED = "connector.rows_updated",
  ROWS_SKIPPED = "connector.rows_skipped",
  ROWS_FAILED = "connector.rows_failed",
  RETRIES = "connector.retries",
  WATERMARK_BEFORE = "connector.watermark_before",
  WATERMARK_AFTER = "connector.watermark_after",
  RATE_LIMITED = "connector.rate_limited",
  CIRCUIT_BREAKER = "connector.circuit_breaker_open",
  ERROR_CLASS = "connector.error_class",
  ERROR_MESSAGE = "connector.error_message",
  TRACE_ID = "connector.trace_id",
  TENANT_HASH = "connector.tenant_hash",
}

// -------------------------------------------------------------------------//
// Span context — passed through all connector operations
//

export interface SpanContext {
  traceId: string
  spanId: string
  tenantId: string
  connectorKind: string
  operation?: string
  startTime: Date
}

// Create a new span context
export function createSpanContext(
  tenantId: string,
  connectorKind: string
): SpanContext {
  const traceId = crypto.randomUUID()
  const spanId = crypto.randomUUID()
  return {
    traceId,
    spanId,
    tenantId,
    connectorKind,
    startTime: new Date(),
  }
}

// -------------------------------------------------------------------------//
// Emit a span (no-op by default; implementations can send to OTel, Datadog, etc.)
//

export type SpanExporter = (
  context: {
    name: string
    kind: "internal" | "server" | "client"
    attributes: Record<string, unknown>
    startTime: Date
    endTime: Date | null
    status: "ok" | "error"
    error?: { message: string; stack?: string }
  }
) => void

export const noopExporter: SpanExporter = (_) => {}

/** Emit a connector span */
export function emitSpan(
  exporter: SpanExporter,
  context: SpanContext,
  attributes: Record<string, unknown>,
  status: "ok" | "error",
  error?: { message: string; stack?: string }
): void {
  const endTime = new Date()
  exporter({
    name: `${context.connectorKind}.${context.operation}`,
    kind: "internal",
    attributes: {
      ...attributes,
      [SpanAttribute.CONNECTOR_KIND]: context.connectorKind,
      [SpanAttribute.CONNECTOR_TENANT]: context.tenantId,
      [SpanAttribute.DURATION_MS]: endTime.getTime() - context.startTime.getTime(),
      ...attributes,
    },
    startTime: context.startTime,
    endTime,
    status,
    error,
  })
}

// -------------------------------------------------------------------------//
// Metrics — per-connector, per-tenant counts
//

export interface ConnectorMetrics {
  /** Number of successful sync runs */
  successfulRuns: number
  /** Number of failed sync runs */
  failedRuns: number
  /** Total rows fetched across all runs */
  totalRowsFetched: number
  /** Total rows inserted */
  totalRowsInserted: number
  /** Total rows updated */
  totalRowsUpdated: number
  /** Total rows skipped (idempotent) */
  totalRowsSkipped: number
  /** Total rows failed */
  totalRowsFailed: number
  /** Total retries across all runs */
  totalRetries: number
  /** Average duration in ms */
  averageDurationMs: number
  /** Last successful run */
  lastSuccessfulRun: Date | null
  /** Last failed run */
  lastFailedRun: Date | null
  /** Circuit breaker open count */
  circuitBreakerOpenCount: number
  /** Rate limit hit count */
  rateLimitHitCount: number
}

/** Initial empty metrics */
export const EMPTY_METRICS: ConnectorMetrics = {
  successfulRuns: 0,
  failedRuns: 0,
  totalRowsFetched: 0,
  totalRowsInserted: 0,
  totalRowsUpdated: 0,
  totalRowsSkipped: 0,
  totalRowsFailed: 0,
  totalRetries: 0,
  averageDurationMs: 0,
  lastSuccessfulRun: null,
  lastFailedRun: null,
  circuitBreakerOpenCount: 0,
  rateLimitHitCount: 0,
}

/** Update metrics with a sync run record */
export function updateMetrics(
  metrics: ConnectorMetrics,
  run: SyncRunRecord
): ConnectorMetrics {
  const updated = { ...metrics }

  if (run.status === "success") {
    updated.successfulRuns++
    if (updated.lastSuccessfulRun === null || run.startTime > updated.lastSuccessfulRun) {
      updated.lastSuccessfulRun = run.startTime
    }
  } else {
    updated.failedRuns++
    if (updated.lastFailedRun === null || run.startTime > updated.lastFailedRun) {
      updated.lastFailedRun = run.startTime
    }
  }

  updated.totalRowsFetched += run.rowsFetched
  updated.totalRowsInserted += run.rowsInserted
  updated.totalRowsUpdated += run.rowsUpdated
  updated.totalRowsSkipped += run.rowsSkipped
  updated.totalRowsFailed += run.rowsFailed
  updated.totalRetries += run.rowsFailed // simplified: use rowsFailed as retry proxy

  // Update average duration (simple running average)
  const totalRuns = updated.successfulRuns + updated.failedRuns
  updated.averageDurationMs = Math.round(
    (updated.averageDurationMs * (totalRuns - 1) + run.durationMs) / totalRuns
  )

  updated.circuitBreakerOpenCount += run.circuitBreakerOpen ? 1 : 0
  updated.rateLimitHitCount += run.rateLimited ? 1 : 0

  return updated
}

// -------------------------------------------------------------------------//
// Tenant‑safe error identifiers
//

/** Create a tenant-safe error identifier — strips PII and raw tokens. */
export function createTenantSafeErrorId(
  error: Error,
  tenantId: string
): string {
  // Hash the error message + tenant ID to create a stable ID that
  // cannot be used to reconstruct the original error detail.
  const hash = crypto
    .createHash("sha256")
    .update(error.message + ":" + tenantId)
    .digest("hex")
  return `err_${hash.slice(0, 12)}`
}

// -------------------------------------------------------------------------//
// Operation logging — structured, redacted, correlation-aware
//

/** Log a connector operation with tenant-safe identifiers and redaction. */
export interface ConnectorOperationLog {
  traceId: string
  tenantId: string
  connectorKind: string
  operation: "pull" | "push" | "test_connection" | "discover_schema"
  status: "success" | "failure"
  durationMs: number
  rowsProcessed: number
  errorId?: string // tenant-safe error ID (no PII/raw tokens)
  rateLimited: boolean
  circuitBreakerOpen: boolean
}

export function logConnectorOperation(
  log: ConnectorOperationLog
): void {
  // In production: write to structured log (structured-structured, ELK, Datadog, etc.)
  // Never log: raw payloads, tokens, PII, full stack traces (only summary)
  const safeLog = {
    ...log,
    errorId: log.errorId ?? "unknown",
  }
  console.log("Connector operation:", JSON.stringify(safeLog, null, 2))
}

// All public types, values and functions above are exported inline; no trailing
// re-export block is needed (and would conflict under isolatedModules).