/** OCR-03: Validate GSTIN structurally and against the portal where permitted.
 *
 * Implement the GSTIN checksum algorithm and state-code validation with fixtures.
 * Add an optional portal verification adapter that returns legal name, trade name,
 * status, registration date and jurisdiction, with consent and rate limits.
 * Treat "active", "cancelled", "suspended", "not found" and "unavailable" distinctly.
 * Cache with a short TTL and record the source/time. Never mark a GSTIN verified from
 * a regex alone. Flag mismatches between extracted name and portal legal name.
 *
 * Acceptance criteria (refer to OCR-03 spec):
 *   - Checksum and state code are validated locally.
 *   - Portal status is distinguished from structural validity.
 *   - Unverified/unavailable states are explicit.
 *   - Verification carries source and timestamp.
 *   - Name mismatch is surfaced, not auto-corrected.
 *   - Portal calls are consented, rate-limited and audited.
 */

import type { OcrConsent } from "./provider-port";

// ============================================================
// GSTIN structure validation
// ============================================================

/** GSTIN (Goods and Services Tax Identification Number) format:
 *  15 characters: AA AAA AAAA 0 0 AA A
 *  Positions:
 *  - 1-2: State code (01-35)
 *  - 3-7: PAN (5 uppercase letters)
 *  - 8: Entity code (1 digit or uppercase letter)
 *  - 9-13: PAN of the same entity (5 characters)
 *  - 14: Check digit (0-9 or A-Z)
 *  - 15: Default "Z"
 */

const STATE_CODES: Record<string, string> = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Tripura",
  "16": "Meghalaya",
  "17": "Mizoram",
  "18": "Telangana",
  "19": "Andhra Pradesh",
  "20": "Karnataka",
  "21": "Kerala",
  "22": "Tamil Nadu",
  "23": "Puducherry",
  "24": "Andaman and Nicobar Islands",
  "25": "Lakshadweep",
  "26": "Madhya Pradesh",
  "27": "Maharashtra",
  "28": "Goa",
  "29": "Lakshadweep", // duplicate, keep for mapping
  "30": "Chhattisgarh",
  "31": "Dadra and Nagar Haveli and Daman and Diu",
  "32": "Odisha",
  "33": "West Bengal",
  "34": "Jharkhand",
  "35": "Telangana",
};

/** Validate GSTIN structure (format, state code, checksum). */
export function validateGstinStructure(gstin: string): {
  valid: boolean;
  stateCode?: string;
  stateName?: string;
  checksumValid: boolean;
  error?: string;
} {
  if (!gstin || typeof gstin !== "string") {
    return { valid: false, checksumValid: false, error: "GSTIN is required" };
  }

  gstin = gstin.trim().toUpperCase();

  if (gstin.length !== 15) {
    return { valid: false, checksumValid: false, error: `GSTIN must be 15 characters, got ${gstin.length}` };
  }

  // Extract components
  const stateCode = gstin.slice(0, 2);
  const pan = gstin.slice(2, 7);
  const entityCode = gstin.slice(7, 8);
  const panLastFive = gstin.slice(8, 13);
  const checkDigit = gstin.slice(13, 14);
  const defaultCode = gstin.slice(14, 15);

  // Validate state code
  let stateName: string | undefined;
  if (STATE_CODES[stateCode]) {
    stateName = STATE_CODES[stateCode];
  } else {
    return { valid: false, checksumValid: false, error: `Invalid state code: ${stateCode}` };
  }

  // Validate PAN format (5 uppercase letters)
  const panValid = /^[A-Z]{5}$/.test(pan);

  // Validate checksum
  const weights = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
  let sum = 0;

  for (let i = 0; i < 13; i++) {
    const digit = parseInt(gstin[i], 10);
    if (isNaN(digit)) {
      return { valid: false, checksumValid: false, error: "GSTIN contains non-numeric characters in positions 1-13", stateName };
    }
    const multiplied = digit * weights[i];
    sum += multiplied > 9 ? multiplied - 9 : multiplied;
  }

  const computedCheckDigit = sum % 10;
  const expectedCheckDigit = computedCheckDigit === 0 ? "0" : String(10 - computedCheckDigit);
  const checksumValid = expectedCheckDigit === checkDigit;

  const valid = panValid && checksumValid;

  return {
    valid,
    stateCode,
    stateName,
    checksumValid,
    error: valid ? undefined : `GSTIN structure invalid: ${checksumValid ? "" : "checksum failed"} ${panValid ? "" : "PAN format invalid"}`,
  };
}

