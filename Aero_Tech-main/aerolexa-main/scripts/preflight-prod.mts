/**
 * Go-live preflight (OPS-10).
 *
 *   npm run preflight:prod
 *   npm run preflight:prod -- --json
 *   npm run preflight:prod -- --out qa-report/preflight.json
 *
 * One command that verifies every go-live prerequisite: environment profile,
 * secrets (names/formats only), database connectivity and role posture,
 * migrations, RLS, object-storage write/read/delete, queue depth, standalone
 * worker heartbeat, mail transport + outbox, backup freshness, DSC provider,
 * filing mode and feature flags.
 *
 * Exit 0 = no blocking finding. Exit 1 = at least one `error`.
 * The report never contains a secret VALUE; only variable names, counts,
 * booleans, versions and timings.
 */

import "dotenv/config";

import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { filingGatewayHealth } from "../lib/engine/filing/gateway";
import { envReadiness, formatReadinessReport } from "../lib/env-readiness";
import { backupPosture, readBackupReceipt } from "../lib/server/backup-evidence";
import { dscConfigFromEnv, buildDscStatus } from "../lib/server/dsc-status";
import { outboxPosture } from "../lib/server/mail-outbox";
import { queueHealth } from "../lib/server/queue-health";
import { rlsPosture } from "../lib/server/rls-posture";
import { validateSecrets } from "../lib/server/secret-preflight";
import { deleteFile, readTextFile, saveFile, storageKind } from "../lib/server/storage";
import { readWorkerHeartbeat } from "../lib/server/worker-heartbeat";

type Level = "ok" | "warn" | "error";

interface Check {
  id: string;
  level: Level;
  summary: string;
  remedy?: string;
  variables?: string[];
}

function push(checks: Check[], check: Check): void {
  checks.push(check);
}

function redactDatabaseUrl(url: string): string {
  return url.replace(/:\/\/[^@]+@/, "://***@");
}

