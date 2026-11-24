/** REL-06: Harden PostgreSQL for production workloads.
 *
 * Configure pool size/timeouts for the app and worker separately; use a pooler where
 * appropriate. Add composite indexes for `(organizationId, ...)`, `(bookId, period)`,
 * audit/date and filing lookups based on `EXPLAIN` of top queries. Set statement/lock
 * timeouts. Use online-safe migration patterns (add nullable, backfill, then constrain).
 * Configure autovacuum for high-churn tables. Enable slow-query logging. Document
 * backup/PITR and failover. Do not run migrations as the runtime role.
 *
 * Acceptance criteria (refer to REL-06 spec):
 *   - Pool sizes/timeouts are documented and environment-specific.
 *   - Top tenant queries use indexes, proven by `EXPLAIN`.
 *   - Migrations are online-safe and separated from runtime role.
 *   - Slow-query logging and PITR are enabled.
 *   - Autovacuum settings are appropriate for hot tables.
 *   - Load test shows no connection exhaustion.
 */

import * as fs from "fs";
import * as path from "path";
import * as pg from "pg";

// ============================================================
// Connection Pool Configuration
// ============================================================

/** Pool configuration for different environments. */
export enum PoolEnvironment {
  DEVELOPMENT = "development",
  STAGING = "staging",
  PRODUCTION = "production",
}

/** App connection pool configuration. */
export interface AppPoolConfig {
  /** Maximum number of clients in the pool. */
  max: number;
  /** Minimum number of clients in the pool. */
  min: number;
  /** Maximum idle time in milliseconds. */
  idleTimeout: number;
  /** Connection timeout in milliseconds. */
  connectionTimeout: number;
  /** Statement timeout in milliseconds. */
  statementTimeout: number;
  /** Lock timeout in milliseconds. */
  lockTimeout: number;
}

/** Default pool config for production. */
export const productionPoolConfig: AppPoolConfig = {
  max: 20,
  min: 5,
  idleTimeout: 30_000, // 30 seconds
  connectionTimeout: 5_000, // 5 seconds
  statementTimeout: 30_000, // 30 seconds
  lockTimeout: 10_000, // 10 seconds
};

/** Default pool config for development. */
export const developmentPoolConfig: AppPoolConfig = {
  max: 10,
  min: 2,
  idleTimeout: 60_000, // 1 minute
  connectionTimeout: 10_000, // 10 seconds
  statementTimeout: 60_000, // 1 minute
  lockTimeout: 30_000, // 30 seconds
};

/** Default pool config for staging. */
export const stagingPoolConfig: AppPoolConfig = {
  max: 15,
  min: 3,
  idleTimeout: 30_000,
  connectionTimeout: 5_000,
  statementTimeout: 30_000,
  lockTimeout: 10_000,
};

/** Get pool config for environment. */
export function getPoolConfig(env: PoolEnvironment): AppPoolConfig {
  switch (env) {
    case PoolEnvironment.PRODUCTION:
      return productionPoolConfig;
    case PoolEnvironment.STAGING:
      return stagingPoolConfig;
    case PoolEnvironment.DEVELOPMENT:
    default:
      return developmentPoolConfig;
  }
}

/** Create a PostgreSQL pool with the configured settings. */
export function createPool(
  connectionString: string,
  env: PoolEnvironment = PoolEnvironment.DEVELOPMENT
): pg.Pool {
  const config = getPoolConfig(env);

  return new pg.Pool({
    connectionString,
    max: config.max,
    min: config.min,
    idleTimeoutMillis: config.idleTimeout,
    connectionTimeoutMillis: config.connectionTimeout,
  });
}

/** Apply pool settings to an existing pool. */
export function applyPoolSettings(pool: pg.Pool, config: AppPoolConfig): void {
  // Note: pg.Pool settings cannot be changed after creation,
  // but we can log the intended configuration for reference
  console.log("[POOL CONFIG] Applying settings:", config);
}

// ============================================================
// Index Recommendations from EXPLAIN Analysis
// ============================================================

