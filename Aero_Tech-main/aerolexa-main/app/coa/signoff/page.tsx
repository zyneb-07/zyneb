/**
 * DSC Sign-off Page - Sign deliverables with Digital Signature Certificates
 * Shows real-time DSC provider status and certificate validation info.
 *
 * Data is read through /api/signoff so this client component never imports the
 * Prisma client or the server-only auth guard into the browser bundle.
 */

"use client";

import { useSearchParams } from "next/navigation";
import { useState, useEffect } from "react";

import DscCertificateStatus from "@/components/dsc-certificate-status";
import type { DeliverableStatus, SignoffStep } from "@/lib/server/signoff-workflow";

const STEP_LABELS: Record<SignoffStep, string> = {
  DRAFT: "Draft",
  IN_REVIEW: "In Review",
  REVIEWED: "Reviewed",
  SIGNED_OFF: "Signed Off",
  ISSUED: "Issued",
};

type SigningMetadataView = {
  vendor: string;
  signatureHash: string;
  certSerial?: string;
  signedAt?: string;
};

export default function SignOffPage() {
  const sp = useSearchParams();
  const engagementId = sp.get("engagementId") || "";
  const versionId = sp.get("versionId") || "";

  const [currentStatus, setCurrentStatus] = useState<SignoffStep | null>(null);
  const [allowedNextSteps, setAllowedNextSteps] = useState<SignoffStep[]>([]);
  const [versionStatus, setVersionStatus] = useState<DeliverableStatus>("DRAFT");
  const [providerInfo, setProviderInfo] = useState({ vendor: "Mock", configured: false });
  const [signingMetadata, setSigningMetadata] = useState<SigningMetadataView>({
    vendor: "Mock",
    signatureHash: "",
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const response = await fetch(
          `/api/signoff?engagementId=${encodeURIComponent(engagementId)}`,
        );
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Failed to load sign-off state");
        }

        setCurrentStatus((data.currentStep as SignoffStep | null) ?? null);
        setAllowedNextSteps((data.allowedNextSteps as SignoffStep[]) ?? []);
        if (data.currentStatus) {
          setVersionStatus(data.currentStatus as DeliverableStatus);
        }
        if (data.signingMetadata) {
          setSigningMetadata({
            vendor: data.signingMetadata.vendor ?? "Mock",
            signatureHash: data.signingMetadata.signatureHash ?? "",
            certSerial: data.signingMetadata.certSerial,
            signedAt: data.signingMetadata.signedAt,
          });
        }

        setProviderInfo({
          vendor: data.signingMetadata?.vendor ?? "Mock",
          configured: !!data.signingMetadata && data.signingMetadata.vendor !== "mock",
        });
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    if (engagementId) {
      void load();
    } else {
      setLoading(false);
    }
  }, [engagementId]);

  const handleTransition = async (to: SignoffStep) => {
    if (!engagementId || !versionId) {
      setError("Missing engagement or version ID");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/signoff`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ engagementId, versionId, to }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Sign-off transition failed");
      }

      setCurrentStatus(data.step as SignoffStep);
      setVersionStatus(data.status as DeliverableStatus);
      setAllowedNextSteps(
        (data.allowedNextSteps as SignoffStep[]) ?? [],
      );
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="max-w-7xl mx-auto py-12 px-4">
          <div className="text-center">
            <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500"></div>
            <p className="mt-4 text-lg text-gray-600">Loading sign-off workflow...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="max-w-7xl mx-auto py-12 px-4">
          <div className="bg-red-50 border-l-4 border-red-500 p-6 rounded-lg shadow">
            <h3 className="text-xl font-bold text-red-800 mb-2">Error</h3>
            <p className="text-red-600">{error}</p>
            <button
              onClick={() => window.history.back()}
              className="mt-4 inline-block bg-gray-200 text-gray-700 px-4 py-2 rounded hover:bg-gray-300"
            >
              Go Back
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white shadow border-b">
        <div className="max-w-7xl mx-auto px-4 py-6">
          <h1 className="text-2xl font-bold text-gray-900">DSC Sign-off</h1>
          <p className="text-gray-600">Engagement: {engagementId || "—"}</p>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto py-6 px-4">
        <div className="grid max-w-4xl mx-auto gap-6">
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-bold text-gray-900 mb-4">Sign Deliverable</h2>

            <DscCertificateStatus />

            <div className="mt-6 p-4 bg-gray-50 rounded-lg">
              <h3 className="font-medium text-gray-600 mb-2">Current Status</h3>
              <p className="text-lg font-bold text-gray-900">
                {currentStatus ? STEP_LABELS[currentStatus] : "—"}
              </p>
              <p className="text-sm text-gray-500">
                Last signed:{" "}
                {signingMetadata.signedAt
                  ? new Date(signingMetadata.signedAt).toLocaleDateString()
                  : "Never"}
              </p>
              <p className="text-sm text-gray-500">
                Signed by: {signingMetadata.vendor || "—"}
              </p>
            </div>

            {currentStatus && allowedNextSteps.length > 0 && (
              <div className="mt-4">
                <h4 className="font-medium text-gray-600 mb-2">Allowed Next Steps</h4>
                <div className="grid grid-cols-2 gap-2">
                  {allowedNextSteps.map((step) => (
                    <button
                      key={step}
                      onClick={() => handleTransition(step)}
                      className="text-sm px-3 py-1 rounded bg-blue-50 text-blue-600 hover:bg-blue-100"
                    >
                      {STEP_LABELS[step]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {currentStatus && (
              <form className="mt-6 pt-6 border-t">
                <div className="mb-4">
                  <label className="block text-sm text-gray-600 mb-1">Transition to:</label>
                  <select
                    onChange={(e) => {
                      const step = e.target.value as SignoffStep;
                      if (step && allowedNextSteps.includes(step)) {
                        void handleTransition(step);
                      }
                    }}
                    className="w-full px-4 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500"
                  >
                    <option value="">Select next step...</option>
                    {allowedNextSteps.map((step) => (
                      <option key={step} value={step}>
                        {STEP_LABELS[step]}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={allowedNextSteps.length === 0}
                  className="w-full bg-blue-600 text-white font-medium py-2.5 rounded transition-colors hover:bg-blue-700 disabled:opacity-50"
                >
                  Proceed with Sign-off
                </button>
              </form>
            )}
          </div>

          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-bold text-gray-900 mb-4">Signing Information</h2>

            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <p className="text-sm text-gray-500">Status</p>
                <p className="font-medium">{STEP_LABELS[versionStatus]}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Provider</p>
                <p className="font-medium">
                  {providerInfo.configured ? providerInfo.vendor : "Mock (fallback)"}
                </p>
              </div>
            </div>

            <p className="text-sm text-gray-500">Signature Details</p>
            <div className="bg-gray-50 rounded-lg p-3 mb-4">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="font-bold">Vendor:</span> {signingMetadata.vendor}
                </div>
                <div>
                  <span className="font-bold">Cert Serial:</span>{" "}
                  {signingMetadata.certSerial || "—"}
                </div>
                <div>
                  <span className="font-bold">Signature Hash:</span>{" "}
                  {signingMetadata.signatureHash
                    ? signingMetadata.signatureHash.substring(0, 16) + "..."
                    : "—"}
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="bg-white border-t pt-6">
        <div className="max-w-7xl mx-auto px-4 py-8">
          <p className="text-center text-gray-500 text-sm">
            Ledgerly DSC Sign-off &copy; {new Date().getFullYear()}
          </p>
        </div>
      </footer>
    </div>
  );
}
