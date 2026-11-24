import { buildDscStatus } from "@/lib/server/dsc-status";

describe("buildDscStatus", () => {
  it("reports the mock provider when no signing service is configured", () => {
    const status = buildDscStatus({}, new Date("2026-01-01T00:00:00.000Z"));

    expect(status.provider).toBe("mock");
    expect(status.isConfigured).toBe(false);
    expect(status.isValid).toBe(true);
    expect(status.warnings.join(" ")).toContain("mock provider");
    expect(status.revocationChecked).toBe(false);
    expect(status.lastChecked).toBe("2026-01-01T00:00:00.000Z");
  });

  it("flags a configured provider without a certificate", () => {
    const status = buildDscStatus({
      signingUrl: "https://sign.example",
      signingToken: "token",
      signingUser: "user",
    });

    expect(status.isConfigured).toBe(true);
    expect(status.isValid).toBe(false);
    expect(status.errors.join(" ")).toContain("no certificate");
  });

  it("rejects an invalid certificate PEM", () => {
    const status = buildDscStatus({
      signingUrl: "https://sign.example",
      signingToken: "token",
      signingUser: "user",
      certPem: "not a certificate",
    });

    expect(status.isValid).toBe(false);
    expect(status.errors.length).toBeGreaterThan(0);
    expect(status.errors.join(" ")).toContain("Certificate");
    expect(status.revocationChecked).toBe(false);
  });
});