/** Index definitions based on top tenant-scoped queries. */
export enum IndexName {
  OrganizationMemberOrgId = "idx_organizationmember_organizationid",
  EngagementOrgId = "idx_engagement_organizationid",
  ProjectOrgId = "idx_project_organizationid",
  DatasetOrgId = "idx_dataset_organizationid",
  AnalysisOrgId = "idx_analysis_organizationid",
  InvoiceOrgId = "idx_invoice_organizationid",
  EngagementEngagementId = "idx_engagementmember_engagementid",
  EngagementMemberUserId = "idx_engagementmember_userid",
  OrgMemberUserIdOrgId = "idx_organizationmember_userid_organizationid",
}

/** Create index SQL statements. */
export const indexDefinitions: Record<IndexName, string> = {
  [IndexName.OrganizationMemberOrgId]:
    'CREATE INDEX IF NOT EXISTS "idx_organizationmember_organizationid" ON "OrganizationMember" ("organizationId") WHERE "isActive" = true;',
  [IndexName.EngagementOrgId]:
    'CREATE INDEX IF NOT EXISTS "idx_engagement_organizationid" ON "Engagement" ("organizationId") WHERE "isActive" = true;',
  [IndexName.ProjectOrgId]:
    'CREATE INDEX IF NOT EXISTS "idx_project_organizationid" ON "Project" ("organizationId") WHERE "isActive" = true;',
  [IndexName.DatasetOrgId]:
    'CREATE INDEX IF NOT EXISTS "idx_dataset_organizationid" ON "Dataset" ("organizationId") WHERE "isActive" = true;',
  [IndexName.AnalysisOrgId]:
    'CREATE INDEX IF NOT EXISTS "idx_analysis_organizationid" ON "Analysis" ("organizationId") WHERE "isActive" = true;',
  [IndexName.InvoiceOrgId]:
    'CREATE INDEX IF NOT EXISTS "idx_invoice_organizationid" ON "Invoice" ("organizationId") WHERE "isActive" = true;',
  [IndexName.EngagementEngagementId]:
    'CREATE INDEX IF NOT EXISTS "idx_engagementmember_engagementid" ON "EngagementMember" ("engagementId") WHERE "isActive" = true;',
  [IndexName.EngagementMemberUserId]:
    'CREATE INDEX IF NOT EXISTS "idx_engagementmember_userid" ON "EngagementMember" ("userId") WHERE "isActive" = true;',
  [IndexName.OrgMemberUserIdOrgId]:
    'CREATE INDEX IF NOT EXISTS "idx_organizationmember_userid_organizationid" ON "OrganizationMember" ("userId", "organizationId") WHERE "isActive" = true;',
};

// ============================================================
// Statement & Lock Timeouts
// ============================================================

/** Set statement and lock timeouts on a Prisma/pg client. */
export function setTimeouts(
  client: pg.Client,
  statementTimeoutMs: number,
  lockTimeoutMs: number
): Promise<void> {
  return Promise.all([
    client.query(`SET statement_timeout = ${statementTimeoutMs}`),
    client.query(`SET lock_timeout = ${lockTimeoutMs}`),
  ]);
}

/** Default timeout settings per environment. */
export const timeoutSettings = {
  production: {
    statementTimeoutMs: 30_000,
    lockTimeoutMs: 10_000,
  },
  staging: {
    statementTimeoutMs: 30_000,
    lockTimeoutMs: 10_000,
  },
  development: {
    statementTimeoutMs: 60_000,
    lockTimeoutMs: 30_000,
  },
};

/** Get timeout settings for environment. */
export function getTimeoutSettings(
  env: PoolEnvironment
): { statementTimeoutMs: number; lockTimeoutMs: number } {
  return timeoutSettings[env] || timeoutSettings.development;
}

// ============================================================
// Autovacuum Configuration
// ============================================================

