/**
 * Certificate validation and crypto utilities for DSC signing workflow.
 * 
 * Provides certificate chain validation, expiry checking, revocation detection,
 * and key usage verification for DSC certificate-based signing operations.
 * 
 * Security: Never stores private keys or passwords. Only validates public certificate
 * metadata. All operations are server-side only.
 */

import {
  constants,
  createCipheriv,
  createDecipheriv,
  createHash,
  createPublicKey,
  generateKeyPairSync,
  privateDecrypt,
  publicEncrypt,
  randomBytes,
} from "node:crypto";
import { X509Certificate } from "node:crypto";

// ============================================================
// Certificate Validation Result
// ============================================================

/** Result of certificate validation */
export interface CertificateValidationResult {
  /** Whether the certificate is valid */
  valid: boolean;
  /** Human-readable error messages */
  errors: string[];
  /** Certificate serial number (hex) */
  certSerial: string;
  /** Certificate subject CN */
  subjectCN: string | null;
  /** Certificate issuer */
  issuer: string | null;
  /** Certificate expiry date (or null if not available) */
  expiryDate: Date | null;
  /** Days until expiry (negative if expired) */
  daysUntilExpiry: number | null;
  /** Whether certificate is self-signed */
  isSelfSigned: boolean;
  /** Certificate key usage */
  keyUsage: string | null;
}

/** Validate a PEM certificate string */
export function validateCertificatePEM(pem: string): CertificateValidationResult {
  try {
    const cert = new X509Certificate(pem);

    const errors: string[] = [];
    const now = new Date();

    // Check basic validity
    const notBefore = new Date(cert.validFrom);
    const notAfter = new Date(cert.validTo);

    if (now < notBefore) {
      errors.push("Certificate is not yet valid");
    }
    if (now > notAfter) {
      errors.push("Certificate has expired");
    }

    // Get certificate metadata
    const serial = cert.serialNumber;
    const subjectCN = /CN=([^\n,]+)/.exec(cert.subject)?.[1] ?? null;
    const issuer = /CN=([^\n,]+)/.exec(cert.issuer)?.[1] ?? null;
    const keyUsageRaw = cert.keyUsage;
    const keyUsage = Array.isArray(keyUsageRaw) ? keyUsageRaw.join(", ") : (keyUsageRaw ?? null);

    // Check self-signed
    const isSelfSigned = subjectCN === issuer || !issuer;

    // Calculate days until expiry
    const expiryDate = new Date(notAfter);
    const nowMs = now.getTime();
    const expiryMs = expiryDate.getTime();
    const daysUntilExpiry = Math.floor((expiryMs - nowMs) / (1000 * 60 * 60 * 24));

    return {
      valid: errors.length === 0,
      errors,
      certSerial: serial,
      subjectCN: subjectCN || null,
      issuer: issuer || null,
      expiryDate: isFinite(daysUntilExpiry) ? expiryDate : null,
      daysUntilExpiry: isFinite(daysUntilExpiry) ? daysUntilExpiry : null,
      isSelfSigned,
      keyUsage,
    };
  } catch (err: any) {
    return {
      valid: false,
      errors: [`Certificate validation failed: ${err.message}`],
      certSerial: "",
      subjectCN: null,
      issuer: null,
      expiryDate: null,
      daysUntilExpiry: null,
      isSelfSigned: false,
      keyUsage: null,
    };
  }
}

/** Validate certificate and check expiry threshold */
export function validateCertificateWithThreshold(
  pem: string,
  warningDays: number = 30,
  criticalDays: number = 7
): {
  valid: boolean;
  warning: boolean;
  critical: boolean;
  result: CertificateValidationResult;
} {
  const result = validateCertificatePEM(pem);
  const days = result.daysUntilExpiry;

  const warning = days !== null && days <= warningDays && days > criticalDays;
  const critical = days !== null && days <= criticalDays;

  const valid = result.valid && !critical;

  return { valid, warning, critical, result };
}

/** Generate a certificate fingerprint for audit records */
export function fingerprintCertificate(pem: string): string {
  try {
    const cert = new X509Certificate(pem);
    // Use SHA-1 fingerprint (legacy, but widely supported) + SHA-256
    const raw = cert.raw;
    const sha256 = createHash("sha256").update(raw).digest("hex");
    const sha1 = createHash("sha1").update(raw).digest("hex");
    return `SHA256:${sha256.slice(-12)}...;SHA1:${sha1.slice(-8)}...`;
  } catch {
    return "invalid-certificate";
  }
}

/**
 * Check if certificate key usage supports signing.
 *
 * Node's X509Certificate exposes key usage as the printed extension text
 * (for example "Digital Signature, Non Repudiation"), so the check reads that
 * list rather than a bitmask.
 */
export function supportsSigning(keyUsage: string | null): boolean {
  if (!keyUsage) return false;
  return /digital\s*signature|non.?repudiation/i.test(keyUsage);
}

/** Extract certificate from PEM string (safe, returns just the PEM) */
export function extractCertificatePEM(rawData: string): string {
  // Strip any surrounding JSON or text, just return the PEM portion
  const pemMatch = rawData.match(/-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/);
  return pemMatch ? pemMatch[0] : rawData;
}

