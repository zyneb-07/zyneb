/**
 * OPS-08: secret preflight checks presence, format, placeholders and pairs —
 * and never returns a secret value.
 */

import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { formatSecretReport, validateSecrets } from "@/lib/server/secret-preflight";

const strongSecret = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("OPS-08 secret preflight", () => {
  it("requires AUTH_SECRET", () => {
    const report = validateSecrets({});
    expect(report.ok).toBe(false);
    expect(report.findings.find((finding) => finding.name === "AUTH_SECRET")?.level).toBe("error");
  });

  it("rejects placeholders in production", () => {
    const report = validateSecrets({
      AUTH_SECRET: "change-me-please-0123456789abcdef",
      DEPLOYMENT_PROFILE: "production",
    });
    expect(report.ok).toBe(false);
    expect(report.findings.find((finding) => finding.name === "AUTH_SECRET")?.message).toMatch(/placeholder/i);
  });

  it("validates the Razorpay key prefix", () => {
    const report = validateSecrets({
      AUTH_SECRET: strongSecret,
      DEPLOYMENT_PROFILE: "production",
      RAZORPAY_KEY_ID: "not-a-razorpay-key",
      RAZORPAY_KEY_SECRET: "secret",
      RAZORPAY_WEBHOOK_SECRET: "webhook",
    });
    expect(report.ok).toBe(false);
    expect(report.findings.find((finding) => finding.name === "RAZORPAY_KEY_ID")?.message).toMatch(/rzp_/);
  });

  it("requires S3 credentials when S3 storage is selected", () => {
    const report = validateSecrets({ AUTH_SECRET: strongSecret, LEDGERLY_STORAGE: "s3" });
    const names = report.findings.filter((finding) => finding.level === "error").map((finding) => finding.name);
    expect(names).toEqual(expect.arrayContaining(["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]));
  });

  it("flags a half-configured credential pair", () => {
    const report = validateSecrets({ AUTH_SECRET: strongSecret, FILING_IRP_CLIENT_ID: "client" });
    expect(report.ok).toBe(false);
    expect(
      report.findings.some(
        (finding) => finding.name === "FILING_IRP_CLIENT_SECRET" && /pair|required/i.test(finding.message),
      ),
    ).toBe(true);
  });

  it("warns when a mounted certificate is group/world readable", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ledgerly-secret-"));
    const file = path.join(dir, "ca.pem");
    writeFileSync(file, "test");
    chmodSync(file, 0o644);
    try {
      const report = validateSecrets({ AUTH_SECRET: strongSecret, NODE_EXTRA_CA_CERTS: file });
      expect(report.findings.find((finding) => finding.name === "NODE_EXTRA_CA_CERTS")?.level).toBe("warn");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("accepts a private mounted certificate", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ledgerly-secret-"));
    const file = path.join(dir, "ca.pem");
    writeFileSync(file, "test");
    chmodSync(file, 0o600);
    try {
      const report = validateSecrets({ AUTH_SECRET: strongSecret, NODE_EXTRA_CA_CERTS: file });
      expect(report.findings.find((finding) => finding.name === "NODE_EXTRA_CA_CERTS")?.level).toBe("ok");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("never echoes values", () => {
    const value = "secret-value-that-must-never-appear";
    const report = validateSecrets({ AUTH_SECRET: value });
    expect(JSON.stringify(report)).not.toContain(value);
    expect(formatSecretReport(report)).not.toContain(value);
  });
});
