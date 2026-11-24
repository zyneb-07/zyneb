// tenancy-audit: global-operator — this module resolves the caller's explicit
// organization/membership before (or outside) withTenantContext(), so there is
// no tenant GUC to set yet. Every query is keyed by an authenticated
// organizationId or an explicit row id; it never performs a tenant-wildcard scan.

/**
 * Approval Workflow & Digital Signature Architecture
 *
 * State machine for deliverable sign-off: DRAFT → IN_REVIEW → REVIEWED → SIGNED_OFF → ISSUED
 * Each transition enforces role checks (MANAGER, PARTNER, AUDITOR).
 * Version control: every sign-off references the exact document version.
 * Pluggable signing providers for certificate-based DSC integrations.
 * Tamper-evident audit trail via the existing audit-chain module.
 */

import crypto from "crypto";

import { ApiError, requireAuth } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";

// ---------------------------------------------------------------------------
// Role constants
// ---------------------------------------------------------------------------

export type PracticeRole = "MANAGER" | "PARTNER" | "REVIEWER" | "SENIOR" | "AUDITOR" | "STAFF";

export const ROLE_HIERARCHY: Record<PracticeRole, number> = {
  STAFF: 1,
  REVIEWER: 2,
  MANAGER: 3,
  SENIOR: 4,
  PARTNER: 5,
  AUDITOR: 6,
};

// ---------------------------------------------------------------------------
// Workflow state machine
// ---------------------------------------------------------------------------

export type SignoffStep = "DRAFT" | "IN_REVIEW" | "REVIEWED" | "SIGNED_OFF" | "ISSUED";

export type DeliverableStatus = "DRAFT" | "IN_REVIEW" | "REVIEWED" | "SIGNED_OFF" | "ISSUED";

export interface TransitionRules {
  from: SignoffStep;
  to: SignoffStep;
  allowedRoles: PracticeRole[];
  requiredDocumentState?: DeliverableStatus;
}

export const TRANSITIONS: TransitionRules[] = [
  { from: "DRAFT", to: "IN_REVIEW", allowedRoles: ["MANAGER", "SENIOR"] },
  { from: "IN_REVIEW", to: "REVIEWED", allowedRoles: ["REVIEWER", "MANAGER", "SENIOR"] },
  { from: "REVIEWED", to: "SIGNED_OFF", allowedRoles: ["PARTNER", "AUDITOR"] },
  { from: "SIGNED_OFF", to: "ISSUED", allowedRoles: ["PARTNER", "AUDITOR"] },
];

/** Human-readable labels for each workflow step. */
export const SIGNOFF_STEP_LABELS: Record<SignoffStep, string> = {
  DRAFT: "Draft",
  IN_REVIEW: "In Review",
  REVIEWED: "Reviewed",
  SIGNED_OFF: "Signed Off",
  ISSUED: "Issued",
};

// ---------------------------------------------------------------------------
// Digital Signature Architecture (pluggable providers)
// ---------------------------------------------------------------------------

/** Signing provider metadata. */
export interface ProviderMetadata {
  name: string;
  version?: string;
  supportsCertificateBased: boolean;
  supportsTimestamp: boolean;
  maxFileSize?: number;
}

/** Signing metadata returned after a successful sign. */
export interface SigningMetadata {
  signatureHash: string;
  certSerial?: string;
  timestamp?: string;
  vendor: string;
  signedAt: string;
}

/** Signing provider interface. */
export interface SigningProvider {
  /** Sign a document (PDF or other format). */
  signDocument(
    documentBase64: string,
    gstin: string,
    options?: { timestamp?: boolean; reason?: string },
  ): Promise<{ signedPdfBase64: string; metadata: SigningMetadata }>;

  /** Verify a signed document. */
  verifySignature(signedDocumentBase64: string, originalHash: string): Promise<{ valid: boolean; errors: string[] }>;

  /** Get provider metadata. */
  getMetadata(): ProviderMetadata;

