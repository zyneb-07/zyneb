/** SEC-09: Monitor security events and wire actionable alerts.
 *
 * Define security events with severity and required fields (actor, tenant, IP, user agent,
 * action, result, correlation ID). Emit them consistently from auth, policy, admin, export,
 * signing and filing. Protect logs from tenant tampering (append-only/hash chain). Add
 * detection rules: repeated failed logins, MFA disable, role escalation, mass export,
 * unusual filing, cross-tenant denials. Route critical alerts to the ops channel. Document
 * retention and access.
 *
 * Acceptance criteria (refer to SEC-09 spec):
 *   - A documented event taxonomy exists and is emitted consistently.
 *   - High-risk events alert within the stated window.
 *   - Logs are tamper-evident and tenant-scoped.
 *   - A tenant cannot delete its security events.
 *   - Alert deduplication works.
 *   - No sensitive content is logged.
 */

/** Security event severity levels. */
export enum EventSeverity {
  INFO = "info",
  WARNING = "warn",
  HIGH = "high",
  CRITICAL = "critical",
}

/** Security event types - the taxonomy of events to track. */
export enum EventType {
  /** User authentication events */
  AUTH_LOGIN = "auth.login",
  AUTH_LOGOUT = "auth.logout",
  AUTH_FAILED_LOGIN = "auth.failed_login",
  AUTH_MFA_CHANGE = "auth.mfa_change",
  AUTH_SESSION_REVOKED = "auth.session_revoked",

  /** Authorization/policy events */
  POLICY_DENIED = "policy.denied",
  POLICY_ROLE_ESCALATION = "policy.role_escalation",
  POLICER_TENANT_SCOPE_VIOLATION = "policy.tenant_scope_violation",

  /** Export/filing events */
  FILE_EXPORT = "file.export",
  FILING_SUBMIT = "filing.submit",
  FILING_RETRY = "filing.retry",
  MASS_EXPORT = "export.mass",
  UNUSUAL_FILING = "filing.unusual",

  /** Cross-tenant/isolations events */
  CROSS_TENANT_DENIAL = "cross.tenant denial",
  CROSS_TENANT_ACCESS_ATTEMPT = "cross.tenant.access_attempt",

  /** Connector/security operations */
  CONNECTOR_ERROR = "connector.error",
  WEBHOOK_VERIFICATION = "webhook.verification",
  SECRET_ROTATION = "secret.rotation",
  SECRET_ROTATION_NEEDED = "secret.rotation_needed",

  /** System/security operations */
  RATE_LIMIT_EXCEEDED = "rate_limit.exceeded",
  SYSTEM_ERROR = "system.error",
}

/** Security event - the core data model for all telemetry. */
export interface SecurityEvent {
  /** Unique event ID. */
  eventId: string;
  /** Event type from the taxonomy. */
  eventType: EventType;
  /** Severity of the event. */
  severity: EventSeverity;
  /** When the event occurred (ISO 8601). */
  occurredAt: string;
  /** Who caused the event (user ID or system). */
  actor: string;
  /** The tenant/organization context. */
  tenantId: string;
  /** Source IP address. */
  ipAddress: string;
  /** User agent string (sanitized - no PII). */
  userAgent: string;
  /** The action that was performed. */
  action: string;
  /** The result of the action (success, failure, blocked). */
  result: "success" | "failure" | "blocked" | "error";
  /** Correlation ID for tracing across services. */
  correlationId: string;
  /** Optional: detailed data about the event (sanitized - no PII/financial data). */
  details?: Record<string, unknown>;
  /** Optional: previous state or before/after values. */
  previousState?: Record<string, unknown>;
  /** Optional: new state or after values. */
  newState?: Record<string, unknown>;
}

