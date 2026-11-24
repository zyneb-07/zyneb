/**
 * OPS-05: profile-aware environment readiness.
 *
 * The report is pure and must never leak a secret value. These tests pin the
 * production strictness (PostgreSQL + S3 + real DSC for live filing), the
 * staging warning posture, and redaction.
 */

import { envReadiness, resolveDeploymentProfile } from "@/lib/env-readiness";

const strongSecret = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("OPS-05 env readiness", () => {
  it("derives the profile from DEPLOYMENT_PROFILE, then NODE_ENV", () => {
    expect(resolveDeploymentProfile({ DEPLOYMENT_PROFILE: "staging", NODE_ENV: "production" })).toBe("staging");
    expect(resolveDeploymentProfile({ NODE_ENV: "production" })).toBe("production");
    expect(resolveDeploymentProfile({ NODE_ENV: "test" })).toBe("test");
    expect(resolveDeploymentProfile({})).toBe("development");
  });

  it("passes the blessed production path", () => {
    const report = envReadiness({
      DEPLOYMENT_PROFILE: "production",
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://u:p@db:5432/ledgerly?sslmode=require",
      LEDGERLY_STORAGE: "s3",
      S3_BUCKET: "ledgerly-prod",
      S3_ACCESS_KEY_ID: "AKIAEXAMPLE",
      S3_SECRET_ACCESS_KEY: "secret",
      AUTH_SECRET: strongSecret,
      MAIL_TRANSPORT: "smtp",
      SMTP_HOST: "smtp.provider.com",
      AUTH_REQUIRE_EMAIL_VERIFY: "true",
      NEXT_PUBLIC_APP_URL: "https://app.ledgerly.example",
      RLS_ENABLED: "true",
    });
    expect(report.ok).toBe(true);
    expect(report.profile).toBe("production");
    expect(report.checks.filter((check) => check.level === "error")).toEqual([]);
  });

  it("blocks SQLite and local storage in production unless explicitly allowed", () => {
    const report = envReadiness({
      DEPLOYMENT_PROFILE: "production",
      NODE_ENV: "production",
      DATABASE_URL: "file:./data.db",
      LEDGERLY_STORAGE: "local",
      AUTH_SECRET: strongSecret,
      MAIL_TRANSPORT: "smtp",
      SMTP_HOST: "smtp.provider.com",
      AUTH_REQUIRE_EMAIL_VERIFY: "true",
      NEXT_PUBLIC_APP_URL: "https://app.ledgerly.example",
    });
    expect(report.ok).toBe(false);
    expect(report.checks.find((check) => check.id === "database")?.level).toBe("error");
    expect(report.checks.find((check) => check.id === "storage")?.level).toBe("error");
  });

  it("treats deliberate escape hatches as warnings, not errors", () => {
    const report = envReadiness({
      DEPLOYMENT_PROFILE: "production",
      NODE_ENV: "production",
      DATABASE_URL: "file:./data.db",
      ALLOW_SQLITE_PROD: "true",
      LEDGERLY_STORAGE: "local",
      ALLOW_LOCAL_STORAGE_PROD: "true",
      AUTH_SECRET: strongSecret,
      MAIL_TRANSPORT: "smtp",
      SMTP_HOST: "smtp.provider.com",
      AUTH_REQUIRE_EMAIL_VERIFY: "true",
      NEXT_PUBLIC_APP_URL: "https://app.ledgerly.example",
    });
    expect(report.ok).toBe(true);
    expect(report.checks.find((check) => check.id === "database")?.level).toBe("warn");
    expect(report.checks.find((check) => check.id === "storage")?.level).toBe("warn");
  });

  it("blocks mock statutory signing for production + live filing", () => {
    const report = envReadiness({
      DEPLOYMENT_PROFILE: "production",
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://u:p@db:5432/ledgerly",
      LEDGERLY_STORAGE: "s3",
      S3_BUCKET: "ledgerly-prod",
      S3_ACCESS_KEY_ID: "AKIAEXAMPLE",
      S3_SECRET_ACCESS_KEY: "secret",
      AUTH_SECRET: strongSecret,
      MAIL_TRANSPORT: "smtp",
      SMTP_HOST: "smtp.provider.com",
      AUTH_REQUIRE_EMAIL_VERIFY: "true",
      NEXT_PUBLIC_APP_URL: "https://app.ledgerly.example",
      FILING_GATEWAY: "live",
    });
    expect(report.checks.find((check) => check.id === "dsc")?.level).toBe("error");
  });

  it("keeps staging permissive but warnings visible", () => {
    const report = envReadiness({
      DEPLOYMENT_PROFILE: "staging",
      NODE_ENV: "production",
      DATABASE_URL: "file:./data.db",
    });
    expect(report.ok).toBe(true);
    expect(report.checks.some((check) => check.level === "warn")).toBe(true);
  });

  it("never includes secret values in the report", () => {
    const secret = "super-secret-value-that-must-not-leak-0123456789";
    const report = envReadiness({
      DEPLOYMENT_PROFILE: "production",
      DATABASE_URL: "postgresql://u:p@db:5432/ledgerly",
      AUTH_SECRET: secret,
      MAIL_TRANSPORT: "smtp",
      SMTP_HOST: "smtp.provider.com",
      SMTP_PASS: "smtp-password-must-not-leak",
      AUTH_REQUIRE_EMAIL_VERIFY: "true",
    });
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain(secret);
    expect(serialized).not.toContain("smtp-password-must-not-leak");
  });
});
