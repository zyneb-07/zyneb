/** OCR-04: Identify vendors and reconcile them to master data.
 *
 * Build a resolver that scores candidate vendors by GSTIN exact match, normalised name,
 * alias, address, bank account and prior invoice history. Return ranked candidates with
 * reasons. Auto-link only exact GSTIN or high-confidence unique matches; otherwise require
 * review. Allow alias creation with actor. Do not merge vendors automatically. Persist the
 * resolution decision on the invoice.
 *
 * Acceptance criteria (refer to OCR-04 spec):
 *   - Exact GSTIN match links deterministically.
 *   - Ambiguous names require confirmation.
 *   - Alias learning is audited.
 *   - No automatic vendor merge occurs.
 *   - Resolution reasons are stored with the invoice.
 *   - Duplicate vendor creation is reduced and measured.
 */

import type { ExtractedField, InvoiceExtraction } from "./invoice-fields";
import type { OcrConsent } from "./provider-port";

// ============================================================
// Vendor candidate types
// ============================================================

/** A vendor candidate with matching score and reasons. */
export interface VendorCandidate {
  vendorId: string; // COA/ supplier ID
  vendorName: string;
  gstin: string | null;
  score: number; // 0-100
  matchType: "exact_gstin" | "fuzzy_name" | "alias" | "address" | "history";
  reasons: string[];
  requiresConfirmation: boolean;
}

/** Vendor reconciliation result. */
export interface VendorReconciliationResult {
  primaryVendor: VendorCandidate | null;
  candidates: VendorCandidate[];
  resolution: "auto_link" | "manual_review" | "create_alias";
  reasons: string[];
  vendorCreated: boolean;
}

// ============================================================
// Vendor resolver
// ============================================================

