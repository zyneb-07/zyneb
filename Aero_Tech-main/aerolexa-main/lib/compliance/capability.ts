import { z } from "zod";

/**
 * Capability truth for a compliance response.
 *
 * `status` says how the capability is sold/operated. `simulated` and
 * `referenceKind` say what actually produced this result. The two are separate
 * on purpose: a beta reconciliation is not simulated, and an e-invoice with an
 * internal SHA-256 reference must never be presented as a GSTN-issued IRN.
 */
export const CAPABILITY_STATUSES = ["live", "beta", "simulation", "internal"] as const;

export const capabilityMetaSchema = z
  .object({
    status: z.enum(CAPABILITY_STATUSES),
    provider: z.string().min(1),
    referenceKind: z.string().min(1),
    simulated: z.boolean(),
    reason: z.string().min(1),
  })
  .strict()
  .superRefine((meta, ctx) => {
    if (meta.status === "simulation" && !meta.simulated) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["simulated"],
        message: "a simulation capability must set simulated=true.",
      });
    }
    if (meta.referenceKind === "internal-sha256-reference" && !meta.simulated) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["simulated"],
        message: "an internal-sha256-reference is simulated and cannot claim a live result.",
      });
    }
  });

export type CapabilityMeta = z.infer<typeof capabilityMetaSchema>;

export const CAPABILITY_LABELS: Record<CapabilityMeta["status"], string> = {
  live: "Live",
  beta: "Beta",
  simulation: "Simulation",
  internal: "Internal",
};

export function capability(input: CapabilityMeta): CapabilityMeta {
  return capabilityMetaSchema.parse(input);
}

/** A safe default for a route whose provider truth has not been established. */
export function unknownCapability(reason: string): CapabilityMeta {
  return capability({
    status: "internal",
    provider: "unconfigured",
    referenceKind: "unknown",
    simulated: true,
    reason,
  });
}

/** Machine-readable summary for an e-invoice reference. */
export function eInvoiceCapability(referenceKind: string): CapabilityMeta {
  if (referenceKind === "internal-sha256-reference") {
    return capability({
      status: "simulation",
      provider: "internal-sha256",
      referenceKind,
      simulated: true,
      reason: "Generated an internal SHA-256 reference only; no IRP request was made and no GSTN IRN exists.",
    });
  }
  if (referenceKind === "simulated-irn") {
    return capability({
      status: "simulation",
      provider: "filing-simulator",
      referenceKind,
      simulated: true,
      reason: "Simulation provider produced an offline IRN; no request reached the GSTN IRP.",
    });
  }
  return capability({
    status: "live",
    provider: "irp",
    referenceKind,
    simulated: false,
    reason: "Issued by the configured IRP provider; verify the IRN and acknowledgement in the portal.",
  });
}

/** Reconciliation computes from workspace data; it never files a return. */
export function reconciliationCapability(): CapabilityMeta {
  return capability({
    status: "beta",
    provider: "ledgerly-reconciliation-engine",
    referenceKind: "calculated",
    simulated: false,
    reason:
      "Computed from the workspace books and GSTR-2B data. This is a reconciliation result, not a GSTN filing acknowledgement.",
  });
}

export function dscCapability(configured: boolean, revocationChecked: boolean): CapabilityMeta {
  return capability({
    status: configured ? "beta" : "internal",
    provider: configured ? "configured-dsc-provider" : "unconfigured",
    referenceKind: configured ? "dsc-status" : "dsc-status-unverified",
    simulated: !configured,
    reason: configured
      ? revocationChecked
        ? "Checked with the configured DSC provider. Portal acceptance still requires the filing receipt."
        : "Certificate details came from the configured provider, but revocation was not checked."
      : "No DSC provider is configured; certificate status is shown without a live revocation check.",
  });
}

export function filingCapability(stage?: string | null): CapabilityMeta {
  const acknowledged = stage === "acknowledged";
  return capability({
    status: "beta",
    provider: acknowledged ? "recorded-portal-acknowledgement" : "ledgerly-filing-workflow",
    referenceKind: acknowledged ? "portal-acknowledgement" : "filing-run",
    simulated: false,
    reason: acknowledged
      ? "The run records a portal acknowledgement (ARN/SRN). Verify the reference in the portal before treating it as final."
      : "This is filing workflow metadata. It is not a portal receipt until an acknowledgement reference is recorded.",
  });
}

export function proofVerificationCapability(): CapabilityMeta {
  return capability({
    status: "beta",
    provider: "ledgerly-proof-verifier",
    referenceKind: "proof-verification",
    simulated: false,
    reason:
      "Verifies the supplied proof bundle's hashes and shape. It cannot prove that a portal accepted a filing.",
  });
}

export function signatureCapability(vendor: string): CapabilityMeta {
  const mock = vendor.toLowerCase().includes("mock");
  return capability({
    status: mock ? "simulation" : "live",
    provider: vendor || "unknown",
    referenceKind: mock ? "mock-signature" : "dsc-signature",
    simulated: mock,
    reason: mock
      ? "The mock signing provider produced a local hash, not a CA-issued digital signature."
      : "Signed by the configured DSC provider; verify the certificate and signature independently.",
  });
}

export function auditExportCapability(): CapabilityMeta {
  return capability({
    status: "beta",
    provider: "ledgerly-signoff-ledger",
    referenceKind: "audit-export",
    simulated: false,
    reason:
      "Exported from the append-only sign-off ledger. The export is evidence of the recorded chain, not proof of portal acceptance.",
  });
}

export function payrollCapability(): CapabilityMeta {
  return capability({
    status: "beta",
    provider: "ledgerly-payroll-engine",
    referenceKind: "calculated",
    simulated: false,
    reason: "Calculated gross-to-net figures from the supplied payroll input; no statutory portal was contacted.",
  });
}

export function form16Capability(
  referenceKind: "generated-pdf" | "traces-certificate" = "generated-pdf",
): CapabilityMeta {
  if (referenceKind === "traces-certificate") {
    return capability({
      status: "live",
      provider: "traces-gateway",
      referenceKind: "traces-certificate",
      simulated: false,
      reason:
        "Issued by the configured TRACES gateway. Verify the receipt number on the TRACES portal.",
    });
  }
  return capability({
    status: "beta",
    provider: "ledgerly-form16-renderer",
    referenceKind: "generated-pdf",
    simulated: false,
    reason:
      "Generated a Form 16 working document; it is not a TRACES-issued certificate unless a TRACES receipt is attached.",
  });
}