  /** True when the provider can reach a real signing service. */
  isConfigured(): boolean;
}

/** Mock signing provider for development/sandbox use. */
export class MockSigningProvider implements SigningProvider {
  async signDocument(
    documentBase64: string,
    _gstin: string,
    _options?: { timestamp?: boolean; reason?: string },
  ): Promise<{ signedPdfBase64: string; metadata: SigningMetadata }> {
    const hash = crypto.createHash("sha256").update(documentBase64).digest("hex");

    const metadata: SigningMetadata = {
      signatureHash: hash,
      certSerial: "MOCK-CERT-001",
      timestamp: new Date().toISOString(),
      vendor: "mock",
      signedAt: new Date().toISOString(),
    };

    return { signedPdfBase64: documentBase64, metadata };
  }

  async verifySignature(
    signedDocumentBase64: string,
    originalHash: string,
  ): Promise<{ valid: boolean; errors: string[] }> {
    const computed = crypto.createHash("sha256").update(signedDocumentBase64).digest("hex");
    const valid = computed === originalHash;
    return {
      valid,
      errors: valid ? [] : ["Hash mismatch — document may have been altered."],
    };
  }

  getMetadata(): ProviderMetadata {
    return {
      name: "Mock Signing Provider",
      supportsCertificateBased: false,
      supportsTimestamp: true,
    };
  }

  isConfigured(): boolean {
    return false;
  }
}

/** Real DSC Signing Provider integration. */
export class DscSigningProvider implements SigningProvider {
  private readonly signingUrl: string;
  private readonly signingToken: string;
  private readonly signingUser: string;
  private readonly configured: boolean;

  constructor() {
    this.signingUrl = process.env.FILING_SIGNING_URL || "";
    this.signingToken = process.env.FILING_SIGNING_TOKEN || "";
    this.signingUser = process.env.FILING_SIGNING_USER || "";
    // Graceful degradation: configured only if all 3 vars are present.
    this.configured = !!(this.signingUrl && this.signingToken && this.signingUser);
  }

  isConfigured(): boolean {
    return this.configured;
  }

