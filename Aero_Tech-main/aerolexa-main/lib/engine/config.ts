// Connector configuration types and defaults
// Single source of truth for connector-related configuration

/** Connector configuration interface */
export interface ConnectorConfig {
  kind: ConnectorKind
  name: string
  description?: string
  credentials?: Record<string, unknown>
  rateLimit?: RateLimitConfig
  healthCheck?: { url: string; interval: number }
}

/** Rate limit configurations per connector kind */
export type RateLimitConfig = {
  requestsPerMinute: number
  requestsPerDay: number
  burstAllowed: boolean
}

/** Health status of a connector connection */
export type ConnectorHealthStatus = "healthy" | "degraded" | "unhealthy" | "unknown"

/** Connector kind identifier */
export type ConnectorKind = "gst" | "dsc" | "razorpay" | "irp" | "tally" | "xero" | "zoho-books" | "snowflake" | "postgres" | "mongodb" | "bigquery" | "mail" | "custom"

/** Connector status */
export type ConnectorStatus = "configured" | "not-configured" | "error" | "offline"

/** Default rate limit values */
export const DEFAULT_RATE_LIMIT: RateLimitConfig = {
  requestsPerMinute: 60,
  requestsPerDay: 1000,
  burstAllowed: true,
}