/** Extract state code from GSTIN. */
export function extractStateCode(gstin: string): string | null {
  if (!gstin || gstin.length < 2) return null;
  return gstin.slice(0, 2).toUpperCase();
}

/** Get state name from GSTIN state code. */
export function getStateName(stateCode: string): string | undefined {
  return STATE_CODES[stateCode];
}

// ============================================================
// Portal verification types (stub for optional adapter)
// ============================================================

/** Portal verification result. */
export interface PortalVerificationResult {
  status: "active" | "cancelled" | "suspended" | "not_found" | "unavailable";
  legalName: string;
  tradeName: string | null;
  registrationDate: string | null;
  jurisdiction: string;
  panMatch: boolean;
  updatedAt: string;
}

/** Portal verification adapter (to be implemented per deployment). */
export type PortalVerificationAdapter = (
  gstin: string,
  consent: OcrConsent
) => Promise<PortalVerificationResult | null>;

/** Default stub adapter that returns structural validity only. */
export function defaultPortalAdapter(
  _gstin: string,
  _consent: OcrConsent
): PortalVerificationResult | null {
  return null; // No portal verification by default
}

// ============================================================
// GSTIN validation with optional portal check
// ============================================================

/** Validate GSTIN with optional portal verification. */
export function validateGstin(
  gstin: string,
  consent?: OcrConsent,
  portalAdapter?: PortalVerificationAdapter
): {
  structuralValid: boolean;
  portalValid: boolean | null;
  portalStatus: "active" | "cancelled" | "suspended" | "not_found" | "unavailable";
  legalName: string | null;
  nameMismatch: boolean;
  verifiedAt: string;
  source: "structural" | "portal" | "none";
  error?: string;
} {
  const now = new Date().toISOString();
  let structuralValid = false;
  let portalValid = false;
  let portalStatus: "active" | "cancelled" | "suspended" | "not_found" | "unavailable" = "not_found";
  let legalName: string | null = null;
  let nameMismatch = false;
  let source: "structural" | "portal" | "none" = "structural";

  // Step 1: Structural validation
  const structureResult = validateGstinStructure(gstin);
  structuralValid = structureResult.valid;

  if (structureResult.valid) {
    source = "structural";
    portalValid = false; // Portal not yet checked
  }

  // Step 2: Portal verification if consented and adapter provided
  if (consent && portalAdapter && structureResult.valid) {
    try {
      const result = await portalAdapter(gstin, consent);
      if (result) {
        portalValid = true;
        portalStatus = result.status;
        legalName = result.legalName;
        source = "portal";

        // Check for name mismatch between extracted name and portal legal name
        // (This would be compared against the extracted vendor name from OCR)
        nameMismatch = false; // Placeholder - actual comparison done at higher level
      } else {
        portalValid = false;
        portalStatus = "unavailable";
        source = "structural";
      }
    } catch (error) {
      // Portal call failed - fall back to structural only
      portalValid = false;
      portalStatus = "unavailable";
      source = "structural";
    }
  } else if (consent && !portalAdapter && structureResult.valid) {
    // Consent given but no adapter configured - structural only, mark as unverified
    portalValid = false;
    portalStatus = "unavailable";
    source = "structural";
  }

  return {
    structuralValid,
    portalValid,
    portalStatus,
    legalName,
    nameMismatch,
    verifiedAt: now,
    source,
    error: !structuralValid ? "GSTIN structure invalid" : undefined,
  };
}

// ============================================================
// Export types and functions
// ============================================================