async function main(): Promise<number> {
  const checks: Check[] = [];
  const production = process.env.DEPLOYMENT_PROFILE === "production";
  const rls = rlsPosture(process.env);

  // 0) Environment profile + cross-field readiness (OPS-05).
  const readiness = envReadiness(process.env);
  for (const item of readiness.checks) {
    push(checks, {
      id: `env:${item.id}`,
      level: item.level,
      summary: item.summary,
      remedy: item.remedy,
      variables: item.variables,
    });
  }

  // 0b) Secret presence/format/permissions — names only (OPS-08).
  const secrets = validateSecrets(process.env);
  for (const finding of secrets.findings) {
    if (finding.level === "ok") continue;
    push(checks, {
      id: `secret:${finding.name}`,
      level: finding.level,
      summary: `${finding.name} ${finding.message}.`,
      remedy: finding.remedy,
      variables: [finding.name],
    });
  }

  // 1) Database connectivity, provider and runtime-role posture.
  let dbOk = false;
  let dbDetail = "not checked";
  if (process.env.DATABASE_URL) {
    try {
      const { prisma } = await import("../lib/db");
      const started = Date.now();
      await prisma.$queryRaw`SELECT 1`;
      dbOk = true;
      dbDetail = `round-trip ${Date.now() - started}ms`;
    } catch (err) {
      dbDetail = err instanceof Error ? err.message : String(err);
    }
  } else {
    dbDetail = "DATABASE_URL is unset";
  }
  push(checks, {
    id: "database-connectivity",
    level: dbOk ? "ok" : "error",
    summary: dbOk ? `Database answers a real query (${dbDetail}).` : `Database round-trip failed: ${dbDetail}`,
    remedy: dbOk ? undefined : "Check DATABASE_URL, network policy and the PostgreSQL service before routing traffic.",
    variables: ["DATABASE_URL"],
  });

  if (dbOk && rls.database === "postgres") {
    try {
      const { prisma } = await import("../lib/db");
      const rows = (await prisma.$queryRaw`
        SELECT current_user AS role, r.rolsuper AS superuser, r.rolbypassrls AS bypassrls
        FROM pg_roles r WHERE r.rolname = current_user`) as { role: string; superuser: boolean; bypassrls: boolean }[];
      const role = rows[0];
      const risky = Boolean(role?.superuser || role?.bypassrls);
      push(checks, {
        id: "database-role",
        level: risky ? (production ? "error" : "warn") : "ok",
        summary: risky
          ? `Runtime role "${role?.role}" is a superuser or bypasses RLS; row-level security cannot protect tenants.`
          : `Runtime role "${role?.role}" is not a superuser and does not bypass RLS.`,
        remedy: risky
          ? "Create a dedicated non-owner, non-superuser runtime role; keep the owner/migration role for the migration job only."
          : undefined,
        variables: ["DATABASE_URL"],
      });
    } catch (err) {
      push(checks, {
        id: "database-role",
        level: "warn",
        summary: `Could not read the runtime role posture (${err instanceof Error ? err.message : String(err)}).`,
        remedy: "Grant the runtime role permission to read pg_roles, or verify the role manually.",
      });
    }
  }

  // 2) RLS consistency.
  if (rls.configError) {
    push(checks, {
      id: "rls",
      level: "error",
      summary: rls.configError,
      remedy: "Unset RLS_ENABLED on SQLite, or move DATABASE_URL to PostgreSQL and apply prisma/rls.sql.",
      variables: ["RLS_ENABLED", "DATABASE_URL"],
    });
  } else if (rls.database === "postgres" && !rls.requested) {
    push(checks, {
      id: "rls",
      level: production ? "error" : "warn",
      summary: "RLS_ENABLED is off; tenant isolation relies on the application guard alone.",
      remedy:
        "Apply prisma/rls.sql, connect as a non-owner role, then set RLS_ENABLED=true and confirm /api/health reports enforcement.",
      variables: ["RLS_ENABLED"],
    });
  } else if (rls.database === "postgres" && rls.requested && !rls.enforced) {
    push(checks, {
      id: "rls",
      level: production ? "error" : "warn",
      summary: "RLS_ENABLED=true but runtime role does not enforce RLS. Check that the connection role has FORCE ROW LEVEL SECURITY and the query layer is wrapping tenant context.",
      remedy: production
        ? "Promote the runtime role to have FORCE ROW LEVEL SECURITY; verify prisma/rls.sql is applied with a non-owner role."
        : "Run the tenancy audit to verify wrap status, then confirm the runtime role posture.",
      variables: ["DATABASE_URL", "RLS_ENABLED", "role_name"],
    });
  } else {
    push(checks, { id: "rls", level: "ok", summary: rls.summary });
  }

  // 3) Migrations at the shipped count.
  let migrationsOk: boolean | null = null;
  if (dbOk && rls.database === "postgres") {
    try {
      const { prisma } = await import("../lib/db");
      const { expectedMigrations } = await import("../lib/server/migration-contract");
      const rows = (await prisma.$queryRaw`SELECT COUNT(*)::int AS applied
        FROM "_prisma_migrations"
        WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`) as { applied: number }[];
      const applied = rows[0]?.applied ?? 0;
      const expected = expectedMigrations();
      migrationsOk = applied >= expected;
      push(checks, {
        id: "migrations",
        level: migrationsOk ? "ok" : "error",
        summary: `${applied} of ${expected} migrations applied.`,
        remedy: migrationsOk
          ? undefined
          : "Run the locked migration job (`npm run db:migrate:locked`) before routing traffic.",
      });
    } catch (err) {
      push(checks, {
        id: "migrations",
        level: "warn",
        summary: `Could not read the migration ledger (${err instanceof Error ? err.message : String(err)}).`,
        remedy: "Check DATABASE_URL connectivity and re-run the preflight.",
      });
    }
  }

  // 4) Object storage write → read → delete (OPS-01/OPS-10).
  const key = `_preflight/${randomUUID()}.txt`;
  const payload = `preflight ${new Date().toISOString()}`;
  try {
    await saveFile(key, payload);
    const readBack = await readTextFile(key);
    await deleteFile(key);
    push(checks, {
      id: "storage-roundtrip",
      level: readBack === payload ? "ok" : "error",
      summary:
        readBack === payload
          ? `Object storage (${safeStorage()}) completed write/read/delete.`
          : "Object storage read back different content than was written.",
      remedy: readBack === payload ? undefined : "Check S3 endpoint/credentials and bucket permissions.",
    });
  } catch (err) {
    push(checks, {
      id: "storage-roundtrip",
      level: "error",
      summary: `Object storage round-trip failed (${err instanceof Error ? err.message : String(err)}).`,
      remedy: "Verify LEDGERLY_STORAGE=s3, S3_BUCKET, S3_ENDPOINT and credentials from the secret manager.",
    });
  }

  // 5) Durable queue + standalone worker heartbeat (OPS-07).
  const queue = await queueHealth();
  push(checks, {
    id: "queue",
    level: queue.severity === "critical" ? "error" : queue.severity === "warn" ? "warn" : "ok",
    summary: queue.summary,
    remedy:
      queue.severity === "ok"
        ? undefined
        : `${queue.remedy} JOB_WORKER_ENABLED is ${process.env.JOB_WORKER_ENABLED === "true" ? "on" : "OFF"}.`,
  });

  const worker = await readWorkerHeartbeat("job-worker");
  const inProcessWorker = process.env.JOB_WORKER_ENABLED === "true";
  push(checks, {
    id: "worker-heartbeat",
    level: worker && !worker.stale ? "ok" : inProcessWorker ? "ok" : production ? "error" : "warn",
    summary:
      worker && !worker.stale
        ? worker.summary
        : inProcessWorker
          ? "This process runs the worker in-process (no standalone heartbeat required)."
          : "No fresh standalone worker heartbeat exists.",
    remedy:
      worker && !worker.stale
        ? undefined
        : inProcessWorker
          ? undefined
          : "Deploy the worker workload with WORKER_ID set and keep JOB_WORKER_ENABLED=false on web replicas.",
  });

  // 6) Backup evidence.
  const backup = backupPosture(await readBackupReceipt(), new Date());
  push(checks, {
    id: "backup",
    level: backup.severity === "critical" ? "error" : backup.severity === "warn" ? "warn" : "ok",
    summary: backup.summary,
    remedy: backup.severity === "ok" ? undefined : backup.remedy,
  });

  // 7) Mail delivery + outbox.
  const mailTransport = (process.env.MAIL_TRANSPORT ?? "console").trim();
  const smtpHost = (process.env.SMTP_HOST ?? "").trim();
  const mailOk = mailTransport === "smtp" && smtpHost !== "";
  push(checks, {
    id: "mail",
    level: mailOk ? "ok" : production ? "error" : "warn",
    summary: mailOk
      ? `SMTP mail is configured (${smtpHost}).`
      : `MAIL_TRANSPORT is "${mailTransport}"; client portal invitations print to the server log.`,
    remedy: mailOk
      ? undefined
      : "Set MAIL_TRANSPORT=smtp with SMTP_HOST (and SMTP_USER/SMTP_PASS), then re-send pending invitations.",
  });

  try {
    const outbox = await outboxPosture();
    push(checks, {
      id: "mail-outbox",
      level: outbox.counts.failed > 0 ? (production ? "error" : "warn") : "ok",
      summary:
        outbox.counts.failed > 0
          ? `${outbox.counts.failed} queued message(s) exhausted retries and were not delivered.`
          : `${outbox.counts.pending} queued message(s) pending, ${outbox.counts.sent} delivered.`,
      remedy:
        outbox.counts.failed > 0
          ? "Inspect MailOutbox.lastError, fix the SMTP cause, reset status to pending (attempts 0), and let the worker retry."
          : undefined,
    });
  } catch (err) {
    push(checks, {
      id: "mail-outbox",
      level: "warn",
      summary: `Could not read the mail outbox (${err instanceof Error ? err.message : String(err)}).`,
      remedy: "Check database connectivity; delivery state is unknown until the query succeeds.",
    });
  }

  // 8) DSC provider (OPS-02/OPS-05): production + live filing forbids mock.
  const dsc = buildDscStatus(dscConfigFromEnv());
  const mockBlocked = production && process.env.FILING_GATEWAY === "live" && dsc.provider === "mock";
  push(checks, {
    id: "dsc",
    level: mockBlocked
      ? "error"
      : dsc.provider === "mock"
        ? "warn"
        : dsc.isValid
          ? "ok"
          : production
            ? "error"
            : "warn",
    summary:
      dsc.provider === "mock"
        ? "DSC signing uses the mock provider; signatures are not statutory."
        : `${dsc.vendor}: ${dsc.isValid ? "certificate valid" : "certificate invalid"}${dsc.certExpiry ? `, expires ${dsc.certExpiry}` : ""}.`,
    remedy:
      dsc.provider === "mock"
        ? "Configure FILING_SIGNING_URL/TOKEN/USER from the DSC provider (docs/filing-go-live-runbook.md)."
        : dsc.isValid
          ? undefined
          : "Replace the DSC certificate/service; an invalid certificate blocks signed filings.",
  });

  // 9) Filing mode + credentials (informational; conformance is separate).
  const filing = filingGatewayHealth();
  push(checks, {
    id: "filing",
    level: filing.provider === "live" ? "ok" : production ? "warn" : "ok",
    summary: `Filing gateway provider is "${filing.provider}"; nothing leaves the building in simulation.`,
    remedy:
      filing.provider === "live"
        ? undefined
        : "Set FILING_GATEWAY=live with credentials, then run `npm run filing:conformance`.",
  });

  // 10) Feature flags (record what this release actually exposes).
  const flags = [
    "SCHEDULER_ENABLED",
    "JOB_WORKER_ENABLED",
    "DIGEST_ENABLED",
    "COLLABORATION_ENABLED",
    "SSO_ENABLED",
    "LLM_ENABLED",
    "RENDERING_ENABLED",
  ].filter((name) => process.env[name] === "true");
  push(checks, {
    id: "feature-flags",
    level: "ok",
    summary:
      flags.length > 0 ? `Enabled flags: ${flags.join(", ")}.` : "All optional feature flags are off (core profile).",
    variables: ["LEDGERLY_PROFILE", "LEDGERLY_ENABLED_MODULES"],
  });

  const order: Record<Level, number> = { error: 0, warn: 1, ok: 2 };
  checks.sort((a, b) => order[a.level] - order[b.level]);

  const errors = checks.filter((check) => check.level === "error").length;
  const warnings = checks.filter((check) => check.level === "warn").length;
  const report = {
    generatedAt: new Date().toISOString(),
    profile: readiness.profile,
    ok: errors === 0,
    database: redactDatabaseUrl(process.env.DATABASE_URL ?? ""),
    errors,
    warnings,
    checks,
  };

  const jsonOnly = process.argv.includes("--json");
  const outIndex = process.argv.indexOf("--out");
  const outPath = outIndex >= 0 ? process.argv[outIndex + 1] : process.env.PREFLIGHT_REPORT_PATH;

  if (outPath) {
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  }

  if (jsonOnly) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    for (const check of checks) {
      const marker = check.level === "error" ? "FAIL" : check.level === "warn" ? "WARN" : "OK  ";
      process.stdout.write(`[${marker}] ${check.id}: ${check.summary}\n`);
      if (check.remedy) process.stdout.write(`       fix: ${check.remedy}\n`);
    }
    process.stdout.write(
      `\n${errors === 0 ? "Preflight passed" : "Preflight BLOCKED"} — ${errors} error(s), ${warnings} warning(s).\n`,
    );
    if (outPath) process.stdout.write(`Report written to ${outPath}\n`);
    // Keep the existing readiness formatter compiled/used so the profile summary
    // stays identical between the CLI and the release artifact.
    process.stdout.write(`\n${formatReadinessReport(readiness)}\n`);
  }

  return errors === 0 ? 0 : 1;
}

function safeStorage(): string {
  try {
    return storageKind();
  } catch {
    return "misconfigured";
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    process.stderr.write(`preflight: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  });
