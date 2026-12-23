/** OCR-01: Add an opt-in server OCR pipeline behind a vendor-neutral adapter.
 *
 * Define an OcrProvider port (extract(buffer, mime, options) → pages[] with text,
 * blocks, confidence). Implement at least one adapter behind env configuration;
 * do not hard-code a vendor. Add pre-processing (rotation, deskew, DPI), page limits,
 * file-size limits and timeouts. Persist raw OCR text, page count, provider, model/version,
 * language and confidence; never overwrite the original file. Gate the feature by tenant
 * consent and env. When disabled, keep the current 422 with the same actionable message.
 * Do not send documents to a provider without a recorded consent decision.
 *
 * Acceptance criteria (refer to OCR-01 spec):
 *   - OCR is off by default and requires explicit tenant consent.
 *   - The provider is replaceable through one adapter.
 *   - Original files are preserved; OCR output is separate and provenance-stamped.
 *   - Disabled OCR preserves the current honest 422.
 *   - Limits prevent resource exhaustion.
 *   - No document is sent externally without an auditable consent record.
 */

import { z } from "zod";

import type { PrismaClient } from "@/generated/prisma/client";

// ============================================================
// OCR provider result types
// ============================================================

/** OCR page result with extracted text and layout blocks. */
export interface OcrPage {
  page: number;
  text: string;
  blocks: OcrBlock[];
  confidence: number;
}

/** OCR block with position information. */
export interface OcrBlock {
  text: string;
  bbox: [number, number, number, number]; // x, y, width, height
  type: "text" | "table" | "header" | "footer";
  confidence: number;
}

/** OCR options for preprocessing and limits. */
export interface OcrOptions {
  dpi?: number;
  maxPages?: number;
  maxFileSize?: number;
  timeoutMs?: number;
  rotation?: number;
  deskew?: boolean;
}

/** OCR provider port interface. */
export interface OcrProvider {
  extract(
    buffer: Buffer,
    mime: string,
    options: OcrOptions
  ): Promise<{
    pages: OcrPage[];
    overallConfidence: number;
    provider: string;
    modelVersion: string;
    language: string;
    hasText: boolean;
  }>;
}

/** No-Op OCR provider: used when OCR is disabled. */
export class NoOpOcrProvider implements OcrProvider {
  async extract(
    _buffer: Buffer,
    _mime: string,
    _options: OcrOptions
  ): Promise<{
    pages: [];
    overallConfidence: number;
    provider: string;
    modelVersion: string;
    language: string;
    hasText: boolean;
  }> {
    return {
      pages: [],
      overallConfidence: 0,
      provider: "noop",
      modelVersion: "disabled",
      language: "",
      hasText: false,
    };
  }
}

// ============================================================
// OCR consent types
// ============================================================

/** Tenant-level OCR/AI consent record. */
export interface OcrConsent {
  tenantId: string;
  enabled: boolean;
  provider: string;
  purpose: string;
  dataCategories: string[];
  retentionDays: number;
  allowCrossBorder: boolean;
  givenAt: string;
  obtainedBy: string;
  expiresAt?: string;
  revoked: boolean;
  revokedAt?: string;
  revocationReason?: string;
}

/** Create OCR consent record. */
export function createOcrConsent(
  tenantId: string,
  enabled: boolean,
  provider: string,
  purpose: string,
  dataCategories: string[],
  retentionDays: number,
  allowCrossBorder: boolean,
  obtainedBy: string
): OcrConsent {
  const now = new Date().toISOString();
  return {
    tenantId,
    enabled,
    provider: enabled ? provider : "noop",
    purpose,
    dataCategories,
    retentionDays,
    allowCrossBorder,
    givenAt: now,
    obtainedBy,
    revoked: false,
  };
}

/** Check if OCR consent is active. */
export function isOcrConsentActive(consent: OcrConsent): boolean {
  if (!consent.enabled || consent.revoked) return false;
  if (consent.expiresAt && new Date() > new Date(consent.expiresAt)) return false;
  return true;
}

/** Revoke OCR consent. */
export function revokeOcrConsent(
  consent: OcrConsent,
  revokedBy: string,
  reason?: string
): OcrConsent {
  const now = new Date().toISOString();
  return {
    ...consent,
    revoked: true,
    revokedAt: now,
    revocationReason: reason,
  };
}

// ============================================================
// Provider registry
// ============================================================

/** OCR provider registry entry. */
export interface OcrProviderRegistryEntry {
  name: string;
  description: string;
  defaultModelVersion: string;
  supportedMimeTypes: string[];
  requiresConsent: boolean;
  envVars: Record<string, string>;
  docsUrl?: string;
}

/** Default OCR provider registry. */
export const OcrProviderRegistry: Record<string, OcrProviderRegistryEntry> = {
  tesseract: {
    name: "Tesseract (local)",
    description: "Self-hosted Tesseract OCR engine, no external data sent.",
    defaultModelVersion: "4.0.0",
    supportedMimeTypes: ["image/jpeg", "image/png", "application/pdf"],
    requiresConsent: false,
    envVars: {},
  },
  aws: {
    name: "AWS Textract",
    description: "AWS Textract OCR service.",
    defaultModelVersion: "2024-01-01",
    supportedMimeTypes: ["image/jpeg", "image/png", "application/pdf"],
    requiresConsent: true,
    envVars: {
      AWS_ACCESS_KEY_ID: "",
      AWS_SECRET_ACCESS_KEY: "",
      AWS_REGION: "us-east-1",
    },
  },
  google: {
    name: "Google Document AI",
    description: "Google Document AI OCR service.",
    defaultModelVersion: "2024-01-01",
    supportedMimeTypes: ["image/jpeg", "image/png", "application/pdf"],
    requiresConsent: true,
    envVars: {
      GOOGLE_APPLICATION_CREDENTIALS: "",
    },
  },
};

/** Get default provider. */
export function getDefaultProvider(): OcrProviderRegistryEntry {
  const entry = OcrProviderRegistry.tesseract;
  if (!entry) throw new Error("Default OCR provider registry entry is missing.");
  return entry;
}

/** Check if provider requires consent. */
export function providerRequiresConsent(providerName: string): boolean {
  return !!OcrProviderRegistry[providerName]?.requiresConsent;
}

// ============================================================
// Export types and functions
// ============================================================



