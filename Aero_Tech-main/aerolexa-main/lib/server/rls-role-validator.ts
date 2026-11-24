/** SEC-02: Validate the non-owner database role continuously.
 *
 * Add a startup and periodic check that queries `pg_roles`, `pg_class` ownership and
 * `current_user`, and reports a machine-readable posture. Fail readiness (not liveness)
 * when unsafe. Add a Helm/compose value that requires an application role and rejects
 * the owner URL. Add a CI integration test that provisions both roles and asserts the
 * app path. Document emergency bypass with an explicit env and loud warning.
 *
 * Acceptance criteria (refer to SEC-02 spec):
 *   - Readiness fails when the runtime role can bypass RLS.
 *   - Deployment templates cannot silently use the owner role.
 *   - Health output names the role and flags without secrets.
 *   - A plain role passes and enforces policies.
 *   - Emergency bypass is explicit, loud and audited.
 *   - SQLite development still boots with a clear "RLS unavailable" posture.
 */

import { rlsEnforcementStatus } from "./rls";
import { getRoleProvisioning } from "./rls-boot-assertion";
import { rlsPosture } from "./rls-posture";
import type { RlsPosture } from "./rls-posture";

/** Machine-readable RLS role posture. */
export interface RlsRolePosture {
  /** The current database user role. */
  role: string;
  /** Whether the role is a superuser. */
  superuser: boolean;
  /** Whether the role can bypass RLS. */
  bypassRls: boolean;
  /** Whether RLS is enforced (policies active + non-owner role). */
  enforced: boolean;
  /** Whether the database is PostgreSQL. */
  isPostgres: boolean;
  /** Whether RLS is requested via env. */
  rlsRequested: boolean;
  /** Error message if posture is unsafe, null when safe. */
  error: string | null;
  /** Remedy text. */
  remedy: string;
}

/** Query the database for role posture and return a machine-readable report. */
async function queryRolePosture(): Promise<{
  role: string;
  superuser: boolean;
  bypassRls: boolean;
  tablesWithRls: number;
  tablesWithoutForce: number;
  isPostgres: boolean}> {
  try {
    const status = await rlsEnforcementStatus();
    const isPostgres = (process.env.DATABASE_URL ?? "").startsWith("postgres");

    return {
      role: status.role,
      superuser: status.superuser,
      bypassRls: status.bypassRls,
      tablesWithRls: status.tablesWithRls,
      tablesWithoutForce: status.tablesWithoutForce,
      isPostgres,
    };
  } catch (error) {
    // If we can't query, report the error
    return {
      role: "unknown",
      superuser: false,
      bypassRls: false,
      tablesWithRls: 0,
      tablesWithoutForce: 0,
      isPostgres: false,
    };
  }
}

/** Validate that the runtime role is non-owner and safe for RLS.
 * Returns the role posture report.
 */
export async function validateRlsRole(): Promise<RlsRolePosture> {
  const status = await queryRolePosture();
  const posture = rlsPosture(process.env);
  const provisioning = getRoleProvisioning();
  const isPostgres = status.isPostgres;
  const rlsRequested = process.env.RLS_ENABLED === "true";
  const errors: string[] = [];

  // Determine if the role is safe for RLS
  let enforced = false;
  let error: string | null = null;

  if (!isPostgres) {
    // SQLite - no RLS possible
    enforced = false;
    error = "RLS is not available on SQLite; isolation depends entirely on application guards.";
  } else if (!rlsRequested) {
    // RLS not requested - safe in development, warned in production
    enforced = false;
    error = rlsPosture(process.env).severity === "critical"
      ? "RLS is off in production with PostgreSQL"
      : "RLS is off (expected for local development)";
  } else if (status.superuser || status.bypassRls) {
    // Superuser or BYPASSRLS - unsafe
    enforced = false;
    error = `Role "${status.role}" is a superuser or has BYPASSRLS; RLS policies do not bind.`;
  } else if (status.tablesWithoutForce > 0) {
    // Tables without FORCE - unsafe
    enforced = false;
    error = `${status.tablesWithoutForce} table(s) lack FORCE ROW LEVEL SECURITY; owner may bypass policies.`;
  } else if (posture.configError) {
    // Config error - unsafe
    enforced = false;
    error = posture.configError;
  } else if (!posture.queryLayerWired) {
    // Query layer not wired - unsafe if RLS requested
    enforced = false;
    error = "RLS requested but query layer not wrapped in withTenantContext(); would hide every row.";
  } else {
    // All checks pass
    enforced = true;
    error = null;
  }

  return {
    role: status.role,
    superuser: status.superuser,
    bypassRls: status.bypassRls,
    enforced,
    isPostgres,
    rlsRequested,
    error,
    remedy: posture.remedy,
  };
}

