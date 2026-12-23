import { describe, expect, it } from "@jest/globals";
import { createHash } from "node:crypto";

import { signatureCapability } from "@/lib/compliance/capability";
import type { SigningService } from "@/lib/engine/filing/signing";
import { signPdf, type DscSigningEnv } from "@/lib/server/dsc-signer";

const PDF = Buffer.from("%PDF-1.4 test statement");
const CERT = { gstin: "27ABCDE1234F1Z5", pan: "ABCDE1234F", certId: "CERT-123" };

function config(overrides: Partial<DscSigningEnv> = {}): DscSigningEnv {
  return { url: "", token: "", user: "", certSerial: "", timeoutMs: 1_000, ...overrides };
}

describe("dsc-signer adapter", () => {
  it("returns an explicitly mocked hash when no signing service is configured", async () => {
    const result = await signPdf(PDF, CERT, { config: config() });

    expect(result.signedBuffer).toBe(PDF);
    expect(result.signatureBase64).toBeNull();
    expect(result.algorithm).toBeNull();
    expect(result.metadata.vendor).toBe("mock");
    expect(result.metadata.simulated).toBe(true);
    expect(result.metadata.certSerial).toBe("CERT-123");
    expect(result.metadata.signatureHash).toBe(createHash("sha256").update(PDF).digest("hex"));

    const capability = signatureCapability(result.metadata.vendor);
    expect(capability.status).toBe("simulation");
    expect(capability.simulated).toBe(true);
  });

  it("rejects a partial signing configuration instead of falling back to mock", async () => {
    await expect(
      signPdf(PDF, CERT, { config: config({ url: "https://sign.example/sign", token: "tok" }) }),
    ).rejects.toThrow(/partially configured/);
  });

  it("sends the digest to the remote signing service and returns a detached signature", async () => {
    const calls: { digest: string; user: string; serial: string }[] = [];
    const fakeSigner: SigningService = {
      id: "fake-hsm",
      async sign(digest, account) {
        calls.push({ digest, user: account.user, serial: account.certificateSerial });
        return {
          signatureBase64: "c2lnbmF0dXJl",
          certificateSerial: account.certificateSerial,
          signedAt: "2026-04-02T10:00:00.000Z",
        };
      },
    };
    const result = await signPdf(PDF, CERT, {
      config: config({
        url: "https://sign.example/sign",
        token: "tok",
        user: "partner-1",
        certSerial: "1A2B3C",
      }),
      signer: fakeSigner,
    });

    const expectedDigest = createHash("sha256").update(PDF).digest("hex");
    expect(calls).toEqual([{ digest: expectedDigest, user: "partner-1", serial: "1A2B3C" }]);
    expect(result.signedBuffer).toBe(PDF);
    expect(result.signatureBase64).toBe("c2lnbmF0dXJl");
    expect(result.algorithm).toBe("SHA256withRSA");
    expect(result.metadata).toMatchObject({
      signatureHash: expectedDigest,
      certSerial: "1A2B3C",
      vendor: "http-signing-service",
      simulated: false,
      detachedSignature: true,
    });

    const capability = signatureCapability(result.metadata.vendor);
    expect(capability.status).toBe("live");
    expect(capability.simulated).toBe(false);
  });

  it("falls back to certId when no env certificate serial is set", async () => {
    const fakeSigner: SigningService = {
      id: "fake-hsm",
      async sign(_digest, account) {
        return {
          signatureBase64: "c2ln",
          certificateSerial: account.certificateSerial,
          signedAt: "2026-04-02T10:00:00.000Z",
        };
      },
    };
    const result = await signPdf(PDF, CERT, {
      config: config({ url: "https://sign.example/sign", token: "tok", user: "partner-1" }),
      signer: fakeSigner,
    });
    expect(result.metadata.certSerial).toBe("CERT-123");
  });
});
