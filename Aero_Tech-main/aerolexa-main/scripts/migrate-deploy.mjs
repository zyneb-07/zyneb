#!/usr/bin/env node
/**
 * Locked, backed-up production migration runner (OPS-06).
 *
 *   npm run db:migrate:locked
 *   npm run db:migrate:locked -- --dry-run
 *
 * Contract:
 *   1. ONLY ONE runner may migrate at a time — a PostgreSQL advisory lock is
 *      acquired before anything else, so N replicas / N Helm hooks cannot race.
 *   2. A pre-migration backup (pg_dump, custom format) is taken when
 *      PRE_MIGRATION_BACKUP_DIR is set; a failed backup aborts the deploy.
 *   3. Destructive SQL (DROP/TRUNCATE/RENAME/ALTER TYPE/DELETE FROM) is blocked
 *      unless MIGRATION_APPROVED=true. Destructive changes must follow
 *      expand/contract: add nullable → backfill → deploy code → contract later.
 *   4. Migration version + SHA-256 checksums are recorded in
 *      data/migrations/last-migration.json for the release evidence bundle.
 *   5. The lock is always released, including on failure.
 *
 * `--dry-run` prints the pending plan (and checksums) without locking or
 * applying anything.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = path.join(root, "prisma", "migrations");
const receiptDir = path.join(root, "data", "migrations");
const receiptPath = path.join(receiptDir, "last-migration.json");

const LOCK_KEY = 904137001;
const LOCK_TIMEOUT_MS = 120_000;

const DESTRUCTIVE = [
  { pattern: /\bDROP\s+(TABLE|COLUMN)\b/i, label: "DROP TABLE/COLUMN" },
  { pattern: /\bTRUNCATE\b/i, label: "TRUNCATE" },
  { pattern: /\bRENAME\s+(COLUMN|TO)\b/i, label: "RENAME COLUMN/TABLE" },
  { pattern: /\bALTER\s+COLUMN\b[\s\S]{0,80}\bTYPE\b/i, label: "ALTER COLUMN TYPE" },
  { pattern: /\bDELETE\s+FROM\b/i, label: "DELETE FROM" },
];

function fail(message) {
  process.stderr.write(`[migrate] ${message}\n`);
  process.exit(1);
}

function databaseHost(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}:${parsed.port || "5432"}${parsed.pathname}`;
  } catch {
    return "unparseable DATABASE_URL";
  }
}

function localMigrations() {
  if (!existsSync(migrationsDir)) return [];
  return readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function readChecksums(names) {
  const checksums = {};
  for (const name of names) {
    const file = path.join(migrationsDir, name, "migration.sql");
    if (!existsSync(file)) continue;
    checksums[name] = createHash("sha256").update(readFileSync(file)).digest("hex");
  }
  return checksums;
}

function destructiveFindings(names) {
  const findings = [];
  for (const name of names) {
    const file = path.join(migrationsDir, name, "migration.sql");
    if (!existsSync(file)) continue;
    const sql = readFileSync(file, "utf8");
    for (const rule of DESTRUCTIVE) {
      if (rule.pattern.test(sql)) findings.push({ migration: name, change: rule.label });
    }
  }
  return findings;
}

function backup(databaseUrl) {
  const dir = process.env.PRE_MIGRATION_BACKUP_DIR;
  if (!dir) {
    process.stdout.write("[migrate] PRE_MIGRATION_BACKUP_DIR is unset — skipping the pre-migration dump.\n");
    return null;
  }
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = path.join(dir, `pre-migrate-${stamp}.dump`);
  process.stdout.write(`[migrate] taking pre-migration backup → ${file}\n`);
  const result = spawnSync("pg_dump", ["--format=custom", "--no-owner", "--file", file, databaseUrl], {
    stdio: "inherit",
  });
  if (result.error) fail(`pg_dump could not start (${result.error.message}); refusing to migrate without a backup.`);
  if (result.status !== 0) fail(`pg_dump exited ${result.status}; refusing to migrate without a backup.`);
  return file;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const databaseUrl = process.env.DATABASE_URL ?? "";
  if (!databaseUrl) fail("DATABASE_URL is required.");

  const names = localMigrations();
  if (names.length === 0) fail("No migrations found under prisma/migrations — run `npm run switch:postgres` first.");

  const isPostgres = /^postgres(ql)?:\/\//.test(databaseUrl);
  if (!isPostgres) {
    process.stdout.write(
      "[migrate] DATABASE_URL is not PostgreSQL; the advisory lock and pg_dump backup do not apply. Delegating to `prisma migrate deploy` (development profile).\n",
    );
    if (dryRun) {
      process.stdout.write(`[migrate] ${names.length} local migrations would be applied.\n`);
      return;
    }
    const result = spawnSync("npx", ["prisma", "migrate", "deploy"], { cwd: root, stdio: "inherit" });
    process.exitCode = result.status ?? 1;
    return;
  }

  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  let locked = false;

  try {
    if (dryRun) {
      const applied = await appliedMigrations(client);
      const pending = names.filter((name) => !applied.has(name));
      const checksums = readChecksums(pending);
      const destructive = destructiveFindings(pending);
      process.stdout.write(
        `[migrate] dry run: ${pending.length} pending, ${applied.size} already applied, ${names.length} local.\n`,
      );
      for (const name of pending) process.stdout.write(`  pending ${name} sha256=${checksums[name] ?? "no-sql"}\n`);
      for (const finding of destructive)
        process.stdout.write(`  DESTRUCTIVE ${finding.migration}: ${finding.change}\n`);
      if (destructive.length > 0 && process.env.MIGRATION_APPROVED !== "true") {
        process.stdout.write("[migrate] dry run would be BLOCKED: set MIGRATION_APPROVED=true after review.\n");
        process.exitCode = 1;
      }
      return;
    }

    const deadline = Date.now() + LOCK_TIMEOUT_MS;
    while (!locked && Date.now() < deadline) {
      const result = await client.query("SELECT pg_try_advisory_lock($1) AS ok", [LOCK_KEY]);
      locked = Boolean(result.rows[0]?.ok);
      if (!locked) await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
    if (!locked) fail(`could not acquire the migration advisory lock within ${LOCK_TIMEOUT_MS / 1000}s.`);
    process.stdout.write("[migrate] advisory lock acquired.\n");

    const applied = await appliedMigrations(client);
    const pending = names.filter((name) => !applied.has(name));
    const checksums = readChecksums(pending);

    if (pending.length === 0) {
      process.stdout.write("[migrate] schema is already at the shipped migration count.\n");
    } else {
      const destructive = destructiveFindings(pending);
      if (destructive.length > 0 && process.env.MIGRATION_APPROVED !== "true") {
        for (const finding of destructive) {
          process.stderr.write(`[migrate] BLOCKED ${finding.migration}: ${finding.change}\n`);
        }
        fail("destructive migration requires expand/contract or an explicit MIGRATION_APPROVED=true.");
      }

      const backupFile = backup(databaseUrl);
      const result = spawnSync("npx", ["prisma", "migrate", "deploy"], { cwd: root, stdio: "inherit" });
      if (result.status !== 0) fail(`prisma migrate deploy exited ${result.status ?? "unknown"}.`);

      const receipt = {
        appliedAt: new Date().toISOString(),
        appliedBy: process.env.DEPLOY_ACTOR ?? "unknown",
        database: databaseHost(databaseUrl),
        backupFile,
        version: names[names.length - 1],
        pending,
        checksums,
        destructiveReviewed: destructive.length > 0,
      };
      mkdirSync(receiptDir, { recursive: true });
      writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);
      process.stdout.write(`[migrate] applied ${pending.length} migration(s); receipt → ${receiptPath}\n`);
    }
  } finally {
    if (locked) {
      await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => undefined);
    }
    await client.end().catch(() => undefined);
  }
}

async function appliedMigrations(client) {
  try {
    const result = await client.query(
      `SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`,
    );
    return new Set(result.rows.map((row) => row.migration_name));
  } catch {
    // Fresh database: the ledger does not exist yet.
    return new Set();
  }
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
