"use client";

/**
 * DSC Certificate Status - certificate validation and display.
 *
 * The signing credentials and certificate live on the server, so this component
 * never reads `process.env`: it asks `GET /api/dsc/validate` for the provider
 * and certificate status and renders validity, expiry, issuer and key usage.
 */

import React, { useEffect, useState } from "react";

export type DscCertificateStatus = {
  /** Is the DSC provider configured and ready */
  isConfigured: boolean;
  /** Provider name (Mock/DSC Signing Provider) */
  vendor: string;
  /** remote or mock */
  provider?: "remote" | "mock";
  /** Certificate serial number (if available) */
  certSerial?: string;
  /** Certificate subject common name */
  certSubject?: string;
  /** Issuing authority common name */
  issuer?: string;
  /** Certificate validity start */
  validFrom?: string;
  /** Certificate expiry date (if available) */
  certExpiry?: string;
  /** Days remaining until expiry */
  daysUntilExpiry?: number;
  /** Certificate key usage */
  keyUsage?: string;
  /** Whether the key usage permits signing */
  supportsSigning?: boolean;
  /** Certificate fingerprint for audit records */
  fingerprint?: string;
  /** Whether certificate is valid */
  isValid: boolean;
  /** Whether certificate is revoked */
  isRevoked: boolean;
  /** Whether revocation was actually checked (CRL/OCSP) */
  revocationChecked?: boolean;
  /** Error message if validation failed */
  error?: string;
  /** Non-fatal validation warnings */
  warnings?: string[];
  /** Timestamp of last check */
  lastChecked: string;
  /** Escape hatch flag for staging/internal demos */
  allowInsecure: boolean;
};

type StatusResponse = {
  ok?: boolean;
  data?: DscCertificateStatus;
  error?: { message?: string };
};

async function fetchDscStatus(): Promise<DscCertificateStatus> {
  const response = await fetch("/api/dsc/validate", { cache: "no-store" });
  const payload = (await response.json()) as StatusResponse;
  if (!response.ok || !payload.ok || !payload.data) {
    throw new Error(payload.error?.message ?? "Unable to read DSC status");
  }
  return payload.data;
}

/** DSC Certificate Validation Hook */
export function useDscCertificateValidation() {
  const [status, setStatus] = useState<DscCertificateStatus>({
    isConfigured: false,
    vendor: "Checking...",
    isValid: true,
    isRevoked: false,
    lastChecked: new Date().toISOString(),
    allowInsecure: false,
  });

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const data = await fetchDscStatus();
        if (cancelled) return;
        setStatus({
          ...data,
          lastChecked: data.lastChecked ?? new Date().toISOString(),
        });
      } catch (error) {
        if (cancelled) return;
        setStatus((previous) => ({
          ...previous,
          isValid: false,
          error: error instanceof Error ? error.message : "Unable to read DSC status",
          lastChecked: new Date().toISOString(),
        }));
      }
    };

    void load();
    const interval = setInterval(() => void load(), 6 * 60 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  return status;
}

/** DSC Certificate Status Component */
export default function DscCertificateStatus() {
  const status = useDscCertificateValidation();

  let expiryInfo = null;
  const daysUntilExpiry = status.daysUntilExpiry;

  if (typeof daysUntilExpiry === "number") {
    if (daysUntilExpiry < 0) {
      expiryInfo = (
        <div className="mt-2">
          <span className="text-sm font-medium text-danger-foreground">⚠️ Certificate EXPIRED</span>
        </div>
      );
    } else if (daysUntilExpiry < 30) {
      expiryInfo = (
        <div className="mt-2">
          <span className="text-sm font-medium text-warning-foreground">
            ⚠️ Expires in {daysUntilExpiry} days
          </span>
        </div>
      );
    } else {
      expiryInfo = (
        <div className="mt-2">
          <span className="text-sm font-medium text-success-foreground">
            ✅ Valid for {daysUntilExpiry} more days
          </span>
        </div>
      );
    }
  }

  const issuedTo = status.certSubject ?? status.vendor;

  return (
    <div className="p-4 bg-surface rounded-lg shadow-sm border border-line">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium text-muted">DSC Signing Provider</span>
          <span
            className={`text-xs font-bold px-2 py-0.5 rounded ${
              status.isConfigured ? "bg-success/12 text-success-foreground" : "bg-surface-2 text-muted"
            }`}
          >
            {status.isConfigured ? "Active" : "Fallback (Mock)"}
          </span>
          {!status.isValid && (
            <span className="text-xs font-bold px-2 py-0.5 rounded bg-danger/12 text-danger-foreground">
              Invalid
            </span>
          )}
        </div>
        <span className="text-xs text-muted">{status.lastChecked}</span>
      </div>

      <div className="mt-2 text-xs text-muted">
        <div>Provider: {status.vendor}</div>
        <div>Issued to: {issuedTo}</div>
        {status.issuer && <div>Issuing authority: {status.issuer}</div>}
        {status.certSerial && <div>Serial: {status.certSerial}</div>}
        {status.validFrom && <div>Valid from: {status.validFrom}</div>}
        {status.certExpiry && <div>Valid until: {status.certExpiry}</div>}
        {status.keyUsage && <div>Key usage: {status.keyUsage}</div>}
        {status.fingerprint && <div>Fingerprint: {status.fingerprint}</div>}
      </div>

      {status.error && <div className="mt-2 text-sm text-danger-foreground">{status.error}</div>}

      {expiryInfo}

      {status.isRevoked && (
        <div className="mt-2 text-sm text-danger-foreground">⚠️ Certificate has been revoked</div>
      )}

      {!status.revocationChecked && status.isConfigured && (
        <div className="mt-2 text-xs text-muted">
          Revocation status not checked; verify CRL/OCSP with the CA before filing.
        </div>
      )}

      {status.warnings && status.warnings.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-warning-foreground">
          {status.warnings.map((warning) => (
            <li key={warning}>• {warning}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Sign-off Button DSC Integration */
export function useSignOffButtonProps(_props: {
  engagementId: string;
  versionId: string;
  to: string;
  role: string;
  ctx: unknown;
}) {
  const [signingReady, setSigningReady] = useState<boolean>(false);
  const [providerInfo, setProviderInfo] = useState<{ vendor: string; configured: boolean }>({
    vendor: "Mock Signing Provider",
    configured: false,
  });

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const data = await fetchDscStatus();
        if (cancelled) return;
        setProviderInfo({
          vendor: data.isConfigured ? data.vendor : "Mock Signing Provider",
          configured: data.isConfigured,
        });
      } catch {
        if (!cancelled) {
          setProviderInfo({ vendor: "Mock Signing Provider", configured: false });
        }
      } finally {
        if (!cancelled) setSigningReady(true);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return { signingReady, providerInfo };
}