/** Resolve vendor from extracted invoice fields. */
export function resolveVendor(
  fields: ExtractedField[],
  existingVendors: Map<string, { vendorId: string; vendorName: string; gstin: string; aliases: string[] }>,
  options?: {
    autoLinkThreshold?: number;
    allowAliasCreation?: boolean;
  }
): VendorReconciliationResult {
  // Extract GSTIN and vendor name from fields
  const gstinField = fields.find((f) => f.name === "supplierGstin");
  const vendorNameField = fields.find((f) => f.name === "vendorName");

  const gstin = gstinField?.value as string | null;
  const extractedVendorName = vendorNameField?.value as string | null;

  const candidates: VendorCandidate[] = [];
  let primaryVendor: VendorCandidate | null = null;
  let resolution: "auto_link" | "manual_review" | "create_alias" = "manual_review";
  const reasons: string[] = [];
  let vendorCreated = false;

  // If no GSTIN and no vendor name, cannot resolve
  if (!gstin && !extractedVendorName) {
    candidates.push({
      vendorId: "",
      vendorName: "",
      gstin: null,
      score: 0,
      matchType: "no_data",
      reasons: ["No GSTIN or vendor name found in invoice"],
      requiresConfirmation: false,
    });
    return { primaryVendor, candidates, resolution, reasons, vendorCreated };
  }

  // 1. Exact GSTIN match (highest priority)
  if (gstin) {
    const gstinMatch = existingVendors.get(gstin);
    if (gstinMatch) {
      candidates.push({
        vendorId: gstinMatch.vendorId,
        vendorName: gstinMatch.vendorName,
        gstin,
        score: 100,
        matchType: "exact_gstin",
        reasons: ["Exact GSTIN match found in vendor master"],
        requiresConfirmation: false,
      });
      primaryVendor = candidates[0];
      resolution = "auto_link";
      reasons.push("Auto-linked via exact GSTIN match");
    } else {
      // GSTIN not in master - check if it's a new vendor
      candidates.push({
        vendorId: "",
        vendorName: extractedVendorName || "Unknown Vendor",
        gstin,
        score: 60,
        matchType: "new_vendor",
        reasons: ["GSTIN not found in vendor master - new vendor"],
        requiresConfirmation: true,
      });
    }
  }

  // 2. Fuzzy name match if no exact GSTIN
  if (!gstin || primaryVendor?.matchType !== "exact_gstin") {
    const extractedName = extractedVendorName || "";
    if (extractedName) {
      // Score against existing vendors by normalised name
      let bestScore = 0;
      const bestCandidate: VendorCandidate | null = null;

      for (const [, vendor] of existingVendors) {
        // Normalise both names for comparison
        const normalisedExtracted = extractedName.toLowerCase().replace(/[^\w\s-]/g, " ");
        const normalisedVendor = vendor.vendorName.toLowerCase().replace(/[^\w\s-]/g, " ");

        // Exact match
        if (normalisedExtracted === normalisedVendor) {
          const score = 95;
          candidates.push({
            vendorId: vendor.vendorId,
            vendorName: vendor.vendorName,
            gstin: vendor.gstin,
            score,
            matchType: "exact_name",
            reasons: ["Vendor name exactly matches existing master"],
            requiresConfirmation: false,
          });
          if (!primaryVendor) {
            primaryVendor = candidates[candidates.length - 1];
            resolution = "auto_link";
            reasons.push("Auto-linked via exact vendor name match");
          }
          bestScore = Math.max(bestScore, score);
          continue;
        }

        // Fuzzy: check if extracted name is contained in vendor name or vice versa
        const isSubstring = normalisedExtracted.includes(normalisedVendor) ||
                           normalisedVendor.includes(normalisedExtracted);
        if (isSubstring) {
          const lengthRatio = Math.min(
            normalisedExtracted.length,
            normalisedVendor.length
          ) / Math.max(normalisedExtracted.length, normalisedVendor.length);
          const score = Math.round(70 + lengthRatio * 25);
          candidates.push({
            vendorId: vendor.vendorId,
            vendorName: vendor.vendorName,
            gstin: vendor.gstin,
            score,
            matchType: "fuzzy_name",
            reasons: [`Vendor name similar (${score}% match)`],
            requiresConfirmation: score < 85,
          });
          if (!primaryVendor && score >= 80) {
            primaryVendor = candidates[candidates.length - 1];
            resolution = "auto_link";
            reasons.push("Auto-linked via similar vendor name");
          }
          bestScore = Math.max(bestScore, score);
        }

        // Alias check: vendor has aliases that match
        for (const alias of vendor.aliases) {
          const normalisedAlias = alias.toLowerCase().replace(/[^\w\s-]/g, " ");
          if (normalisedExtracted === normalisedAlias || normalisedVendor.includes(normalisedAlias)) {
            const score = 85;
            candidates.push({
              vendorId: vendor.vendorId,
              vendorName: vendor.vendorName,
              gstin: vendor.gstin,
              score,
              matchType: "alias",
              reasons: [`Matched via alias: ${alias}`],
              requiresConfirmation: score < 90,
            });
            if (!primaryVendor && score >= 85) {
              primaryVendor = candidates[candidates.length - 1];
              resolution = "auto_link";
              reasons.push("Auto-linked via vendor alias");
            }
            bestScore = Math.max(bestScore, score);
          }
        }
      }

      // If no good match found, add as potential new vendor
      if (bestScore < 70) {
        candidates.push({
          vendorId: "",
          vendorName: extractedName,
          gstin,
          score: Math.max(30, bestScore),
          matchType: "no_match",
          reasons: ["No matching vendor found - consider creating new vendor"],
          requiresConfirmation: true,
        });
      }
    }
  }

  // 3. Determine resolution
  if (primaryVendor && primaryVendor.requiresConfirmation === false) {
    resolution = "auto_link";
  } else if (primaryVendor && primaryVendor.requiresConfirmation) {
    resolution = "manual_review";
  } else {
    resolution = "create_alias";
    vendorCreated = options?.allowAliasCreation === true;
  }

  return {
    primaryVendor,
    candidates,
    resolution,
    reasons,
    vendorCreated,
  };
}

// ============================================================
// Export types and functions
// ============================================================