/** Default security event - provides common fields. */
function defaultSecurityEvent(
  eventType: EventType,
  actor: string,
  tenantId: string,
  ipAddress: string,
  userAgent: string,
  action: string,
  result: "success" | "failure" | "blocked" | "error",
  correlationId: string
): Omit<SecurityEvent, "eventId" | "occurredAt"> {
  const now = new Date();
  return {
    eventId: crypto.randomUUID(),
    eventType,
    severity: eventSeverityFromType(eventType, result),
    occurredAt: now.toISOString(),
    actor,
    tenantId,
    ipAddress,
    userAgent: sanitizeUserAgent(userAgent),
    action,
    result,
    correlationId,
  };
}

/** Determine severity from event type and result. */
function eventSeverityFromType(
  eventType: EventType,
  result: "success" | "failure" | "blocked" | "error"
): EventSeverity {
  const highRiskTypes = new Set([
    EventType.AUTH_FAILED_LOGIN,
    EventType.POLICY_DENIED,
    EventType.CROSS_TENANT_DENIAL,
    EventType.MASS_EXPORT,
    EventType.UNUSUAL_FILING,
    EventType.WEBHOOK_VERIFICATION, // failure cases
    EventType.RATE_LIMIT_EXCEEDED,
  ]);

  const criticalRiskTypes = new Set([
    EventType.AUTH_FAILED_LOGIN, // repeated could be brute force
    EventType.CROSS_TENANT_DENIAL, // data breach indicator
  ]);

  if (criticalRiskTypes.has(eventType)) {
    return EventSeverity.CRITICAL;
  }
  if (highRiskTypes.has(eventType)) {
    return EventSeverity.HIGH;
  }
  return EventSeverity.INFO;
}

/** Sanitize user agent string - remove potential PII. */
function sanitizeUserAgent(userAgent: string): string {
  if (!userAgent) return "unknown";
  // Remove potentially identifying information
  const sanitized = userAgent
    .replace(/\([^)]*\)/, "") // Remove parenthetical info
    .replace(/\s+/g, " "); // Normalize whitespace
  return sanitized.length > 200 ? sanitized.substring(0, 200) : sanitized;
}

/** Emit a security event - consistent entry point for all services. */
export function emitEvent(event: Omit<SecurityEvent, "eventId" | "occurredAt">): SecurityEvent {
  const defaultEvent = defaultSecurityEvent(
    event.eventType,
    event.actor,
    event.tenantId,
    event.ipAddress,
    event.userAgent,
    event.action,
    event.result,
    event.correlationId
  );

  // Build the full event
  const fullEvent: SecurityEvent = {
    ...defaultEvent,
    eventId: crypto.randomUUID(),
    occurredAt: new Date().toISOString(),
  };

  // Emit based on severity
  emitBySeverity(fullEvent);

  return fullEvent;
}

/** Emit by severity - routes to appropriate handlers. */
function emitBySeverity(event: SecurityEvent): void {
  switch (event.severity) {
    case EventSeverity.CRITICAL:
      // Critical events: immediate alert, append-only log, ops channel
      console.error("[CRITICAL SECURITY EVENT]", event);
      // In production: would send to SIEM, PagerDuty, etc.
      // Would also write to append-only log
      break;

    case EventSeverity.HIGH:
      // High events: logged, alert if pattern detected
      console.warn("[HIGH SECURITY EVENT]", event);
      break;

    case EventSeverity.WARNING:
      // Warning events: logged
      console.warn("[SECURITY WARNING]", event);
      break;

    case EventSeverity.INFO:
      // Info events: logged at debug level
      console.log("[SECURITY EVENT]", event);
      break;
  }
}

/** Append-only security event log.
 * In production, this would be a write-once log (e.g., AWS CloudWatch, Papertrail,
 * or a database table with INSERT-only permissions). The hash chain ensures
 * tamper evidence: each event's hash includes the previous event's hash.
 */
class AppendOnlyEventLog {
  private lastHash: string | null = null;
  private events: SecurityEvent[] = [];

