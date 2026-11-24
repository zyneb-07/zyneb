/**
 * Security audit events – structured JSON logs that are written on every
 * authentication, authorization, org‑membership change, privileged action,
 * sensitive export, or suspicious access pattern.
 *
 * Never log passwords, access tokens, private keys, or raw financial payloads.
 * The logger outputs JSON so downstream collectors (Loki, Datadog, ELK, etc.)
 * can index on `eventType` for alerting and forensics.
 */
import { NextRequest } from 'next/server';
import pino from 'pino';

export enum AuditEventType {
  AUTH_SUCCESS = 'AUTH_SUCCESS',
  AUTH_FAILURE = 'AUTH_FAILURE',
  ORG_MEMBER_ADD = 'ORG_MEMBER_ADD',
  ORG_MEMBER_REMOVE = 'ORG_MEMBER_REMOVE',
  PRIVILEGE_CHANGE = 'PRIVILEGE_CHANGE',
  SENSITIVE_EXPORT = 'SENSITIVE_EXPORT',
  ADMIN_ACTION = 'ADMIN_ACTION',
  SUSPICIOUS_ACCESS = 'SUSPICIOUS_ACCESS',
}

/** Pino logger instance – configure `LOG_LEVEL` and a transport in production. */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  // In production you may want to add a transport, e.g.:
  // transport: { target: 'pino/loki', options: { url: 'http://loki:3100' } },
});

/** Log a successful sign‑in (next‑auth callback). */
export function logAuthSuccess(userId: string, orgId?: string) {
  logger.info({ eventType: AuditEventType.AUTH_SUCCESS, userId, organizationId: orgId });
}

/** Log a failed sign‑in (wrong password, rate‑limit, etc.). */
export function logAuthFailure(userId?: string, reason?: string) {
  logger.warn({ eventType: AuditEventType.AUTH_FAILURE, userId, reason });
}

/** Log when a user is added to / removed from an organization. */
export function logOrgMemberChange(userId: string, orgId: string, action: 'ADD' | 'REMOVE') {
  logger.info({
    eventType: action === 'ADD' ? AuditEventType.ORG_MEMBER_ADD : AuditEventType.ORG_MEMBER_REMOVE,
    userId,
    organizationId: orgId,
  });
}

/** Log when a user’s role (e.g. org member role) changes. */
export function logPrivilegeChange(
  userId: string,
  orgId: string,
  oldRole: string,
  newRole: string
) {
  logger.info({
    eventType: AuditEventType.PRIVILEGE_CHANGE,
    userId,
    organizationId: orgId,
    oldRole,
    newRole,
  });
}

/** Log when a user downloads or exports a PDF, GST return, or any other
 *  data that contains PII or financial figures. */
export function logSensitiveExport(
  userId: string,
  orgId: string,
  resource: string, // e.g. 'gst-pdf', 'audit-report', 'invoice-csv'
  format: string
) {
  logger.info({
    eventType: AuditEventType.SENSITIVE_EXPORT,
    userId,
    organizationId: orgId,
    resource,
    format,
  });
}

/** Log any admin‑only action (promote/demote user, toggle RLS, change period status). */
export function logAdminAction(
  adminUserId: string,
  targetUserId: string,
  action: string,
  orgId?: string
) {
  logger.info({
    eventType: AuditEventType.ADMIN_ACTION,
    adminUserId,
    targetUserId,
    action,
    organizationId: orgId,
  });
}

/** Log when the middleware detects a suspicious access pattern (missing org‑context,
 *  request from an IP that has never been seen for this org, etc.). */
export function logSuspiciousAccess(req: NextRequest, reason: string) {
  // `ip` is not on the typed NextRequest, pull from headers or fallback.
  const ip = (req.headers.get('x-forwarded-for') ?? (req as any).socket?.remoteAddress ?? 'unknown').replace(/::ffff:/, '');
  logger.warn({
    eventType: AuditEventType.SUSPICIOUS_ACCESS,
    ip,
    path: req.nextUrl.pathname,
    query: req.nextUrl.search,
    reason,
  });
}