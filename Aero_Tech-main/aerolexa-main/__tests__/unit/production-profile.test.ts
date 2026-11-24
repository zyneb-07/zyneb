/**
 * OPS-05 boot gate: an explicit DEPLOYMENT_PROFILE=production cannot start on
 * the development shapes, and live filing cannot start with mock DSC signing.
 */

process.env.DATABASE_URL =
  process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/ledgerly_test?sslmode=disable";
process.env.AUTH_SECRET = process.env.AUTH_SECRET ?? "prod-safety-test-secret-0123456789abcdef";

import { __serverSchemaForTests } from "@/lib/env";

import { withEnv } from "../helpers/temp-env";

const BASE = {
  NODE_ENV: "test",
  AUTH_SECRET: "prod-safety-test-secret-0123456789abcdef",
};

function issuePaths(env: Record<string, string | undefined>): string[] {
  const result = __serverSchemaForTests.safeParse({ ...BASE, ...env });
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
}

describe("OPS-05 production profile boot gate", () => {
  it("refuses SQLite and local storage without the escape hatches", () => {
    const paths = issuePaths({
      DEPLOYMENT_PROFILE: "production",
      DATABASE_URL: "file:./data.db",
      LEDGERLY_STORAGE: "local",
    });
    expect(paths).toEqual(expect.arrayContaining(["DATABASE_URL", "LEDGERLY_STORAGE"]));
  });

  it("accepts the blessed path", () => {
    const paths = issuePaths({
      DEPLOYMENT_PROFILE: "production",
      DATABASE_URL: "postgresql://u:p@db:5432/ledgerly",
      LEDGERLY_STORAGE: "s3",
      S3_BUCKET: "ledgerly-prod",
      S3_ACCESS_KEY_ID: "AKIAEXAMPLE",
      S3_SECRET_ACCESS_KEY: "secret",
    });
    expect(paths).toEqual([]);
  });

  it("refuses live filing with the mock DSC provider", () => {
    const paths = issuePaths({
      DEPLOYMENT_PROFILE: "production",
      DATABASE_URL: "postgresql://u:p@db:5432/ledgerly",
      LEDGERLY_STORAGE: "s3",
      S3_BUCKET: "ledgerly-prod",
      S3_ACCESS_KEY_ID: "AKIAEXAMPLE",
      S3_SECRET_ACCESS_KEY: "secret",
      FILING_GATEWAY: "live",
      FILING_CHANNEL: "irp-irn",
      FILING_GSTIN: "27AAAAA0000A1Z5",
      FILING_IRP_CLIENT_ID: "client",
      FILING_IRP_CLIENT_SECRET: "secret",
      FILING_IRP_PORTAL_USER: "user",
      FILING_IRP_PORTAL_PASSWORD: "password",
      FILING_IRP_PUBLIC_KEY: "",
    });
    expect(paths).toEqual(expect.arrayContaining(["FILING_SIGNING_URL"]));
  });

  it("does not apply the strict profile when DEPLOYMENT_PROFILE is unset", () => {
    const paths = issuePaths({ DATABASE_URL: "file:./data.db" });
    expect(paths).toEqual([]);
  });
});
