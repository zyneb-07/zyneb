/**
 * DSC provider and certificate status.
 *
 * The signing provider configuration and the certificate it uses are server
 * concerns: the browser cannot read the signing credentials, and the private
 * key never leaves the signing service. This module resolves the configuration,
 * validates the configured certificate (validity window, key usage, expiry
 * threshold, issuer) and reports a status the UI can render.
 *
 * Revocation (CRL/OCSP) is not checked here: there is no network call in a
 * status read. The report says so explicitly instead of implying a revocation
 * check happened.
 */

import { X509Certificate } from "node:crypto";

import {
  extractCertificatePEM,
  fingerprintCertificate,
  supportsSigning,
  validateCertificateWithThreshold,
  type CertificateValidationResult,
} from "@/lib/engine/filing/crypto";


export interface DscStatusConfig {
  signingUrl?: string;
  signingToken?: string;
  signingUser?: string;
  certPem?: string;
  certSerial?: string;
  allowInsecure?: boolean;
  /** Optional CRL/OCSP gateway that answers whether the certificate is revoked. */
  revocationUrl?: string;
  revocationToken?: string;
  revocationTimeoutMs?: number;
}

export interface DscStatusReport {
  /** True when a remote signing service is configured. */
  isConfigured: boolean;
  /** Human-readable provider name. */
  vendor: string;
  /** provider = remote | mock */
  provider: "remote" | "mock";
  certSerial: string | null;
  certSubject: string | null;
  issuer: string | null;
  validFrom: string | null;
  certExpiry: string | null;
  daysUntilExpiry: number | null;
  keyUsage: string | null;
  supportsSigning: boolean;
  fingerprint: string | null;
  isValid: boolean;
  isExpired: boolean;
  isSelfSigned: boolean;
  /** Expiring within the warning window (30 days). */
  warning: boolean;
  /** Expiring within the critical window (7 days) or already expired. */
  critical: boolean;
  isRevoked: boolean;
  /** False because revocation needs a CRL/OCSP lookup that is not performed here. */
  revocationChecked: boolean;
  warnings: string[];
  errors: string[];
  lastChecked: string;
  allowInsecure: boolean;
}

/** Read the DSC configuration from the server environment. */
export function dscConfigFromEnv(): DscStatusConfig {
  return {
    signingUrl: process.env.FILING_SIGNING_URL ?? "",
    signingToken: process.env.FILING_SIGNING_TOKEN ?? "",
    signingUser: process.env.FILING_SIGNING_USER ?? "",
    certPem: process.env.FILING_SIGNING_CERT_PEM ?? "",
    certSerial: process.env.FILING_SIGNING_CERT_SERIAL ?? "",
    allowInsecure: process.env.DSC_ALLOW_INSECURE === "true",
    revocationUrl: process.env.DSC_REVOCATION_URL ?? "",
    revocationToken: process.env.DSC_REVOCATION_TOKEN ?? "",
    revocationTimeoutMs: Number(process.env.DSC_REVOCATION_TIMEOUT_MS ?? 10_000) || 10_000,
  };
}

function readValidFrom(pem: string): string | null {
  try {
    return new Date(new X509Certificate(pem).validFrom).toISOString();
  } catch {
    return null;
  }
}

