/// Integration Health Monitoring
/// Per-connection health with last success, staleness, errors, credential expiry,
/// and customer-visible status with badges and actions.

import crypto from "crypto"

import type { ConnectorHealthDetails, ConnectorHealthStatus } from "@/lib/engine/connector-contract"
import type { RateLimiter } from "@/lib/engine/connectors/rate-limit"
import type { SyncRunRecord } from "@/lib/engine/connectors/sync-enhancer"

// -------------------------------------------------------------------------//
// Health state computation
//

/** Compute health from a connector's internal state. */
export function computeConnectorHealth(
  lastSuccessAt: Date | null,
  lastFailureAt: Date | null,
  consecutiveFailures: number,
  credentialExpiry: Date | null,
  watermarkLagMinutes: number | null,
  vendorIncident: boolean | null = false
): ConnectorHealthDetails {
  const now = new Date()
  const stalenessMinutes = watermarkLagMinutes ?? (lastSuccessAt ? Math.round((now.getTime() - lastSuccessAt.getTime()) / 60000) : null)

  // Determine status
  let status: ConnectorHealthStatus = "healthy"

  // Priority order: vendor incident → credential expiry → staleness → failures → healthy
  if (vendorIncident === true) {
    status = "unhealthy"
  } else if (credentialExpiry && new Date(credentialExpiry) < now) {
    status = "unhealthy"
  } else if (consecutiveFailures >= 3) {
    status = "unhealthy"
  } else if (consecutiveFailures >= 1) {
    status = "degraded"
  } else if (stalenessMinutes !== null && stalenessMinutes > 1440) { // > 24h
    status = "degraded"
  } else if (stalenessMinutes !== null && stalenessMinutes > 60) { // > 1h
    status = "degraded"
  } else if (consecutiveFailures === 0 && stalenessMinutes !== null && stalenessMinutes <= 60) {
    status = "healthy"
  } else {
    status = "unknown"
  }

  // Compute error message
  let errorMessage: string | null = null
  if (consecutiveFailures >= 3) {
    errorMessage = `${consecutiveFailures} consecutive failures`
  } else if (credentialExpiry && new Date(credentialExpiry) < now) {
    errorMessage = "Credentials expired"
  } else if (vendorIncident === true) {
    errorMessage = "Vendor incident"
  } else if (stalenessMinutes !== null && stalenessMinutes > 1440) {
    errorMessage = `Data stale by ${stalenessMinutes} minutes`
  }

  return {
    status,
    lastSuccessAt,
    lastFailureAt,
    consecutiveFailures,
    stalenessMinutes: stalenessMinutes ?? null,
    errorMessage,
    credentialExpiry,
  }
}

// -------------------------------------------------------------------------//
// Customer-visible health badge
//

/** Health badge color for UI display */
export type HealthBadgeColor = "green" | "amber" | "red" | "gray"

/** Get the badge color for a health status */
export function healthStatusToBadgeColor(
  status: ConnectorHealthStatus
): HealthBadgeColor {
  switch (status) {
    case "healthy":
      return "green"
    case "degraded":
      return "amber"
    case "unhealthy":
      return "red"
    case "unknown":
    default:
      return "gray"
  }
}

/** Human-readable health status label */
export function healthStatusLabel(status: ConnectorHealthStatus): string {
  switch (status) {
    case "healthy":
      return "Connected"
    case "degraded":
      return "Degraded"
    case "unhealthy":
      return "Disconnected"
    case "unknown":
    default:
      return "Unknown"
  }
}

// -------------------------------------------------------------------------//
// Run history for the UI
//

export interface ConnectorRunHistoryEntry {
  id: string
  startedAt: Date
  endedAt: Date | null
  durationMs: number
  status: "success" | "partial" | "failed"
  rowsFetched: number
  rowsInserted: number
  rowsUpdated: number
  rowsSkipped: number
  rowsFailed: number
  watermarkAfter: string | null
  errorMessage: string | null
  circuitBreakerOpen: boolean
  rateLimited: boolean
}