  async signDocument(
    documentBase64: string,
    gstin: string,
    options?: { timestamp?: boolean; reason?: string },
  ): Promise<{ signedPdfBase64: string; metadata: SigningMetadata }> {
    if (!this.isConfigured()) {
      return new MockSigningProvider().signDocument(documentBase64, gstin, options);
    }

    const documentHash = crypto.createHash("sha256").update(documentBase64).digest("hex");

    const response = await fetch(this.signingUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.signingToken}`,
        "X-Signing-User": this.signingUser,
      },
      body: JSON.stringify({
        documentHash,
        gstin,
        timestamp: options?.timestamp ?? true,
        reason: options?.reason,
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`DSC signing failed: ${response.status} ${errorBody}`);
    }

    const result = await response.json();
    const signedDocBase64: string = result.signedPdfBase64 || documentBase64;

    const verification = await this.verifySignature(signedDocBase64, documentHash);
    if (!verification.valid) {
      throw new Error("DSC signing integrity verification failed");
    }

    const metadata: SigningMetadata = {
      signatureHash: result.signatureHash || documentHash,
      certSerial: result.certificateSerial,
      timestamp: result.timestamp || new Date().toISOString(),
      vendor: result.vendor || "unknown",
      signedAt: new Date().toISOString(),
    };

    return { signedPdfBase64: signedDocBase64, metadata };
  }

  async verifySignature(
    signedDocumentBase64: string,
    originalHash: string,
  ): Promise<{ valid: boolean; errors: string[] }> {
    const errors: string[] = [];

    if (!this.isConfigured()) {
      errors.push("DSC signing not configured — cannot verify without provider endpoint");
      return { valid: false, errors };
    }

    const computedHash = crypto.createHash("sha256").update(signedDocumentBase64).digest("hex");
    if (computedHash !== originalHash) {
      errors.push("Hash mismatch — document may have been altered after signing");
    }

    try {
      const response = await fetch(`${this.signingUrl}/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.signingToken}`,
          "X-Signing-User": this.signingUser,
        },
        body: JSON.stringify({ signedDocumentBase64, originalHash }),
      });

      if (!response.ok) {
        errors.push(`DSC verification endpoint failed: ${response.status}`);
        return { valid: false, errors };
      }

      const result = await response.json();

      if (result.valid === false) {
        if (result.error) errors.push(result.error);
        errors.push("DSC signature verification failed — certificate validation error");
      }
      if (result.certExpiry && new Date(result.certExpiry) < new Date()) {
        errors.push("DSC certificate has expired");
      }
      if (result.certRevocationStatus === "REVOKED") {
        errors.push("DSC certificate has been revoked");
      }
    } catch (err: any) {
      errors.push(`DSC verification request failed: ${err.message}`);
    }

    return { valid: errors.length === 0, errors };
  }

  getMetadata(): ProviderMetadata {
    return {
      name: "DSC Signing Provider",
      supportsCertificateBased: true,
      supportsTimestamp: true,
    };
  }
}

/**
 * Pick the signing provider from the environment.
 * Returns DscSigningProvider when FILING_SIGNING_URL/TOKEN/USER are all set,
 * otherwise MockSigningProvider for development/sandbox use.
 */
export function getSigningProvider(): SigningProvider {
  const hasDscConfig = !!(
    process.env.FILING_SIGNING_URL &&
    process.env.FILING_SIGNING_TOKEN &&
    process.env.FILING_SIGNING_USER
  );
  return hasDscConfig ? new DscSigningProvider() : new MockSigningProvider();
}

// ---------------------------------------------------------------------------
// Workflow helpers
// ---------------------------------------------------------------------------

/** The workflow step a stored deliverable status represents. */
export function currentStep(status: DeliverableStatus): SignoffStep {
  return status;
}

/** Whether `role` may move a deliverable from `from` to `to`. */
export function canTransition(
  from: SignoffStep,
  to: SignoffStep,
  role: PracticeRole,
): { allowed: boolean; reason?: string } {
  const rule = TRANSITIONS.find((t) => t.from === from && t.to === to);
  if (!rule) {
    return { allowed: false, reason: `No transition from ${from} to ${to}.` };
  }
  if (!rule.allowedRoles.includes(role)) {
    return {
      allowed: false,
      reason: `Role ${role} cannot move a deliverable from ${from} to ${to}.`,
    };
  }
  return { allowed: true };
}

/** The steps `role` may move to from `current`. */
export function allowedNextSteps(current: SignoffStep, role: PracticeRole): SignoffStep[] {
  return TRANSITIONS.filter((t) => t.from === current && t.allowedRoles.includes(role)).map((t) => t.to);
}

/** Whether `role` is allowed to sign off a deliverable at all. */
export function canSignOff(role: PracticeRole): boolean {
  return TRANSITIONS.some((t) => t.to === "SIGNED_OFF" && t.allowedRoles.includes(role));
}

// ---------------------------------------------------------------------------
// Signing + transition persistence
// ---------------------------------------------------------------------------

/**
 * Sign a deliverable version and record the provider's metadata.
 *
 * The signing metadata is appended as a `SIGN_OFF` row on
 * EngagementDeliverableSignOff (the append-only sign-off ledger), with the
 * provider details carried in its JSON `note`. Nothing about a private key or
 * password is persisted.
 */
async function performSignOff(
  organizationId: string,
  engagementId: string,
  versionRow: { id: string; content: string; status: string },
  actorId: string,
  role: PracticeRole,
  note?: string,
): Promise<SigningMetadata | null> {
  let content: { fileBase64?: string } | null = null;
  try {
    content = versionRow.content ? JSON.parse(versionRow.content) : null;
  } catch {
    content = null;
  }

  const provider = getSigningProvider();
  let metadata: SigningMetadata | null = null;

  if (content?.fileBase64) {
    const engagement = await prisma.engagement.findUnique({
      where: { id: engagementId },
      select: { gstin: true },
    });

    const signed = await provider.signDocument(content.fileBase64, engagement?.gstin ?? "", {
      timestamp: true,
      reason: "deliverable sign-off",
    });
    metadata = signed.metadata;
  }

  await prisma.engagementDeliverableSignOff.create({
    data: {
      organizationId,
      engagementId,
      versionId: versionRow.id,
      step: "SIGN_OFF",
      role,
      performedById: actorId,
      note: JSON.stringify({ ...(metadata ?? {}), note: note ?? null }),
    },
  });

  return metadata;
}

/** Parse the signing metadata recorded on a sign-off row. */
export function parseSigningMetadata(note: string | null): SigningMetadata | null {
  if (!note) return null;
  try {
    const parsed = JSON.parse(note) as Partial<SigningMetadata>;
    if (!parsed || typeof parsed !== "object" || !parsed.vendor) return null;
    return parsed as SigningMetadata;
  } catch {
    return null;
  }
}

/**
 * Move a deliverable version to the next workflow step.
 * Enforces the role matrix, stamps the version, and records the sign-off row.
 */
async function transitionDeliverable(
  engagementId: string,
  versionId: string,
  to: SignoffStep,
  note?: string,
  ctxInput?: { user: { id: string }; organizationRole: string | null },
): Promise<{ step: SignoffStep; status: DeliverableStatus; signedOffBy: string; performedAt: string }> {
  const ctx = ctxInput ?? (await requireAuth());

  const version = await prisma.engagementDeliverableVersion.findFirst({
    where: { id: versionId, engagementId },
    select: { id: true, status: true, content: true, organizationId: true },
  });
  if (!version) {
    throw new ApiError(404, "NOT_FOUND", "Deliverable version not found.");
  }

  const role = (ctx.organizationRole ?? "STAFF").toUpperCase() as PracticeRole;
  const from = currentStep(version.status as DeliverableStatus);

  const allowed = canTransition(from, to, role);
  if (!allowed.allowed) {
    throw new ApiError(403, "FORBIDDEN", allowed.reason ?? "Transition not allowed.");
  }

  const now = new Date();

  await prisma.engagementDeliverableVersion.update({
    where: { id: version.id },
    data: {
      status: to,
      ...(to === "SIGNED_OFF" ? { signedOffById: ctx.user.id, signedOffAt: now, signOffRole: role } : {}),
      ...(to === "ISSUED" ? { issuedById: ctx.user.id, issuedAt: now } : {}),
      ...(to === "REVIEWED" ? { reviewedById: ctx.user.id, reviewedAt: now } : {}),
    },
  });

  if (to === "SIGNED_OFF") {
    await performSignOff(version.organizationId, engagementId, version, ctx.user.id, role, note);
  } else {
    await prisma.engagementDeliverableSignOff.create({
      data: {
        organizationId: version.organizationId,
        engagementId,
        versionId: version.id,
        step: to === "REVIEWED" ? "REVIEW" : to === "ISSUED" ? "ISSUANCE" : "APPROVAL",
        role,
        performedById: ctx.user.id,
        note: note ?? null,
      },
    });
  }

  return { step: to, status: to, signedOffBy: ctx.user.id, performedAt: now.toISOString() };
}

// ---------------------------------------------------------------------------
// Namespace object for API routes and pages
// ---------------------------------------------------------------------------

const signoffWorkflow = {
  SignoffStep: SIGNOFF_STEP_LABELS,
  DeliverableStatus: SIGNOFF_STEP_LABELS,
  TRANSITIONS,
  ROLE_HIERARCHY,
  currentStep,
  canTransition,
  allowedNextSteps,
  canSignOff,
  parseSigningMetadata,
  MockSigningProvider,
  DscSigningProvider,
  getSigningProvider,
  transitionDeliverable,
};

export default signoffWorkflow;
