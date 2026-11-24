/**
 * Machine-readable deployment readiness report (OPS-05).
 *
 * This module is PURE: it reads an env map and returns a report. It never
 * prints or returns secret VALUES — only variable names and pass/fail state, so
 * a report can be stored as a release artifact or shown in a public health
 * page without leaking credentials.
 *
 * `lib/env.ts` refuses to BOOT on hard contradictions. This report is the
 * broader pre-deploy view: staging gaps are warnings, production gaps are
 * errors, and every finding carries the exact remedy.
 */

export type ReadinessLevel = "ok" | "warn" | "error";
export type DeploymentProfile = "development" | "test" | "staging" | "production";

export interface ReadinessCheck {
  id: string;
  level: ReadinessLevel;
  summary: string;
  remedy?: string;
  /** Variable NAMES involved. Never values. */
  variables: string[];
}

export interface EnvReadinessReport {
  profile: DeploymentProfile;
  ok: boolean;
  generatedAt: string;
  checks: ReadinessCheck[];
}

type Env = Record<string, string | undefined>;

/** Explicit profile wins; otherwise derive from NODE_ENV without guessing staging. */
export function resolveDeploymentProfile(env: Env = process.env): DeploymentProfile {
  const explicit = (env.DEPLOYMENT_PROFILE ?? "").trim();
  if (explicit === "production" || explicit === "staging" || explicit === "test" || explicit === "development") {
    return explicit;
  }
  if ((env.NODE_ENV ?? "") === "test") return "test";
  if ((env.NODE_ENV ?? "") === "production") return "production";
  return "development";
}

const PLACEHOLDER = /change[-_ ]?me|example\.com|local-compose|replace[-_]?me|your[-_]?secret|placeholder/i;

function isPlaceholder(value: string | undefined): boolean {
  return PLACEHOLDER.test((value ?? "").trim());
}

function present(env: Env, names: string[]): string[] {
  return names.filter((name) => (env[name] ?? "").trim() === "");
}

function isPostgres(url: string | undefined): boolean {
  return /^postgres(ql)?:\/\//.test((url ?? "").trim());
}

/**
 * Build the readiness report. `production` is the only profile that turns gaps
 * into errors; staging reports them as warnings so an incomplete staging box is
 * still useful, and development stays quiet.
 */
