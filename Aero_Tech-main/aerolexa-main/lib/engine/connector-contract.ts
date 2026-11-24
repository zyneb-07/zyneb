/// Connector Contract Port
/// Defines the interface every connector must implement.
// This is the "conformance kit" — connectors that deviate must live in adapters.

import { createHash } from "crypto"

import { EvidenceManifest } from "@/lib/server/audit-packager"
import { ExportFormat } from "@/lib/server/portability-enhanced"
import { generateTenantExport, ExportRequest } from "@/lib/server/portability-enhanced"

import { ConnectorConfig } from "./config"


// Rate limit configurations per connector kind
export type RateLimitConfig = {
  requestsPerMinute: number
  requestsPerDay: number
  burstAllowed: boolean
}

// Health status of a connector connection
export type ConnectorHealthStatus = "healthy" | "degraded" | "unhealthy" | "unknown"

// Detailed health information
export interface ConnectorHealthDetails {
  status: ConnectorHealthStatus
  lastSuccessAt: Date | null
  lastFailureAt: Date | null
  consecutiveFailures: number
  stalenessMinutes: number | null
  errorMessage: string | null
  credentialExpiry: Date | null
}

// Base result types for connector operations
export type ConnectorResult<T = unknown> = 
  | { success: true; data: T; error?: never }
  | { success: false; data?: never; error: ConnectorError }

export interface ConnectorError {
  message: string
  code: string
  retryable: boolean
  status?: number
}

// ---------------------------------------------------------------------------
// The Connector Port — every kind (PostgreSQL, Tally, Xero, etc.) must satisfy
// this contract. Vendor‑specific quirks belong in adapters, not the core.
// ---------------------------------------------------------------------------

export interface ConnectorPort {
  /// Human-readable kind identifier (matching the Prisma `Plugin.kind` values)
  kind: string

  /// Describe the connector capabilities
  describe(): Promise<ConnectorDescription>

  /// Test that credentials work (lightweight check, no data movement)
  testConnection(): Promise<ConnectorResult<ConnectorHealthDetails>>

  /// Discover the schema available at the connector (tables, columns, types)
  discoverSchema(): Promise<ConnectorSchemaResult>

  /// Pull rows for a given table/table set — idempotent, with watermark
  pull(request: ConnectorPullRequest): Promise<ConnectorPullResult>

  /// Optional push — some connectors support writing back
  push?(request: ConnectorPushRequest): Promise<ConnectorResult>

  /// Rate limit information for this connector kind
  rateLimit(): RateLimitConfig

  /// Health check — called by the orchestration layer
  health(): Promise<ConnectorHealthDetails>
}

// ---------------------------------------------------------------------------
// Description returned by describe()
// ---------------------------------------------------------------------------

export interface ConnectorDescription {
  kind: string
  name: string
  vendor: string
  version?: string
  capabilities: ConnectorCapabilities
  endpoints: ConnectorEndpoint[]
  supportedFormats: ExportFormat[]
  pricing?: {
    tier: "free" | "pro" | "firm"
    monthlyPrice?: number
  }
}

// Capabilities bitmask
export type ConnectorCapability = 
  | "incremental-sync" 
  | "push-writeback" 
  | "full-sync" 
  | "schema-discovery" 
  | "watermark" 
  | "rate-limited" 
  | "idempotent" 
  | "batch-operations"

export interface ConnectorCapabilities {
  capabilities: ConnectorCapability[]
  incrementalSync: boolean
  pushWriteback: boolean
  schemaDiscovery: boolean
  watermarkSupport: boolean
  idempotentOperations: boolean
}

// Endpoint description
export interface ConnectorEndpoint {
  name: string
  kind: "table" | "view" | "query"
  description: string
  readOnly: boolean
  parameters?: ConnectorEndpointParameter[]
}

// Endpoint parameter for filtering
export interface ConnectorEndpointParameter {
  name: string
  label: string
  type: "string" | "number" | "date" | "enum"
  required: boolean
  enumValues?: string[]
  description: string
}

// ---------------------------------------------------------------------------
// Pull request — what the orchestration layer sends to pull()
// ---------------------------------------------------------------------------

export interface ConnectorPullRequest {
  connectorKind: string
  tenantId: string
  tableName: string
  startDate?: Date // watermark — pull only rows since this date
  endDate?: Date
  pageSize?: number
  // Optional: filter parameters from the endpoint
  filters?: Record<string, unknown>
  // Optional: format requested
  format?: ExportFormat
}

// ---------------------------------------------------------------------------
// Pull result — returned by pull()
// ---------------------------------------------------------------------------

export interface ConnectorPullResult {
  success: boolean
  rowsFetched: number
  rowsMapped: number
  rowsInserted: number
  rowsUpdated: number
  rowsSkipped: number // idempotent — already existed
  rowsFailed: number
  newWatermark: Date // the newest date/value processed
  hasMore: boolean // whether more rows are available
  error?: ConnectorError
  traceId: string // for observability
}

// ---------------------------------------------------------------------------
// Push request — optional, for connectors with write-back
// ---------------------------------------------------------------------------

export interface ConnectorPushRequest {
  connectorKind: string
  tenantId: string
  operation: "insert" | "update" | "upsert"
  tableName: string
  rows: Record<string, unknown>[]
  onConflict: "update" | "error" | "ignore"
  traceId: string
}

