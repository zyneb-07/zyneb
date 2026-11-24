import type { Metadata } from "next"
import { NextResponse } from "next/server"

// Component health status types
export type HealthStatus = "operational" | "degraded" | "partial_outage" | "major_outage" | "unknown"

export interface ComponentHealth {
  id: string
  name: string
  status: HealthStatus
  lastChecked: Date
  details?: string
}

export interface StatusPageData {
  pageId: string
  timestamp: Date
  components: ComponentHealth[]
  incidents: IncidentSummary[]
  lastUpdated: Date
}

export interface IncidentSummary {
  id: string
  title: string
  severity: "sev1" | "sev2" | "sev3" | "sev4"
  status: "identified" | "investigating" | "monitoring" | "resolved"
  startedAt: Date
  resolvedAt?: Date
}

// Simulated component health data
const COMPONENTS: ComponentHealth[] = [
  { id: "web-app", name: "Web App", status: "operational", lastChecked: new Date() },
  { id: "api-gateway", name: "API Gateway", status: "operational", lastChecked: new Date() },
  { id: "filing-gateway", name: "Filing Gateway", status: "operational", lastChecked: new Date() },
  { id: "e-invoice-irp", name: "e-Invoice/IRP", status: "operational", lastChecked: new Date() },
  { id: "dsc-signing", name: "DSC Signing", status: "operational", lastChecked: new Date() },
  { id: "exports", name: "Exports", status: "operational", lastChecked: new Date() },
  { id: "email", name: "Email Notifications", status: "operational", lastChecked: new Date() },
]

const INCIDENTS: IncidentSummary[] = []

// Get component health for all components
export function getComponentHealth(): ComponentHealth[] {
  return COMPONENTS
}

// Get status page data
export function getStatusPageData(): StatusPageData {
  return {
    pageId: "ledgerly-status-page",
    timestamp: new Date(),
    components: getComponentHealth(),
    incidents: INCIDENTS,
    lastUpdated: new Date(),
  }
}

// API route handler
export const GET = async () => {
  const data = getStatusPageData()
  return NextResponse.json(data)
}

// Generate static metadata
export const revalidate = 60 // Revalidate every 60 seconds

export const metadata: Metadata = {
  title: "Ledgerly Status Page",
  description: "Real-time status of Ledgerly services and components",
}