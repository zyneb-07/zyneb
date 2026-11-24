/// Incident Severity Levels
/// Defines the urgency and response time requirements for incidents

export type SeverityLevel = 
  | "sev1" | "sev2" | "sev3" | "sev4"

export interface SeverityDefinition {
  level: SeverityLevel
  name: string
  description: string
  maxResponseTime: number  // minutes
  maxResolutionTime: number  // hours
  escalationMinutes: number  // before escalation
  customerNotification: boolean  // should customers be notified
  internalOnly: boolean  // internal incident only
}

/// Sev1 - Critical outage affecting all customers
/// Response: 15 minutes
/// Resolution: 4 hours
/// Customer notification required within 30 minutes
export const SEV1: SeverityDefinition = {
  level: "sev1",
  name: "Critical Outage",
  description: "Complete service outage affecting all customers or a critical feature",
  maxResponseTime: 15,
  maxResolutionTime: 4,
  escalationMinutes: 30,
  customerNotification: true,
  internalOnly: false,
}

/// Sev2 - Major degradation affecting significant customers
/// Response: 30 minutes
/// Resolution: 8 hours
/// Customer notification required within 1 hour
export const SEV2: SeverityDefinition = {
  level: "sev2",
  name: "Major Degradation",
  description: "Significant degradation of service affecting a subset of customers",
  maxResponseTime: 30,
  maxResolutionTime: 8,
  escalationMinutes: 60,
  customerNotification: true,
  internalOnly: false,
}

/// Sev3 - Minor degradation or degradation affecting non-critical features
/// Response: 2 hours
/// Resolution: 24 hours
/// Customer notification optional
export const SEV3: SeverityDefinition = {
  level: "sev3",
  name: "Minor Degradation",
  description: "Minor degradation or feature-level issue",
  maxResponseTime: 120,
  maxResolutionTime: 24,
  escalationMinutes: 240,
  customerNotification: false,
  internalOnly: false,
}

/// Sev4 - Informational or cosmetic issue
/// Response: 8 hours (next business day)
/// Resolution: 5 business days
/// Internal notification only
export const SEV4: SeverityDefinition = {
  level: "sev4",
  name: "Informational",
  description: "Cosmetic issue, documentation gap, or non-impactful bug",
  maxResponseTime: 480,
  maxResolutionTime: 120,
  escalationMinutes: 1440,
  customerNotification: false,
  internalOnly: true,
}

/// Severity mapping by plan tier
export const SEVERITY_BY_PLAN = {
  free: SEV3,  // Free tier gets slower response
  pro: SEV2,
  firm: SEV1,  // Firm tier gets fastest response
}

/// Default incident commander and roles
export interface IncidentRole {
  name: string
  title: string
  responsibilities: string[]
}

export const INCIDENT_ROLES = {
  incidentCommander: {
    name: "Incident Commander",
    title: " leads the incident response",
    responsibilities: ["Make go/no-go decisions", "Coordinate resources", "Communicate with stakeholders"],
  },
  commsLead: {
    name: "Comms Lead",
    title: "Manages customer and internal communication",
    responsibilities: ["Draft customer notices", "Update status page", "Manage media inquiries"],
  },
  scribe: {
    name: "Scribe",
    title: "Documents all decisions and timeline",
    responsibilities: ["Log all decisions with timestamps", "Track action items", "Prepare postmortem"],
  },
  engineer: {
    name: "Engineering Lead",
    title: "Leads the technical investigation",
    responsibilities: ["Investigate root cause", "Implement fix", "Verify resolution"],
  },
}