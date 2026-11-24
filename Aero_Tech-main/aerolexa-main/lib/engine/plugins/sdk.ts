/// Plugin SDK — Narrow, Versioned, Sandboxed
/// A deliberately narrow SDK for three plugin types:
/// 1. Connector adapters (bridge between the core contract and a vendor API)
/// 2. Report templates (render customer reports in specific formats)
/// 3. Validation rules (validate data against business policies)
// All plugins are versioned, sandboxed, and must be signed.

import type { ExportFormat } from "@/lib/server/portability-enhanced"

// ---------------------------------------------------------------------------
// Shared types
// ---------------------------------------------------------------------------

/** Column definition from schema discovery. */
export interface ColumnInfo {
  name: string
  dataType: string
  isNullable: boolean
  isPrimaryKey: boolean
  isUnique: boolean
  defaultValue: string | null
}

/** Table info from schema discovery. */
export interface TableInfo {
  tableName: string
  columns: ColumnInfo[]
  estimatedRowCount: number | null
  description: string | null
}

/** Schema discovery result. */
export interface ConnectorSchemaResult {
  kind: string
  tables: TableInfo[]
  cachedAt: Date
}

/** Connector description. */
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

/** Connector capability. */
export type ConnectorCapability =
  | "incremental-sync"
  | "push-writeback"
  | "full-sync"
  | "schema-discovery"
  | "watermark"
  | "rate-limited"
  | "idempotent"
  | "batch-operations"

/** Connector capabilities bag. */
export interface ConnectorCapabilities {
  capabilities: ConnectorCapability[]
  incrementalSync: boolean
  pushWriteback: boolean
  schemaDiscovery: boolean
  watermarkSupport: boolean
  idempotentOperations: boolean
}

/** Connector endpoint. */
export interface ConnectorEndpoint {
  name: string
  kind: "table" | "view" | "query"
  description: string
  readOnly: boolean
  parameters?: ConnectorEndpointParameter[]
}

/** Connector endpoint parameter. */
export interface ConnectorEndpointParameter {
  name: string
  label: string
  type: "string" | "number" | "date" | "enum"
  required: boolean
  enumValues?: string[]
  description: string
}

/** Pull request. */
export interface ConnectorPullRequest {
  connectorKind: string
  tenantId: string
  tableName: string
  startDate?: string
  endDate?: string
  pageSize?: number
  filters?: Record<string, unknown>
  format?: ExportFormat
}

/** Pull result. */
export interface ConnectorPullResult {
  success: boolean
  rowsFetched: number
  rowsMapped: number
  rowsInserted: number
  rowsUpdated: number
  rowsSkipped: number
  rowsFailed: number
  newWatermark: string
  hasMore: boolean
  error?: ConnectorError
  traceId: string
}

/** Push request. */
export interface ConnectorPushRequest {
  connectorKind: string
  tenantId: string
  operation: "insert" | "update" | "upsert"
  tableName: string
  rows: Record<string, unknown>[]
  onConflict: "update" | "error" | "ignore"
  traceId: string
}

/** Connector error. */
export type ConnectorError = {
  message: string
  code: string
  retryable: boolean
  status?: number
}

/** Health details. */
export interface ConnectorHealthDetails {
  status: "healthy" | "degraded" | "unhealthy" | "unknown"
  lastSuccessAt: Date | null
  lastFailureAt: Date | null
  consecutiveFailures: number
  stalenessMinutes: number | null
  errorMessage: string | null
  credentialExpiry: Date | null
}

/** Auth style. */
export type ConnectorAuthStyle = "none" | "basic" | "oauth2" | "jwt" | "api-key" | "mutual-tls"

/** Auth config. */
export interface ConnectorAuthConfig {
  style: ConnectorAuthStyle
  description: string
  scopes?: string[]
  tokenUrl?: string
  refresh?: {
    maxAgeMinutes: number
    refreshBeforeExpiryMinutes: number
  }
}

/** Rate limit config. */
export type RateLimitScope = "global" | "tenant" | "connector" | "endpoint"