/** Build a status report from explicit configuration (testable, no env read). */
export function buildDscStatus(config: DscStatusConfig, now: Date = new Date()): DscStatusReport {
  const configured = Boolean(config.signingUrl && config.signingToken && config.signingUser);
  const warnings: string[] = [];
  const errors: string[] = [];

  const base: DscStatusReport = {
    isConfigured: configured,
    vendor: configured ? "Remote DSC signing service" : "Mock signing provider",
    provider: configured ? "remote" : "mock",
    certSerial: config.certSerial || null,
    certSubject: null,
    issuer: null,
    validFrom: null,
    certExpiry: null,
    daysUntilExpiry: null,
    keyUsage: null,
    supportsSigning: false,
    fingerprint: null,
    isValid: !configured,
    isExpired: false,
    isSelfSigned: false,
    warning: false,
    critical: false,
    isRevoked: false,
    revocationChecked: false,
    warnings,
    errors,
    lastChecked: now.toISOString(),
    allowInsecure: config.allowInsecure ?? false,
  };

  if (!configured) {
    warnings.push(
      "No remote DSC signing service is configured; sign-offs use the mock provider and do not carry a real digital signature.",
    );
    return base;
  }

  const pem = config.certPem ? extractCertificatePEM(config.certPem) : "";
  if (!pem) {
    errors.push(
      "A signing service is configured but no certificate is available (set FILING_SIGNING_CERT_PEM or the serial from the service).",
    );
    return { ...base, isValid: false };
  }

  const threshold = validateCertificateWithThreshold(pem, 30, 7);
  const validation: CertificateValidationResult = threshold.result;
  const expired = validation.daysUntilExpiry !== null && validation.daysUntilExpiry < 0;
  const signingCapable = supportsSigning(validation.keyUsage);

  if (!validation.valid) errors.push(...validation.errors);
  if (!signingCapable) {
    errors.push("Certificate key usage does not permit digital signatures.");
  }
  if (validation.isSelfSigned) {
    warnings.push("Certificate is self-signed; a CA-issued DSC is required for statutory filings.");
  }
  if (threshold.warning) {
    warnings.push(`Certificate expires in ${validation.daysUntilExpiry} days; renew it before the next filing.`);
  }
  if (threshold.critical) {
    warnings.push(`Certificate expires in ${validation.daysUntilExpiry} days; treat as urgent.`);
  }
  warnings.push("Revocation status not checked; verify against the CA's CRL/OCSP before filing.");

  return {
    ...base,
    certSerial: validation.certSerial || base.certSerial,
    certSubject: validation.subjectCN,
    issuer: validation.issuer,
    validFrom: readValidFrom(pem),
    certExpiry: validation.expiryDate ? validation.expiryDate.toISOString() : null,
    daysUntilExpiry: validation.daysUntilExpiry,
    keyUsage: validation.keyUsage,
    supportsSigning: signingCapable,
    fingerprint: fingerprintCertificate(pem),
    isValid: threshold.valid && signingCapable,
    isExpired: expired,
    isSelfSigned: validation.isSelfSigned,
    warning: threshold.warning,
    critical: threshold.critical,
  };
}

/** Status for the currently configured provider. */
export function getDscStatus(now: Date = new Date()): DscStatusReport {
  return buildDscStatus(dscConfigFromEnv(), now);
}

export interface DscRevocationCheck {
  checked: boolean;
  revoked: boolean;
  reason: string | null;
  checkedAt: string | null;
}

/**
 * Ask the configured revocation provider whether the certificate is revoked.
 * Returns checked:false with a reason when no provider is configured or the
 * call fails — never a false "not revoked".
 */
export async function checkDscRevocation(
  config: DscStatusConfig,
  deps: { fetchImpl?: typeof fetch } = {},
): Promise<DscRevocationCheck> {
  const url = (config.revocationUrl ?? "").trim();
  if (!url) return { checked: false, revoked: false, reason: null, checkedAt: null };

  const pem = config.certPem ? extractCertificatePEM(config.certPem) : "";
  if (!pem) {
    return { checked: false, revoked: false, reason: "No certificate PEM is available to check.", checkedAt: null };
  }

  const controller = new AbortController();
  const timeoutMs = config.revocationTimeoutMs && config.revocationTimeoutMs > 0 ? config.revocationTimeoutMs : 10_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json" };
    if (config.revocationToken) headers.authorization = `Bearer ${config.revocationToken}`;
    const response = await (deps.fetchImpl ?? fetch)(url, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        certificatePem: pem,
        certSerial: config.certSerial ?? null,
        fingerprint: fingerprintCertificate(pem),
      }),
    });
    if (!response.ok) {
      return { checked: false, revoked: false, reason: `Revocation provider returned HTTP ${response.status}.`, checkedAt: null };
    }
    const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.revoked !== "boolean") {
      return {
        checked: false,
        revoked: false,
        reason: "Revocation provider response did not contain a boolean revoked field.",
        checkedAt: null,
      };
    }
    return {
      checked: true,
      revoked: body.revoked,
      reason: typeof body.reason === "string" ? body.reason : null,
      checkedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      checked: false,
      revoked: false,
      reason: err instanceof Error ? err.message : "Revocation request failed.",
      checkedAt: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Merge a revocation check result into a status report. Pure. */
export function applyDscRevocation(
  report: DscStatusReport,
  check: DscRevocationCheck,
): DscStatusReport {
  const warnings = report.warnings.filter((warning) => !/Revocation status not checked/i.test(warning));
  const errors = [...report.errors];
  let isValid = report.isValid;

  if (check.checked) {
    if (check.revoked) {
      errors.push(
        check.reason ? `DSC certificate is revoked: ${check.reason}` : "DSC certificate is revoked.",
      );
      isValid = false;
    } else {
      warnings.push("Revocation check passed with the configured provider; keep the CRL/OCSP receipt for your file.");
    }
  } else if (check.reason) {
    warnings.push(`Revocation could not be checked: ${check.reason}`);
  } else {
    warnings.push("Revocation status not checked; verify against the CA's CRL/OCSP before filing.");
  }

  return {
    ...report,
    revocationChecked: check.checked,
    isRevoked: check.revoked,
    isValid,
    warnings,
    errors,
  };
}