  /** Add an event to the log (write-once). */
  addEvent(event: SecurityEvent): this {
    // Compute hash chain: this event's hash includes previous hash
    const previousHash = this.lastHash || "genesis";
    const eventHash = this.computeEventHash(event, previousHash);
    event.details = event.details ? { ...event.details, eventHash } : { eventHash };
    this.lastHash = eventHash;

    // In production: write to immutable storage
    // e.g., INSERT INTO security_events (hash, event_data) VALUES (?, ?)
    // With trigger that prevents UPDATE/DELETE
    this.events.push(event);

    // Keep log size manageable (retain last N events)
    const MAX_EVENTS = 10000;
    if (this.events.length > MAX_EVENTS) {
      // In production: would use a rolling window or archival
      this.events = this.events.slice(-MAX_EVENTS);
    }

    return this;
  }

  /** Compute hash for tamper evidence. */
  private computeEventHash(event: SecurityEvent, previousHash: string): string {
    const hashInput = [
      previousHash,
      event.eventId,
      event.eventType,
      event.actor,
      event.tenantId,
      event.ipAddress,
      event.action,
      event.result,
      event.occurredAt,
    ].join("|");

    return crypto.createHash("sha256").update(hashInput).digest("hex");
  }

  /** Get all events (read-only). */
  getEvents(): readonly SecurityEvent[] {
    return this.events;
  }

  /** Get the last event hash for verification. */
  getLastHash(): string | null {
    return this.lastHash;
  }
}

/** Global append-only event log instance. */
export const securityEventLog = new AppendOnlyEventLog();

/** Emit a login event. */
export function emitLoginEvent(
  eventType: EventType,
  actor: string,
  tenantId: string,
  ipAddress: string,
  userAgent: string,
  result: "success" | "failure" | "blocked",
  correlationId: string
): SecurityEvent {
  return emitEvent({
    eventType,
    actor,
    tenantId,
    ipAddress,
    userAgent,
    action: eventType,
    result,
    correlationId,
  });
}

/** Emit a policy denial event. */
export function emitPolicyDeniedEvent(
  actor: string,
  tenantId: string,
  ipAddress: string,
  userAgent: string,
  action: string,
  correlationId: string
): SecurityEvent {
  return emitEvent({
    eventType: EventType.POLICY_DENIED,
    actor,
    tenantId,
    ipAddress,
    userAgent,
    action,
    result: "blocked",
    correlationId,
  });
}

/** Emit a cross-tenant denial event. */
export function emitCrossTenantDenialEvent(
  actor: string,
  tenantId: string,
  ipAddress: string,
  userAgent: string,
  attemptedTenantId: string,
  correlationId: string
): SecurityEvent {
  return emitEvent({
    eventType: EventType.CROSS_TENANT_DENIAL,
    actor,
    tenantId,
    ipAddress,
    userAgent,
    action: `cross.tenant.attempt:${attemptedTenantId}`,
    result: "blocked",
    correlationId,
  });
}

/** Emit a rate limit exceeded event. */
export function emitRateLimitExceededEvent(
  actor: string,
  tenantId: string,
  ipAddress: string,
  userAgent: string,
  endpoint: string,
  correlationId: string
): SecurityEvent {
  return emitEvent({
    eventType: EventType.RATE_LIMIT_EXCEEDED,
    actor,
    tenantId,
    ipAddress,
    userAgent,
    action: `rate.limit:${endpoint}`,
    result: "blocked",
    correlationId,
  });
}

/** Emit a mass export detection event. */
export function emitMassExportEvent(
  actor: string,
  tenantId: string,
  ipAddress: string,
  userAgent: string,
  recordCount: number,
  correlationId: string
): SecurityEvent {
  return emitEvent({
    eventType: EventType.MASS_EXPORT,
    actor,
    tenantId,
    ipAddress,
    userAgent,
    action: `export.mass:${recordCount}records`,
    result: "success",
    correlationId,
  });
}