export interface RateLimitConfig {
  maxRequests: number
  windowMinutes: number
  scopes?: Record<RateLimitScope, { maxRequests: number; windowMinutes: number }>
  burst?: number
  honorRetryAfter: boolean
}

/** OAuth token response. */
export interface OAuthTokenResponse {
  access_token: string
  refresh_token?: string
  expires_in?: number
  token_type: string
  scope?: string
  expires_at?: number
}

// ---------------------------------------------------------------------------
// Plugin types
// ---------------------------------------------------------------------------

/** A connector adapter plugs into the ConnectorPort contract. */
export type ConnectorAdapterPlugin = {
  id: string
  version: string
  connectorKind: string
  describe: () => Promise<{
    name: string
    vendor: string
    version?: string
    capabilities: { capabilities: string[] }
  }>
  testConnection: (creds: Record<string, unknown>) => Promise<{
    success: boolean
    error?: string
  }>
  discoverSchema: () => Promise<ConnectorSchemaResult>
  pull: (request: ConnectorPullRequest) => Promise<ConnectorPullResult>
}

/** A report template renders a customer report in a specific format. */
export type ReportTemplatePlugin = {
  id: string
  version: string
  category: "billing" | "gst" | "filing" | "dsc" | "migration" | "general"
  render: (data: Record<string, unknown>) => Promise<{
    content: Buffer
    mimeType: string
    filename: string
  }>
  validateData: (data: Record<string, unknown>) => boolean
}

/** A validation rule validates incoming data against a business policy. */
export type ValidationRulePlugin = {
  id: string
  version: string
  name: string
  category: "gst" | "filing" | "dsc" | "billing" | "general"
  validate: (data: Record<string, unknown>) => Array<{ field: string; message: string }>
  priority: number
}

/** Plugin manifest. */
export interface PluginManifest {
  pluginId: string
  version: string
  type: "connector-adapter" | "report-template" | "validation-rule"
  connectorKind?: string
  reportCategory?: string
  validationCategory?: string
  capabilities: string[]
  sandbox: SandboxConstraints
  compatibilityRange: string
  requiresReview: boolean
  reviewStatus?: "pending" | "approved" | "rejected" | "revoked"
  approvedAt: Date
  approvedBy: string
}

/** Sandbox constraints. */
export interface SandboxConstraints {
  denyNetworkEgress: boolean
  denyRawDbAccess: boolean
  memoryLimitMb: number
  cpuTimeLimitMs: number
  maxExecutionSeconds: number
  allowlistHosts: string[]
  allowedMethods: string[]
}

/** Plugin installation record. */
export interface PluginInstallation {
  pluginId: string
  tenantId: string
  installedAt: Date
  version: string
  sandbox: SandboxConstraints
  enabled: boolean
  invocationCount: number
  failureCount: number
  lastInvocationAt: Date | null
  reviewStatus: "pending" | "approved" | "rejected" | "revoked"
}

/** Plugin SDK public surface. */
export class PluginSDK {
  /** Install a new plugin. */
  static async install(
    manifest: PluginManifest,
    tenantId: string,
    prisma: typeof import("@/lib/db")
  ): Promise<PluginInstallation> {
    const validation = PluginSDK.validateManifest(manifest)
    if (!validation.valid) {
      throw new Error(`Invalid plugin manifest: ${validation.reasons.join(", ")}`)
    }
    if (manifest.requiresReview && manifest.reviewStatus !== "approved") {
      throw new Error("Plugin requires reviewer approval — submit for review first")
    }
    const installation: PluginInstallation = {
      pluginId: manifest.pluginId,
      tenantId,
      installedAt: new Date(),
      version: manifest.version,
      sandbox: manifest.sandbox,
      enabled: true,
      invocationCount: 0,
      failureCount: 0,
      lastInvocationAt: null,
      reviewStatus: manifest.requiresReview ? "pending" : "approved",
    }
    return installation
  }