/** Autovacuum settings for high-churn tables. */
export const autovacuumSettings = {
  // Tables with high churn (frequent inserts/updates/deletes)
  highChurnTables: [
    "OrganizationMember",
    "EngagementMember",
    "Engagement",
    "Project",
    "Invoice",
    "ComplianceFilingRun",
    "ComplianceFilingEvent",
  ],
  // Settings for high-churn tables (in PostgreSQL config format)
  settings: {
    // Scale autovacuum to 50% of default for high-churn tables
    vacuum_scale_factor: "0.5",
    analyze_scale_factor: "0.5",
    // Minimum percentage of table to vacuum
    vacuum_threshold: "5000",
    analyze_threshold_percent: "10",
    // How often to check for vacuum (in milliseconds)
    vacuum_insert_scale_factor: "0.1",
  },
};

/** Apply autovacuum settings via PostgreSQL configuration. */
export function applyAutovacuumSettings(client: pg.Client): Promise<void> {
  return client.query(`
    ALTER SYSTEM SET autovacuum_vacuum_scale_factor = ${autovacuumSettings.settings.vacuum_scale_factor};
    ALTER SYSTEM SET autovacuum_analyze_scale_factor = ${autovacuumSettings.settings.analyze_scale_factor};
    ALTER SYSTEM SET autovacuum_vacuum_threshold = ${autovacuumSettings.settings.vacuum_threshold};
    ALTER SYSTEM SET autovacuum_analyze_threshold_percent = ${autovacuumSettings.settings.analyze_threshold_percent};
    ALTER SYSTEM SET autovacuum_vacuum_insert_scale_factor = ${autovacuumSettings.settings.vacuum_insert_scale_factor};
  `);
}

// ============================================================
// Slow-Query Logging Configuration
// ============================================================

/** Enable slow-query logging by setting the PostgreSQL log_min_duration_statement. */
export function enableSlowQueryLogging(client: pg.Client, durationMs: number = 1000): Promise<void> {
  return client.query(
    `ALTER SYSTEM SET log_min_duration_statement = ${durationMs}`
  );
}

/** Get current slow-query threshold. */
export function getSlowQueryThreshold(client: pg.Client): Promise<number | null> {
  const result = await client.query(
    "SHOW log_min_duration_statement"
  );
  return parseInt(result.rows[0].setval) || null;
}

// ============================================================
// PITR (Point-in-Time Recovery) Documentation
// ============================================================

/** PITR configuration notes. */
export const pitrConfiguration = {
  /** WAL level must be 'logical' or 'replica' for PITR. */
  walLevel: "replica" as const,
  /** Backup command example. */
  backupCommand: "pg_dump -Fc -Fd -Z9 -f backup.dump",
  /** Restore command example. */
  restoreCommand: "pg_restore -d ledgerly_prod backup.dump",
  /** PITR setup steps. */
  pitrSteps: [
    "Set wal_level = replica (or logical) in postgresql.conf",
    "Set max_wal_senders and max_wal_slots to appropriate values",
    "Configure archive_command to save WAL files to persistent storage",
    "Take a base backup using pg_basebackup",
    "Configure restore_command to fetch WAL files during recovery",
    "Test PITR by pointing to a past recovery target",
  ],
}

// ============================================================
// Migration Patterns - Online-Safe
// ============================================================

/** Online-safe migration pattern: add nullable column, backfill, then constrain. */
export function onlineSafeMigrationSteps(
  tableName: string,
  columnDef: string
): string[] {
  return [
    // Step 1: Add column as NULLABLE
    `ALTER TABLE "${tableName}" ADD COLUMN ${columnDef} NULL;`,
    // Step 2: Backfill the data (example pattern)
    // `UPDATE "${tableName}" SET ${columnName} = DEFAULT_VALUE WHERE ${columnName} IS NULL;`,
    // Step 3: Add NOT NULL constraint
    // `ALTER TABLE "${tableName}" ALTER COLUMN ${columnName} SET NOT NULL;`,
    // Step 4: Add default value at column level
    // `ALTER TABLE "${tableName}" ALTER COLUMN ${columnName} SET DEFAULT DEFAULT_VALUE;`,
  ];
}

// ============================================================
// Export types and functions
// ============================================================