/** Build a run history entry from a SyncRunRecord */
export function buildRunHistoryEntry(
  run: SyncRunRecord
): ConnectorRunHistoryEntry {
  return {
    id: run.id,
    startedAt: run.startTime,
    endedAt: run.endTime,
    durationMs: run.durationMs,
    status: run.status,
    rowsFetched: run.rowsFetched,
    rowsInserted: run.rowsInserted,
    rowsUpdated: run.rowsUpdated,
    rowsSkipped: run.rowsSkipped,
    rowsFailed: run.rowsFailed,
    watermarkAfter: run.watermarkAfter === null ? null : String(run.watermarkAfter),
    errorMessage: run.error ?? null,
    circuitBreakerOpen: run.circuitBreakerOpen,
    rateLimited: run.rateLimited,
  }
}

// -------------------------------------------------------------------------//
// Tenant-safe health summary (for API responses)
//

export interface TenantHealthSummary {
  connectorKind: string
  status: ConnectorHealthStatus
  badgeColor: HealthBadgeColor
  lastSuccessAt: Date | null
  lastFailureAt: Date | null
  stalenessMinutes: number | null
  consecutiveFailures: number
  errorMessage: string | null
  daysSinceLastSuccess: number | null
  actions: HealthAction[]
}

/** Available health actions for the tenant */
export type HealthAction = 
  | { id: "resync"; label: "Resync now"; disabled: boolean; requiresAuth: boolean }
  | { id: "testConnection"; label: "Test connection"; disabled: boolean; requiresAuth: boolean }
  | { id: "renewCredentials"; label: "Renew credentials"; disabled: boolean; requiresAuth: true }
  | { id: "contactSupport"; label: "Contact support"; disabled: false; requiresAuth: false }

/** Compute tenant health summary */
export function computeTenantHealthSummary(
  kind: string,
  health: ConnectorHealthDetails,
  runHistory: ConnectorRunHistoryEntry[]
): TenantHealthSummary {
  const now = new Date()
  const daysSinceLastSuccess = health.lastSuccessAt
    ? Math.round((now.getTime() - health.lastSuccessAt.getTime()) / 86400000)
    : null

  // Determine actions based on status
  const actions: HealthAction[] = []

  if (health.status === "healthy") {
    actions.push(
      { id: "resync", label: "Resync now", disabled: false, requiresAuth: false },
      { id: "testConnection", label: "Test connection", disabled: false, requiresAuth: false }
    )
  } else if (health.status === "degraded") {
    actions.push(
      { id: "resync", label: "Resync now", disabled: false, requiresAuth: false },
      { id: "testConnection", label: "Test connection", disabled: false, requiresAuth: false }
    )
    if (health.consecutiveFailures > 0) {
      actions.push(
        { id: "renewCredentials", label: "Renew credentials", disabled: false, requiresAuth: true }
      )
    }
  } else if (health.status === "unhealthy") {
    actions.push(
      { id: "testConnection", label: "Test connection", disabled: false, requiresAuth: false },
      { id: "renewCredentials", label: "Renew credentials", disabled: false, requiresAuth: true },
      { id: "contactSupport", label: "Contact support", disabled: false, requiresAuth: false }
    )
  }

  return {
    connectorKind: kind,
    status: health.status,
    badgeColor: healthStatusToBadgeColor(health.status),
    lastSuccessAt: health.lastSuccessAt,
    lastFailureAt: health.lastFailureAt,
    stalenessMinutes: health.stalenessMinutes,
    consecutiveFailures: health.consecutiveFailures,
    errorMessage: health.errorMessage,
    daysSinceLastSuccess,
    actions,
  }
}

// -------------------------------------------------------------------------//
// Vendor incident awareness
//

/** A vendor incident that affects multiple tenants */
export interface VendorIncident {
  id: string
  vendor: string
  description: string
  affectedConnectors: string[] // connector kinds affected
  reportedAt: Date
  resolvedAt: Date | null
  severity: "info" | "warning" | "critical"
}

// Track active vendor incidents (in production would be a DB table)
export const activeVendorIncidents: Map<string, VendorIncident> = new Map()

/** Report a vendor incident */
export function reportVendorIncident(incident: VendorIncident): void {
  activeVendorIncidents.set(incident.id, incident)
}

/** Get incident affecting a connector kind */
export function getIncidentForConnector(kind: string): VendorIncident | null {
  for (const incident of activeVendorIncidents.values()) {
    if (incident.affectedConnectors.includes(kind)) {
      return incident
    }
  }
  return null
}

// -------------------------------------------------------------------------//
// Exported types (individually exported above)
// No duplicate re-export block needed — each item is already exported via its declaration.