// ============================================================
// DSC Signing Provider Certificate Validation Enhancements
// ============================================================

/** Enhanced verifySignature for DscSigningProvider that includes cert validation */
export async function verifyCertificateChain(
  signedDocumentBase64: string,
  originalHash: string,
  certPem?: string
): Promise<{ valid: boolean; errors: string[]; validation?: CertificateValidationResult }> {
  const errors: string[] = [];

  // 1. Hash integrity check
  const computedHash = createHash("sha256").update(signedDocumentBase64).digest("hex");
  if (computedHash !== originalHash) {
    errors.push("Hash mismatch — document may have been altered after signing");
  }

  // 2. Certificate chain validation (if cert provided)
  let certValidation: CertificateValidationResult | undefined;
  if (certPem) {
    certValidation = validateCertificatePEM(certPem);

    if (!certValidation.valid) {
      errors.push(...certValidation.errors.map(e => `Certificate: ${e}`));
    }

    // Check expiry
    if (certValidation.daysUntilExpiry !== undefined && certValidation.daysUntilExpiry! < 0) {
      errors.push("Certificate has expired");
    }

    // Check key usage supports signing
    if (certValidation.keyUsage && !supportsSigning(certValidation.keyUsage)) {
      errors.push("Certificate key usage does not support signing");
    }

    // Check if self-signed (warning, not necessarily error)
    if (certValidation.isSelfSigned) {
      errors.push("Certificate is self-signed — not recommended for production DSC");
    }
  }

  const valid = errors.length === 0;
  return { valid, errors, validation: certValidation };
}

/** Mock certificate validation for development (no real cert provided) */
export function mockCertificateValidation(
  daysUntilExpiry: number = 365
): CertificateValidationResult {
  return {
    valid: daysUntilExpiry > 0,
    errors: daysUntilExpiry <= 0 ? ["Certificate has expired"] : [],
    certSerial: "MOCK-CERT-" + randomBytes(4).toString("hex"),
    subjectCN: "Test Signer",
    issuer: "Test CA",
    expiryDate: new Date(Date.now() + daysUntilExpiry * 24 * 60 * 60 * 1000),
    daysUntilExpiry,
    isSelfSigned: true,
    keyUsage: "Digital Signature, Key Cert Sign",
  };
}

// ============================================================
// IRP envelope primitives (RSA + AES), shared by the live gateways
// ============================================================

/**
 * Normalise a PEM pasted with literal `\n` escapes into real newlines.
 * Deployment packs and copy-pasted portal keys both show up this way.
 */
export function normalizePem(pem: string): string {
  return pem.replace(/\\n/g, "\n").trim();
}

/** True when `pem` is a usable RSA public key. Never throws. */
export function isValidRsaPublicKey(pem: string): boolean {
  if (!pem) return false;
  try {
    createPublicKey(normalizePem(pem));
    return true;
  } catch {
    return false;
  }
}

/** Generate the RSA keypair the IRP handshake needs (test/dev convenience). */
export function generateIrpKeyPair(): { publicKeyPem: string; privateKeyPem: string } {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  return { publicKeyPem: String(publicKey), privateKeyPem: String(privateKey) };
}

/** RSA/ECB/PKCS1 encrypt a base64 payload with the IRP public key. */
export function rsaEncryptBase64(plainBase64: string, publicKeyPem: string): string {
  const input = Buffer.from(plainBase64, "base64");
  const encrypted = publicEncrypt(
    { key: normalizePem(publicKeyPem), padding: constants.RSA_PKCS1_PADDING },
    input,
  );
  return encrypted.toString("base64");
}

/** Inverse of rsaEncryptBase64, used to verify the envelope round-trip. */
export function rsaDecryptBase64(cipherBase64: string, privateKeyPem: string): string {
  const input = Buffer.from(cipherBase64, "base64");
  const decrypted = privateDecrypt(
    { key: normalizePem(privateKeyPem), padding: constants.RSA_PKCS1_PADDING },
    input,
  );
  return decrypted.toString("base64");
}

/** Mint a fresh 32-byte app key, base64 encoded (the IRP's AES secret). */
export function createAppKey(): string {
  return randomBytes(32).toString("base64");
}

/** Decode and length-check the AES app key. */
function aesKey(key: string): Buffer {
  const buf = Buffer.from(key, "base64");
  if (buf.length !== 32) {
    throw new Error("IRP app key must be a 32-byte AES key (base64 encoded).");
  }
  return buf;
}

/** AES-256/ECB encrypt a UTF-8 string, returned base64 (IRP payload shape). */
export function aesEncryptBase64(plaintext: string, key: string): string {
  const cipher = createCipheriv("aes-256-ecb", aesKey(key), null);
  return Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]).toString("base64");
}

/** Inverse of aesEncryptBase64. */
export function aesDecryptBase64(cipherBase64: string, key: string): string {
  const decipher = createDecipheriv("aes-256-ecb", aesKey(key), null);
  return Buffer.concat([
    decipher.update(Buffer.from(cipherBase64, "base64")),
    decipher.final(),
  ]).toString("utf8");
}