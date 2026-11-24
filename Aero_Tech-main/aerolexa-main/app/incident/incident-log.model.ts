/// Incident Log Model
/// Stores incident records with timestamps, severity, roles and resolution data

import { SeverityLevel, SeverityDefinition, IncidentRole } from "./severity-model"

export interface IncidentLog {
  id: string
  incidentId: string  // unique incident identifier
  title: string
  description: string
  severity: SeverityLevel
  status: "open" | "in-progress" | "resolved" | "postmortem"
  startedAt: Date
  resolvedAt?: Date
  
  /// Incident Commander and Roles
  incidentCommander: string  // user ID
  commsLead: string  // user ID
  scribe: string  // user ID
  engineeringLead: string  // user ID
  
  /// Timeline entries
  timeline: { time: Date; event: string; author: string }[]
  
  /// Root cause and resolution
  rootCause?: string
  resolutionNotes?: string
  
  /// Customer communication
  customerNotifiedAt?: Date
  customerNotificationSent: boolean
  statusPageUpdate: boolean
  
  /// Postmortem
  postmortemId?: string
  postmortemDueAt: Date  // 5 business days from resolution
  postmortemCompleted: boolean
  
  /// Metrics
  durationMinutes: number
  escalationAt?: Date
  resolutionAt?: Date
  
  createdAt: Date
  updatedAt: Date
}

/// Incident state machine transitions
export const INCIDENT_TRANSITIONS = {
  open: ["in-progress"],
  in_progress: ["resolved", "escalated"],
  resolved: ["postmortem"],
  postmortem: [],
}

/// Escalation rules by severity
export const ESCALATION_RULES = {
  sev1: {
    escalateAt: (startedAt: Date) => new Date(startedAt.getTime() + 30 * 60000), // 30 min
    notify: ["incidentCommander", "commsLead", "engineeringLead"],
  },
  sev2: {
    escalateAt: (startedAt: Date) => new Date(startedAt.getTime() + 60 * 60000), // 1 hour
    notify: ["incidentCommander", "commsLead"],
  },
  sev3: {
    escalateAt: (startedAt: Date) => new Date(startedAt.getTime() + 4 * 60 * 60000), // 4 hours
    notify: ["incidentCommander"],
  },
  sev4: {
    escalateAt: null, // No auto-escalation
    notify: [],
  },
}

/// Default incident log creation
export const createInitialIncident = (): IncidentLog => ({
  id: crypto.randomUUID(),
  incidentId: crypto.randomUUID(),
  title: "",
  description: "",
  severity: "sev4",
  status: "open",
  startedAt: new Date(),
  incidentCommander: "",
  commsLead: "",
  scribe: "",
  engineeringLead: "",
  timeline: [],
  customerNotificationSent: false,
  statusPageUpdate: false,
  postmortemDueAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000), // 5 business days
  postmortemCompleted: false,
  durationMinutes: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
})