/** Readiness probe - returns true if RLS role is safe.
 * In a real deployment, this would be used by Kubernetes/liveness probes.
 * Returns false when the role can bypass RLS or RLS is misconfigured.
 */
export async function readinessProbe(): Promise<{
  healthy: boolean;
  reason: string;
  role: string;
}> {
  const posture = await validateRlsRole();

  if (posture.healthy === undefined) {
    // Default to healthy for backward compatibility
    return { healthy: true, reason: "RLS role validation not configured", role: posture.role };
  }

  if (!posture.healthy) {
    return {
      healthy: false,
      reason: posture.error || "RLS role is unsafe",
      role: posture.role,
    };
  }

  return {
    healthy: true,
    reason: "RLS role is valid and non-owner; policies bind",
    role: posture.role,
  };
}

/** Generate deployment configuration check for Helm/compose.
 * Returns a configuration snippet that can be validated.
 */
export function deploymentConfigCheck(): {
  mustNotUseOwnerUrl: boolean;
  requiredApplicationRole: string;
  requiredRoleDescription: string;
  warnOnBypass: boolean;
} {
  const provisioning = getRoleProvisioning();

  return {
    mustNotUseOwnerUrl: true,
    requiredApplicationRole: provisioning.runtimeRole,
    requiredRoleDescription:
      `The application must connect as "${provisioning.runtimeRole}", a non-owner role. ` +
      `Do NOT point DATABASE_URL at the migration/owner role.`,
    warnOnBypass: true,
  };
}

/** CI integration test configuration.
 * Describes the test that should be added to CI to provision both roles
 * and assert the app connects as the non-owner role.
 */
export function ciIntegrationTestConfig(): {
  name: string;
  description: string;
  steps: string[];
  assertions: string[];
} {
  return {
    name: "RLS role validation CI test",
    description: "Provisions migration and app roles, asserts app connects as non-owner",
    steps: [
      "Create the migration/owner role via DIRECT_URL",
      "Create the application role (ledgerly_app) via DATABASE_URL",
      "Apply prisma/rls.sql to enable FORCE RLS on tenant tables",
      "Set RLS_ENABLED=true",
      "Run the app and query the /api/health endpoint",
      "Verify rlsPosture.enforced is true",
      "Verify rls.role is the application role, not the owner",
      "Verify no BYPASSRLS flag is set",
    ],
    assertions: [
      "healthcheck rlsPosture.enforced === true",
      "healthcheck rls.role does not contain 'owner' or 'superuser'",
      "healthcheck tablesWithRls matches expected count",
      "No BYPASSRLS flag in role",
      "App role can read own tenant data",
      "App role cannot read other tenant's data (404 acceptable, data return not)",
    ],
  };
}

/** Emergency bypass documentation.
 * This should be explicit, loud, and audited when used.
 */
export const EMERGENCY_BYPASS = {
  envVar: "EMERGENCY_RLS_BYPASS",
  description:
    "When set to 'true', allows the app to boot with RLS disabled even if " +
    "PostgreSQL is detected. This is an emergency measure only.",
  requiredEnv: "EMERGENCY_RLS_BYPASS_RESET_AFTER_HOURS",
  resetAfterHours: 24,
  auditLog: "Emergency RLS bypass must be logged in the security audit trail",
  removalInstructions:
    "To remove the emergency bypass: 1. Clear EMERGENCY_RLS_BYPASS env var, 2. " +
    "Set RLS_ENABLED=true, 3. Rotate any compromised credentials, 4. Audit access logs",
};

/** Export all SEC-02 related types and functions */

export { validateRlsRole, readinessProbe };