// ---------------------------------------------------------------------------
// Schema discovery result
// ---------------------------------------------------------------------------

export interface ConnectorSchemaResult {
  kind: string
  tables: ConnectorTableInfo[]
  // Cached at describe() time; invalidated on config change
  cachedAt: Date
}

export interface ConnectorTableInfo {
  tableName: string
  columns: ConnectorColumnInfo[]
  estimatedRowCount: number | null
  description: string | null
}

export interface ConnectorColumnInfo {
  name: string
  dataType: string // PostgreSQL/SQL type name
  isNullable: boolean
  isPrimaryKey: boolean
  isUnique: boolean
  defaultValue: string | null
}

// ---------------------------------------------------------------------------
// Health — returned by health() and testConnection()
// ---------------------------------------------------------------------------

export interface ConnectorHealthSummary {
  kind: string
  status: ConnectorHealthStatus
  lastSuccessAt: Date | null
  lastFailureAt: Date | null
  consecutiveFailures: number
  stalenessMinutes: number | null
  errorMessage: string | null
}

/// Minimum conformance kit every connector must pass
export const CONFORMANCE_KIT = {
  /// 1. describe() returns valid description with kind, name, vendor
  describe: true,
  
  /// 2. testConnection() succeeds with valid credentials, fails with invalid
  testConnection: true,
  
  /// 3. discoverSchema() returns table list without errors
  discoverSchema: true,
  
  /// 4. pull() is idempotent — second call with same watermark returns 0 new rows
  pullIdempotent: true,
  
  /// 5. pull() respects watermark — only rows since watermark are returned
  pullRespectsWatermark: true,
  
  /// 6. rateLimit() returns positive integers
  rateLimitValid: true,
  
  /// 7. health() returns a valid status enum
  healthValid: true,
}

// ---------------------------------------------------------------------------
// Connector capability matrix (published per connector)
// ---------------------------------------------------------------------------

export const CONNECTOR_CAPABILITY_MATRIX: Record<string, ConnectorDescription> = {
  // These will be populated as connectors are onboarded
  // Example structure:
  // tally: {
  //   kind: "tally",
  //   name: "Tally ERP9",
  //   vendor: "Tally Solutions",
  //   capabilities: { capabilities: ["incremental-sync", "watermark", "idempotent"], ... },
  //   endpoints: [...],
  //   supportedFormats: ["json", "csv"],
  // },
}

// ---------------------------------------------------------------------------
// Authentication styles supported by the port
// ---------------------------------------------------------------------------

export type ConnectorAuthStyle = 
  | "none"           // no auth (public data)
  | "basic"          // username/password
  | "oauth2"         // OAuth 2.0 with token refresh
  | "jwt"            // JWT key-pair or symmetric
  | "api-key"        // static API key in header
  | "mutual-tls"     // mTLS certificates

export interface ConnectorAuthConfig {
  style: ConnectorAuthStyle
  description: string
  scopes?: string[] // OAuth scopes, if applicable
  tokenUrl?: string // OAuth token endpoint
  refresh?: {
    // Refresh logic config
    maxAgeMinutes: number
    refreshBeforeExpiryMinutes: number
  }
}

// ---------------------------------------------------------------------------
// Utility: normalize a connector kind name
// ---------------------------------------------------------------------------

export function normalizeConnectorKind(kind: string): string {
  return kind.trim().toLowerCase().replace(/\s+/g, "-")
}

// ---------------------------------------------------------------------------
// Capability check helpers
// ---------------------------------------------------------------------------

export function hasCapability(
  capabilities: ConnectorCapabilities,
  required: ConnectorCapability
): boolean {
  return capabilities.capabilities.includes(required)
}

export function checkCapabilities(
  capabilities: ConnectorCapabilities,
  required: ConnectorCapability[]
): { 
  allPresent: boolean 
  missing: ConnectorCapability[]
} {
  const missing: ConnectorCapability[] = []
  for (const req of required) {
    if (!hasCapability(capabilities, req)) {
      missing.push(req)
    }
  }
  return {
    allPresent: missing.length === 0,
    missing,
  }
}

// ---------------------------------------------------------------------------
// Connector orchestration — pure functions that operate on the port,
// containing no vendor-specific logic.
// ---------------------------------------------------------------------------

/** Build a standard watermark filter from a pull request */
export function buildWatermarkFilter(
  request: ConnectorPullRequest
): Record<string, unknown> | null {
  if (request.startDate === undefined) return null
  
  const start = request.startDate instanceof Date 
    ? request.startDate.toISOString() 
    : String(request.startDate)
  
  // Return null to signal "full pull" — the engine decides
  return { lastUpdated: start }
}

/** Format a pull result for the UI / API response */
export function formatPullResult(
  result: ConnectorPullResult,
  traceId: string
): ConnectorPullResult {
  return {
    ...result,
    traceId,
  }
}

/** Check if a pull result indicates the watermark should advance */
export function shouldAdvanceWatermark(
  result: ConnectorPullResult
): boolean {
  return result.rowsFailed === 0 && result.rowsInserted > 0
}

/** Calculate staleness in minutes from last success */
export function calculateStaleness(
  lastSuccessAt: Date | null,
  now: Date = new Date()
): number | null {
  if (!lastSuccessAt) return null
  return Math.round((now.getTime() - lastSuccessAt.getTime()) / 60000)
}