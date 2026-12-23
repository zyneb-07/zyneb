/**
 * DSC (Digital Signature Certificate) PDF signing.
 *
 * The app never holds a DSC private key. When the deployment configures a
 * remote signing service (FILING_SIGNING_URL + FILING_SIGNING_TOKEN +
 * FILING_SIGNING_USER), `signPdf` sends the SHA-256 digest of the PDF to that
 * service and returns the detached PKCS#1 v1.5 signature alongside the
 * original bytes. No fake "signed PDF" is produced.
 *
 * With no signing service configured, the response is explicitly marked as a
 * mock hash (`vendor: "mock"`, `simulated: true`) so the capability label says
 * "simulation", not a CA-issued signature. A partial configuration is an error,
 * not a silent fallback.
 *
 * Interface:
 *   signPdf(buffer, certInfo)
 *     => Promise<{ signedBuffer, signatureBase64, algorithm, metadata }>
 */
import { createHash } from "node:crypto";
import type { Buffer } from "node:buffer";

import { HttpSigningService, type SigningService } from "@/lib/engine/filing/signing";
import { serverEnv } from "@/lib/env";

export interface DscCertInfo {
  gstin: string;
  pan: string;
  certId: string; // vendor-specific certificate identifier (used when no env serial is set)
}

export interface SignResult {
  /** Original PDF bytes. The remote signature is detached; this is never altered. */
  signedBuffer: Buffer;
  /** Detached RSA/SHA-256 signature (base64) when a remote signer is configured. */
  signatureBase64: string | null;
  algorithm: "SHA256withRSA" | null;
  metadata: {
    signatureHash: string;
    certSerial: string;
    timestamp: string;
    vendor: string;
    simulated: boolean;
    detachedSignature: boolean;
  };
}

export interface DscSigningEnv {
  url: string;
  token: string;
  user: string;
  certSerial: string;
  timeoutMs: number;
}

/** Read the remote DSC signing configuration (empty strings when unset). */
export function dscSigningEnv(): DscSigningEnv {
  const env = serverEnv();
  return {
    url: env.FILING_SIGNING_URL.trim(),
    token: env.FILING_SIGNING_TOKEN.trim(),
    user: env.FILING_SIGNING_USER.trim(),
    certSerial: env.FILING_SIGNING_CERT_SERIAL.trim(),
    timeoutMs: env.FILING_SIGNING_TIMEOUT_MS,
  };
}

export interface SignPdfDeps {
  /** Test seam: inject a signing client instead of building the HTTP one. */
  signer?: SigningService;
  /** Test seam: override the env-derived configuration. */
  config?: DscSigningEnv;
}

/**
 * Sign a PDF digest with the configured remote DSC service, or return an
 * explicitly mocked hash when no service is configured.
 */
export async function signPdf(
  pdfBuffer: Buffer,
  certInfo: DscCertInfo,
  deps: SignPdfDeps = {},
): Promise<SignResult> {
  const hash = createHash("sha256").update(pdfBuffer).digest("hex");
  const config = deps.config ?? dscSigningEnv();
  const anySet = Boolean(config.url || config.token || config.user || config.certSerial);
  const complete = Boolean(config.url && config.token && config.user);

  if (anySet && !complete) {
    throw new Error(
      "DSC signing is partially configured: set FILING_SIGNING_URL, FILING_SIGNING_TOKEN and FILING_SIGNING_USER together.",
    );
  }

  if (complete) {
    const certSerial = config.certSerial || certInfo.certId.trim();
    if (!certSerial) {
      throw new Error(
        "DSC signing needs a certificate serial: set FILING_SIGNING_CERT_SERIAL or pass certId.",
      );
    }

    const signer =
      deps.signer ??
      new HttpSigningService({
        url: config.url,
        token: config.token,
        timeoutMs: config.timeoutMs,
      });
    const signed = await signer.sign(hash, { user: config.user, certificateSerial: certSerial });

    return {
      signedBuffer: pdfBuffer,
      signatureBase64: signed.signatureBase64,
      algorithm: "SHA256withRSA",
      metadata: {
        signatureHash: hash,
        certSerial: signed.certificateSerial,
        timestamp: signed.signedAt,
        vendor: "http-signing-service",
        simulated: false,
        detachedSignature: true,
      },
    };
  }

  // No signing service configured: honest mock hash, clearly labelled.
  return {
    signedBuffer: pdfBuffer,
    signatureBase64: null,
    algorithm: null,
    metadata: {
      signatureHash: hash,
      certSerial: certInfo.certId,
      timestamp: new Date().toISOString(),
      vendor: "mock",
      simulated: true,
      detachedSignature: false,
    },
  };
}