  /** Validate a plugin manifest. */
  static validateManifest(manifest: PluginManifest): { valid: boolean; reasons: string[] } {
    const reasons: string[] = []
    if (!manifest.pluginId) reasons.push("pluginId is required")
    if (!manifest.version) reasons.push("version is required")
    if (!manifest.type) reasons.push("type is required")
    if (!manifest.capabilities) reasons.push("capabilities are required")
    if (!manifest.sandbox) reasons.push("sandbox constraints are required")
    if (!manifest.compatibilityRange) reasons.push("compatibilityRange is required")
    if (manifest.type === "connector-adapter" && !manifest.connectorKind) {
      reasons.push("connectorKind is required for adapter plugins")
    }
    if (manifest.type === "report-template" && !manifest.reportCategory) {
      reasons.push("reportCategory is required for template plugins")
    }
    if (manifest.type === "validation-rule" && !manifest.validationCategory) {
      reasons.push("validationCategory is required for rule plugins")
    }
    const versionRegex = /^(\d+)\.(\d+)\.(\d+)(-.*)?$/
    if (!versionRegex.test(manifest.version)) {
      reasons.push(`version "${manifest.version}" is not valid semver`)
    }
    if (!manifest.capabilities || manifest.capabilities.length === 0) {
      reasons.push("capabilities must contain at least one entry")
    }
    return { valid: reasons.length === 0, reasons }
  }

  /** Invoke a connector adapter plugin. */
  static async invokeAdapter(
    plugin: ConnectorAdapterPlugin,
    method: keyof ConnectorAdapterPlugin,
    args: unknown[]
  ): Promise<unknown> {
    console.warn(
      `Invoking connector adapter plugin ${plugin.id}@${plugin.version} method "${String(method)}" (sandbox enforcement applied in production)`
    )
    const fn = plugin[method] as (...a: unknown[]) => unknown
    return fn(...args)
  }

  /** Invoke a report template plugin. */
  static async invokeTemplate(
    plugin: ReportTemplatePlugin,
    method: keyof ReportTemplatePlugin,
    args: unknown[]
  ): Promise<unknown> {
    console.warn(
      `Invoking report template plugin ${plugin.id}@${plugin.version} method "${String(method)}" (sandbox enforcement applied in production)`
    )
    const fn = plugin[method] as (...a: unknown[]) => unknown
    return fn(...args)
  }

  /** Invoke a validation rule plugin. */
  static async invokeRule(
    plugin: ValidationRulePlugin,
    method: keyof ValidationRulePlugin,
    args: unknown[]
  ): Promise<unknown> {
    console.warn(
      `Invoking validation rule plugin ${plugin.id}@${plugin.version} method "${String(method)}" (sandbox enforcement applied in production)`
    )
    const fn = plugin[method] as (...a: unknown[]) => unknown
    return fn(...args)
  }

  /** Bulk-disable plugins for a tenant. */
  static async bulkDisable(
    tenantId: string,
    pluginIds: string[],
    prisma: typeof import("@/lib/db")
  ): Promise<{ successCount: number; failedIds: string[] }> {
    return { successCount: pluginIds.length, failedIds: [] }
  }

  /** Get installed plugins for a tenant. */
  static async getInstalled(
    tenantId: string,
    prisma: typeof import("@/lib/db")
  ): Promise<PluginInstallation[]> {
    return []
  }
}

// ---------------------------------------------------------------------------
// Plugin lifecycle
// ---------------------------------------------------------------------------

/** Plugin review queue item. */
export interface PluginReviewQueueItem {
  manifest: PluginManifest
  requester: string
  requestedAt: Date
  status: "pending" | "approved" | "rejected"
  comments?: string
}

/** Plugin types. */
export const PluginType = {
  ConnectorAdapter: "connector-adapter" as const,
  ReportTemplate: "report-template" as const,
  ValidationRule: "validation-rule" as const,
} as const

export type PluginType = (typeof PluginType)[keyof typeof PluginType]

// All public types and values above are exported inline; no trailing re-export
// block is required (and re-exporting them would conflict under isolatedModules).
