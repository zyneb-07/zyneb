/// Incident Communication Templates
/// Pre-written templates for each incident phase

import { SeverityLevel, SeverityDefinition } from "./severity-model"

export interface IncidentTemplate {
  id: string
  severity: SeverityLevel
  phase: "initial" | "update" | "resolution" | "postmortem"
  subject: string
  body: string
  variables: string[]
}

export const INCIDENT_TEMPLATES = {
  /// Initial Notice - Sent within maxResponseTime of incident detection
  initialNotice: (incident: {
    severity: SeverityLevel
    title: string
    startedAt: Date
    affectedComponents: string[]
    estimatedResolution?: Date
  }) => {
    const severity = {
      sev1: "Critical outage detected - engineering team investigating",
      sev2: "Major degradation detected - team investigating",
      sev3: "Minor issue being investigated",
      sev4: "Informational update"
    }[incident.severity]

    return {
      id: "initial-notice",
      severity: incident.severity,
      phase: "initial",
      subject: `[${severity}] ${incident.title}`,
      body: `🚨 Incident detected at ${incident.startedAt.toISOString()}\n\n` +
            `**Title:** ${incident.title}\n` +
            `**Severity:** ${incident.severity.toUpperCase()}\n` +
            `**Affected Components:** ${incident.affectedComponents.join(", ")}\n` +
            `**Status:** Engineering team investigating. ` +
            (incident.estimatedResolution 
              ? `Estimated resolution: ${incident.estimatedResolution.toISOString()}` 
              : "No ETA at this time") +
            `\n\nWe are working to resolve this issue and will provide updates every ${ 
              incident.severity === "sev1" ? "30 minutes" :
              incident.severity === "sev2" ? "1 hour" :
              incident.severity === "sev3" ? "2 hours" :
              "4 hours"
            }.\n\nWe apologize for the inconvenience.`,
      variables: ["title", "startedAt", "affectedComponents", "estimatedResolution"],
    }
  },

  /// Update Template - Sent at regular intervals
  update: (incident: {
    severity: SeverityLevel
    title: string
    updateNumber: number
    updates: string[]
    resolvedAt?: Date
  }) => {
    const severityLabels = {
      sev1: "Critical",
      sev2: "Major",
      sev3: "Minor",
      sev4: "Informational",
    }

    return {
      id: "incident-update",
      severity: incident.severity,
      phase: "update",
      subject: `[Update ${incident.updateNumber}] ${incident.title} - ${severityLabels[incident.severity]}`,
      body: `**Update #${incident.updateNumber}** - ${new Date().toISOString()}\n\n` +
            `${incident.updates.join("\n\n")}\n\n` +
            (incident.resolvedAt
              ? `**Resolution:** Issue resolved at ${incident.resolvedAt.toISOString()}\n\n` +
                `Thank you for your patience. We are monitoring the system to ensure stability.`
              : "") +
            `\n\n---\nThis is an automated update from the Ledgerly incident response team.`,
      variables: ["updateNumber", "updates", "resolvedAt"],
    }
  },

  /// Resolution Notice - Sent when incident is resolved
  resolutionNotice: (incident: {
    severity: SeverityLevel
    title: string
    startedAt: Date
    resolvedAt: Date
    rootCause?: string
    affectedComponents: string[]
  }) => {
    const duration = Math.round((incident.resolvedAt.getTime() - incident.startedAt.getTime()) / 60000)

    return {
      id: "resolution-notice",
      severity: incident.severity,
      phase: "resolution",
      subject: `[RESOLVED] ${incident.title}`,
      body: `✅ **Issue Resolved**\n\n` +
            `**Title:** ${incident.title}\n` +
            `**Duration:** ${duration} minutes\n` +
            `**Resolved at:** ${incident.resolvedAt.toISOString()}\n\n` +
            (incident.rootCause
              ? `**Root Cause:** ${incident.rootCause}\n\n`
              : "") +
            `**Affected Components:** ${incident.affectedComponents.join(", ")}\n\n` +
            `**Postmortem:** A blameless postmortem will be published within 5 business days.` +
            `\n\nWe apologize for the disruption and thank you for your patience.`,
      variables: ["title", "duration", "resolvedAt", "rootCause", "affectedComponents"],
    }
  },

  /// Postmortem Template - Due within 5 business days
  postmortem: (incident: {
    severity: SeverityLevel
    title: string
    startedAt: Date
    resolvedAt: Date
    rootCause: string
    timeline: { time: Date; event: string }[]
    actionItems: { owner: string; description: string; dueDate: Date }[]
    participants: string[]
  }) => {
    const duration = Math.round((incident.resolvedAt.getTime() - incident.startedAt.getTime()) / 60000)

    const actionItemsHtml = incident.actionItems.map(
      (item, i) => `${i + 1}. **${item.owner}** - ${item.description} (due: ${item.dueDate.toISOString()})`
    ).join("\n")

    return {
      id: "postmortem",
      severity: incident.severity,
      phase: "postmortem",
      subject: `[POSTMORTEM] ${incident.title}`,
      body: `# Blamessless Postmortem: ${incident.title}\n\n` +
            `**Incident Date:** ${incident.startedAt.toISOString()}\n` +
            `**Resolution Date:** ${incident.resolvedAt.toISOString()}\n` +
            `**Duration:** ${duration} minutes\n\n` +
            `## Timeline\n` +
            incident.timeline.map(entry => 
              `- **${entry.time.toISOString()}**: ${entry.event}`
            ).join("\n") +
            `\n## Root Cause\n${incident.rootCause}\n\n` +
            `## Action Items\n${actionItemsHtml || "No action items identified"}\n\n` +
            `## Participants\n${incident.participants.join(", ")}\n\n` +
            `---+\n*This postmortem was completed within 5 business days of incident resolution, ` +
            `as required for Sev1/Sev2 incidents. This is a blameless review focusing on ` +
            `system improvements, not individual blame.*`,
      variables: ["title", "startedAt", "resolvedAt", "rootCause", "timeline", "actionItems", "participants"],
    }
  },
}