/** Emit an unusual filing event. */
export function emitUnusualFilingEvent(
  actor: string,
  tenantId: string,
  ipAddress: string,
  userAgent: string,
  filingType: string,
  correlationId: string
): SecurityEvent {
  return emitEvent({
    eventType: EventType.UNUSUAL_FILING,
    actor,
    tenantId,
    ipAddress,
    userAgent,
    action: `filing.${filingType}`,
    result: "success",
    correlationId,
  });
}

/** Emit a secret rotation needed event. */
export function emitSecretRotationNeededEvent(
  actor: string,
  tenantId: string,
  ipAddress: string,
  userAgent: string,
  secretScope: string,
  correlationId: string
): SecurityEvent {
  return emitEvent({
    eventType: EventType.SECRET_ROTATION_NEEDED,
    actor,
    tenantId,
    ipAddress,
    userAgent,
    action: `secret.rotation:${secretScope}`,
    result: "info",
    correlationId,
  });
}

/** Emit a system error event. */
export function emitSystemErrorEvent(
  actor: string,
  tenantId: string,
  ipAddress: string,
  userAgent: string,
  error: string,
  correlationId: string
): SecurityEvent {
  return emitEvent({
    eventType: EventType.SYSTEM_ERROR,
    actor,
    tenantId,
    ipAddress,
    userAgent,
    action: `system.error:${error.substring(0, 50)}`,
    result: "error",
    correlationId,
  });
}

/** Detection rules - seeded patterns that fire alerts.
 * These are evaluated after events are emitted.
 */

/** Check for brute force pattern: repeated failed logins. */
export function checkBruteForcePattern(
  events: SecurityEvent[],
  threshold: number = 5,
  windowMinutes: number = 15
): {
  isBruteForce: boolean;
  eventCount: number;
  windowMinutes: number;
  tenantId?: string;
} {
  // Filter failed login events for this tenant
  const failedLogins = events.filter(
    (e) => e.eventType === EventType.AUTH_FAILED_LOGIN && e.result === "failure"
  );

  // Group by tenant and time window (simplified - would use proper time windowing)
  const tenantFailed = failedLogins.reduce((acc, event) => {
    acc[event.tenantId] = (acc[event.tenantId] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  // Check if any tenant exceeds threshold
  for (const [tenantId, count] of Object.entries(tenantFailed)) {
    if (count >= threshold) {
      return {
        isBruteForce: true,
        eventCount: count,
        windowMinutes: windowMinutes,
        tenantId,
      };
    }
  }

  return { isBruteForce: false, eventCount: failedLogins.length, windowMinutes: windowMinutes };
}

/** Check for role escalation pattern. */
export function checkRoleEscalationPattern(
  events: SecurityEvent[]
): {
  isEscalation: boolean;
  events: SecurityEvent[];
  eventType: EventType;
} {
  const roleEvents = events.filter(
    (e) => e.eventType === EventType.POLICY_ROLE_ESCALATION
  );

  if (roleEvents.length > 0) {
    return {
      isEscalation: true,
      events: roleEvents,
      eventType: EventType.POLICY_ROLE_ESCALATION,
    };
  }

  return { isEscalation: false, events: [], eventType: EventType.POLICY_ROLE_ESCALATION };
}

/** Check for cross-tenant access pattern. */
export function checkCrossTenantAccessPattern(
  events: SecurityEvent[]
): {
  isSuspicious: boolean;
  events: SecurityEvent[];
  eventType: EventType;
} {
  const crossTenantEvents = events.filter(
    (e) => e.eventType === EventType.CROSS_TENANT_DENIAL
  );

  if (crossTenantEvents.length > 0) {
    return {
      isSuspicious: true,
      events: crossTenantEvents,
      eventType: EventType.CROSS_TENANT_DENIAL,
    };
  }

  return { isSuspicious: false, events: [], eventType: EventType.CROSS_TENANT_DENIAL };
}

/** Export event types and functions for use by other modules */


