import { describe, expect, it } from "@jest/globals";

import {
  applyDscRevocation,
  buildDscStatus,
  checkDscRevocation,
  type DscRevocationCheck,
} from "@/lib/server/dsc-status";

/** Same valid test DSC certificate fixture used by the CA-portals suite. */
const TEST_CERT_PEM = `-----BEGIN CERTIFICATE-----
MIIDLzCCAhegAwIBAgIUdlxtMhmgzPZUTc2rk4VSHcGHsvMwDQYJKoZIhvcNAQEL
BQAwJzEYMBYGA1UECgwPUEFOOiBBQkNERTEyMzRGMQswCQYDVQQGEwJJTjAeFw0y
MDAxMDEwMDAwMDBaFw00NTAxMDEwMDAwMDBaMCcxGDAWBgNVBAoMD1BBTjogQUJD
REUxMjM0RjELMAkGA1UEBhMCSU4wggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEK
AoIBAQCntOxIEpEyprElZUz+M6tMhT6jI21c6OC/nRP3uaZ3gZV5vfBAC2HfCAV/
/CSZkC96eGA+5ojlo0muE/WM8cISaLkhX42XwPfBOk8rOrhA9d8Hcspm/eAAgHJF
Kx/JgbbhO6eCrVcVQR3WiPdUzqeod7rzlzEiFWLlAPZVEo6mVU0enb9muo6vpFHy
qVi4ncEl4BwFx2wTFR1S1Ii6CAr3zbOlloZJFZHD9KLeQj8f6oEJQIiSHbEmgJTS
TeFePls29vjeTYNKn5YTras0mkNBIJCmEJHSbv/BSBtiCAwCs6wbZF+8idrXpIht
irPJPbPNhWgUV9cSeR266bmLYrJVAgMBAAGjUzBRMB0GA1UdDgQWBBRoC1X//73t
xK7qTlwLGC58NSPwwjAfBgNVHSMEGDAWgBRoC1X//73txK7qTlwLGC58NSPwwjAP
BgNVHRMBAf8EBTADAQH/MA0GCSqGSIb3DQEBCwUAA4IBAQBcypKsEFup4/IMAWn4
JZE/9nBLBAD0KupNwnH2ucFFT3khYczpoo6rbJTeV5iUfYEsExfjFYDJ6Wizwolw
AS/9tJm0yRBNsr9Y3PBrmUltWb+QTh/JXnb/XxCUpk2oeVh+P/GdYadzEtx7Y7OF
pjoZCJU9q3cX516dgCdrdCMuw2UssYFVLO0/r7HpHso4spIAjuBJoTKhS+uww5pE
ZyzSCkwR/+eV1esIUhr+3GRrMC8pmjmqoOKJgwleEN1I1TuGINPEj7NNsATDSXO7
vsXCnv13DH9YvJwG4Bh97GbA714kGWjajTTwtiZhGV81xTK+72tNXxjMFanaco2S
1i1r
-----END CERTIFICATE-----
`;

describe("DSC revocation adapter", () => {
  it("reports not checked when no revocation URL is configured", async () => {
    const check = await checkDscRevocation({});
    expect(check.checked).toBe(false);
    expect(check.revoked).toBe(false);
    expect(check.reason).toBeNull();
  });

  it("does not treat a failed request as 'not revoked'", async () => {
    const check = await checkDscRevocation(
      { revocationUrl: "https://crl.example/check", certPem: TEST_CERT_PEM },
      {
        fetchImpl: (async () => new Response("down", { status: 503 })) as typeof fetch,
      },
    );
    expect(check.checked).toBe(false);
    expect(check.reason).toContain("HTTP 503");
  });

  it("returns not checked when no certificate PEM is available", async () => {
    const check = await checkDscRevocation({ revocationUrl: "https://crl.example/check" });
    expect(check.checked).toBe(false);
    expect(check.reason).toMatch(/No certificate PEM/);
  });

  it("returns revoked and a reason from a configured provider", async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const check = await checkDscRevocation(
      { revocationUrl: "https://crl.example/check", certPem: TEST_CERT_PEM, certSerial: "1A2B" },
      {
        fetchImpl: (async (url: string, init?: RequestInit) => {
          calls.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
          return new Response(JSON.stringify({ revoked: true, reason: "Key compromised" }), { status: 200 });
        }) as typeof fetch,
      },
    );
    expect(check.checked).toBe(true);
    expect(check.revoked).toBe(true);
    expect(check.reason).toBe("Key compromised");
    expect(calls[0]?.body.certSerial).toBe("1A2B");
  });

  it("merges a revoked result into the status report and marks it invalid", () => {
    const report = buildDscStatus({
      signingUrl: "",
      signingToken: "",
      signingUser: "",
    });
    expect(report.revocationChecked).toBe(false);

    const revoked: DscRevocationCheck = {
      checked: true,
      revoked: true,
      reason: "Key compromised",
      checkedAt: "2026-04-10T09:00:00.000Z",
    };
    const merged = applyDscRevocation(report, revoked);
    expect(merged.revocationChecked).toBe(true);
    expect(merged.isRevoked).toBe(true);
    expect(merged.isValid).toBe(false);
    expect(merged.errors.join(" ")).toContain("revoked");

    const clean = applyDscRevocation(
      { ...report, isValid: true },
      { checked: true, revoked: false, reason: null, checkedAt: "2026-04-10T09:00:00.000Z" },
    );
    expect(clean.revocationChecked).toBe(true);
    expect(clean.isRevoked).toBe(false);
    expect(clean.warnings.join(" ")).toMatch(/Revocation check passed/);
  });
});