export function envReadiness(env: Env = process.env, now: Date = new Date()): EnvReadinessReport {
  const profile = resolveDeploymentProfile(env);
  const production = profile === "production";
  const staging = profile === "staging";
  const checks: ReadinessCheck[] = [];

  const add = (check: ReadinessCheck) => checks.push(check);
  const gapLevel = (): ReadinessLevel => (production ? "error" : staging ? "warn" : "ok");

  // 1) Profile consistency.
  add({
    id: "profile",
    level: (env.NODE_ENV ?? "") === "production" && !production ? "warn" : "ok",
    summary: `Deployment profile is "${profile}".`,
    remedy:
      (env.NODE_ENV ?? "") === "production" && !production
        ? "NODE_ENV=production without DEPLOYMENT_PROFILE=production only enforces the transport gates; set the profile to enforce the full reference architecture."
        : undefined,
    variables: ["DEPLOYMENT_PROFILE", "NODE_ENV"],
  });

  // 2) Database: PostgreSQL is the blessed path.
  const postgres = isPostgres(env.DATABASE_URL);
  add({
    id: "database",
    level: postgres ? "ok" : env.ALLOW_SQLITE_PROD === "true" ? (production ? "warn" : "ok") : gapLevel(),
    summary: postgres
      ? "PostgreSQL is configured."
      : `Database is not PostgreSQL${env.ALLOW_SQLITE_PROD === "true" ? " (explicit ALLOW_SQLITE_PROD exception)" : ""}.`,
    remedy: postgres
      ? undefined
      : "Point DATABASE_URL at PostgreSQL and run the locked migration job before routing traffic.",
    variables: ["DATABASE_URL", "ALLOW_SQLITE_PROD"],
  });

  // 3) Shared object storage.
  const storage = (env.LEDGERLY_STORAGE || env.AEROLEXA_STORAGE || "local").trim() || "local";
  const storageMissing =
    storage === "s3" ? present(env, ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]) : [];
  add({
    id: "storage",
    level:
      storage === "s3"
        ? storageMissing.length === 0
          ? "ok"
          : gapLevel()
        : env.ALLOW_LOCAL_STORAGE_PROD === "true"
          ? production
            ? "warn"
            : "ok"
          : gapLevel(),
    summary:
      storage === "s3"
        ? storageMissing.length === 0
          ? "S3-compatible object storage is configured."
          : `S3 storage is selected but ${storageMissing.join(", ")} is missing.`
        : `Storage driver is "local"${env.ALLOW_LOCAL_STORAGE_PROD === "true" ? " (explicit ALLOW_LOCAL_STORAGE_PROD exception)" : ""}.`,
    remedy:
      storage === "s3"
        ? storageMissing.length === 0
          ? undefined
          : `Set ${storageMissing.join(", ")} (values from the secret manager, never a values file).`
        : "Set LEDGERLY_STORAGE=s3 with bucket credentials so every app replica sees the same files.",
    variables: [
      "LEDGERLY_STORAGE",
      "S3_BUCKET",
      "S3_REGION",
      "S3_ENDPOINT",
      "S3_ACCESS_KEY_ID",
      "S3_SECRET_ACCESS_KEY",
    ],
  });

  // 4) Session secret.
  const authSecret = (env.AUTH_SECRET ?? "").trim();
  add({
    id: "auth-secret",
    level:
      authSecret.length >= 32 && !isPlaceholder(authSecret)
        ? "ok"
        : production
          ? "error"
          : authSecret
            ? "warn"
            : gapLevel(),
    summary:
      authSecret.length === 0
        ? "AUTH_SECRET is missing."
        : isPlaceholder(authSecret)
          ? "AUTH_SECRET looks like a placeholder."
          : authSecret.length < 32
            ? "AUTH_SECRET is shorter than 32 characters."
            : "AUTH_SECRET is present and long enough.",
    remedy:
      authSecret.length >= 32 && !isPlaceholder(authSecret)
        ? undefined
        : "Generate a fresh value with `openssl rand -hex 32` and store it in the secret manager.",
    variables: ["AUTH_SECRET"],
  });

  // 5) Mail.
  const mailTransport = (env.MAIL_TRANSPORT ?? "console").trim();
  const smtpHost = (env.SMTP_HOST ?? "").trim();
  const mailOk = mailTransport === "smtp" && smtpHost !== "";
  add({
    id: "mail",
    level: mailOk ? "ok" : production ? "error" : staging ? "warn" : "ok",
    summary: mailOk ? `SMTP mail is configured (${smtpHost}).` : `MAIL_TRANSPORT is "${mailTransport}".`,
    remedy: mailOk
      ? undefined
      : "Set MAIL_TRANSPORT=smtp with SMTP_HOST/SMTP_USER/SMTP_PASS; console mail prints verification links to the log.",
    variables: ["MAIL_TRANSPORT", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "MAIL_FROM"],
  });
  add({
    id: "email-verify",
    level: env.AUTH_REQUIRE_EMAIL_VERIFY === "true" ? "ok" : production ? "error" : "warn",
    summary:
      env.AUTH_REQUIRE_EMAIL_VERIFY === "true"
        ? "Email verification is required before sign-in."
        : "Email verification is not required.",
    remedy: env.AUTH_REQUIRE_EMAIL_VERIFY === "true" ? undefined : "Set AUTH_REQUIRE_EMAIL_VERIFY=true in production.",
    variables: ["AUTH_REQUIRE_EMAIL_VERIFY"],
  });

  // 6) Filing gateway + signing.
  const gateway = (env.FILING_GATEWAY ?? "").trim();
  add({
    id: "filing",
    level: gateway === "live" ? "ok" : staging ? "warn" : "ok",
    summary: gateway === "live" ? "Filing gateway is live." : `Filing gateway is "${gateway || "simulation"}".`,
    remedy:
      gateway === "live"
        ? undefined
        : "Set FILING_GATEWAY=live with channel credentials only when the firm is certified; simulation never leaves the building.",
    variables: ["FILING_GATEWAY", "FILING_CHANNEL"],
  });

  const signingConfigured = Boolean(
    (env.FILING_SIGNING_URL ?? "").trim() &&
    (env.FILING_SIGNING_TOKEN ?? "").trim() &&
    (env.FILING_SIGNING_USER ?? "").trim(),
  );
  add({
    id: "dsc",
    level: signingConfigured
      ? "ok"
      : gateway === "live" && production && env.ALLOW_MOCK_DSC_PROD !== "true"
        ? "error"
        : staging
          ? "warn"
          : "ok",
    summary: signingConfigured
      ? "Remote DSC signing service is configured."
      : "DSC signing uses the mock provider (no real digital signature).",
    remedy: signingConfigured
      ? undefined
      : "Set FILING_SIGNING_URL, FILING_SIGNING_TOKEN and FILING_SIGNING_USER from the DSC provider.",
    variables: [
      "FILING_SIGNING_URL",
      "FILING_SIGNING_TOKEN",
      "FILING_SIGNING_USER",
      "FILING_SIGNING_CERT_SERIAL",
      "ALLOW_MOCK_DSC_PROD",
    ],
  });

  // 7) Row-level security (Postgres only).
  const rlsRequested = env.RLS_ENABLED === "true";
  add({
    id: "rls",
    level: !postgres && rlsRequested ? "error" : postgres && !rlsRequested ? (production ? "warn" : "ok") : "ok",
    summary: !postgres
      ? rlsRequested
        ? "RLS_ENABLED=true is a no-op without PostgreSQL."
        : "RLS does not apply to the non-PostgreSQL profile."
      : rlsRequested
        ? "RLS is requested; confirm the runtime role is non-owner and /api/health reports enforcement."
        : "PostgreSQL is running with RLS off; application guards are the only isolation boundary.",
    remedy:
      postgres && !rlsRequested
        ? "Apply prisma/rls.sql, connect as a non-owner role, then set RLS_ENABLED=true."
        : undefined,
    variables: ["RLS_ENABLED", "DATABASE_URL"],
  });

  // 8) Payments (only when the rail is enabled).
  if ((env.RAZORPAY_KEY_ID ?? "").trim() !== "") {
    const missing = present(env, ["RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"]);
    add({
      id: "razorpay",
      level: missing.length === 0 ? "ok" : production ? "error" : "warn",
      summary: missing.length === 0 ? "Razorpay is fully configured." : `Razorpay is missing ${missing.join(", ")}.`,
      remedy: missing.length === 0 ? undefined : `Set ${missing.join(", ")} in the secret manager.`,
      variables: ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"],
    });
  }

  // 9) Public URL.
  const appUrl = (env.NEXT_PUBLIC_APP_URL ?? "").trim();
  add({
    id: "app-url",
    level: /^https:\/\//.test(appUrl) ? "ok" : production ? "error" : "warn",
    summary: appUrl
      ? `Public app URL scheme is ${appUrl.startsWith("https://") ? "https" : "not https"}.`
      : "NEXT_PUBLIC_APP_URL is unset.",
    remedy: /^https:\/\//.test(appUrl) ? undefined : "Set NEXT_PUBLIC_APP_URL to the public https URL.",
    variables: ["NEXT_PUBLIC_APP_URL"],
  });

  // 10) Worker separation (informational; preflight verifies the heartbeat).
  add({
    id: "worker",
    level: env.JOB_WORKER_ENABLED === "true" ? "ok" : production ? "warn" : "ok",
    summary:
      env.JOB_WORKER_ENABLED === "true"
        ? "Durable job worker is enabled on this process."
        : "JOB_WORKER_ENABLED is off on this process (expected on web replicas when a standalone worker runs).",
    remedy:
      env.JOB_WORKER_ENABLED === "true"
        ? undefined
        : "Run the worker as its own Deployment and verify its heartbeat in /api/health and preflight.",
    variables: ["JOB_WORKER_ENABLED"],
  });

  return {
    profile,
    ok: checks.every((check) => check.level !== "error"),
    generatedAt: now.toISOString(),
    checks,
  };
}

/** Human-readable rendering; never includes secret values. */
export function formatReadinessReport(report: EnvReadinessReport): string {
  const lines: string[] = [`Deployment profile: ${report.profile}`];
  for (const check of report.checks) {
    const marker = check.level === "error" ? "FAIL" : check.level === "warn" ? "WARN" : "OK  ";
    lines.push(`[${marker}] ${check.id}: ${check.summary}`);
    if (check.remedy) lines.push(`       fix: ${check.remedy}`);
  }
  const errors = report.checks.filter((check) => check.level === "error").length;
  const warnings = report.checks.filter((check) => check.level === "warn").length;
  lines.push(
    "",
    `${report.ok ? "Readiness passed" : "Readiness BLOCKED"} — ${errors} error(s), ${warnings} warning(s).`,
  );
  return lines.join("\n");
}
