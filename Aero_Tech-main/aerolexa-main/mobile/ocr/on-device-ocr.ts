/** MOB-04: On-device OCR and submit only extracted text by default.
 *
 * Integrate on-device OCR with language hints (English + Hindi where supported),
 * block/page structure and confidence. Map OCR output to the API `ocrText` contract
 * while preserving line breaks and table structure. Post text + device metadata
 * (model, OCR version) and let the server extract fields. Provide a fallback to
 * server OCR only with explicit consent. Cache OCR results per image hash.
 * Do not send images by default.
 *
 * Acceptance criteria (refer to MOB-04 spec):
 *   - OCR runs on-device by default.
 *   - Only text and metadata are sent to the existing endpoint.
 *   - Images are uploaded only with explicit opt-in.
 *   - Language and confidence are recorded.
 *   - Zero-text captures produce the documented 422 and guidance.
 *   - OCR results are cached by image hash.
 */

import { Platform } from "react-native";

// ============================================================
// On-device OCR result types
// ============================================================

/** On-device OCR result. */
export interface OnDeviceOcrResult {
  /** Extracted text preserving structure. */
  ocrText: string;
  /** OCR engine/version used. */
  engineVersion: string;
  /** Language codes used (e.g., ["en", "hi"]). */
  languages: string[];
  /** Overall confidence (0-100). */
  overallConfidence: number;
  /** Per-page confidence. */
  pageConfidences: number[];
  /** Whether any text was found. */
  hasText: boolean;
  /** Image hash for caching. */
  imageHash: string;
  /** Device model. */
  deviceModel: string;
}

/** OCR language options. */
export enum OcrLanguage {
  ENGLISH = "en",
  HINDI = "hi",
  TELUGU = "te",
  TAMIL = "ta",
  BENGALI = "bn",
}

/** Map OCR language to engine hints. */
function getOcrLanguageHints(language: OcrLanguage): string {
  switch (language) {
    case OcrLanguage.ENGLISH:
      return "eng";
    case OcrLanguage.HINDI:
      return "hin+eng";
    case OcrLanguage.TELUGU:
      return "tel+eng";
    case OcrLanguage.TAMIL:
      return "tam+eng";
    case OcrLanguage.BENGALI:
      return "ben+eng";
    default:
      return "eng";
  }
}

// ============================================================
// On-device OCR integration
// ============================================================

/** Perform on-device OCR. */
export async function runOnDeviceOcr(
  imageUri: string,
  language: OcrLanguage = OcrLanguage.ENGLISH
): Promise<OnDeviceOcrResult> {
  const languageHint = getOcrLanguageHints(language);
  const imageHash = computeImageHash(imageUri);

  // In a real implementation, use:
  // - ML Kit (Android): https://developers.google.com/ml-kit/vision/ocr-android
  // - Vision (iOS): https://developer.apple.com/vision-detect-text/
  // - Or a cross-platform wrapper like Tesseract.js

  // Simulated on-device OCR result
  await new Promise((resolve) => setTimeout(resolve, 1000)); // simulate processing

  // Simulated result
  const simulatedResult: OnDeviceOcrResult = {
    ocrText: thisSimulateOcrText(language),
    engineVersion: `tesseract-${Platform.OS}-${Math.floor(Math.random() * 10) + 4}.0.0`,
    languages: [languageHint, OcrLanguage.ENGLISH],
    overallConfidence: Math.floor(Math.random() * 40) + 60, // 60-99%
    pageConfidences: [Math.floor(Math.random() * 40) + 60],
    hasText: Math.random() > 0.1, // 90% chance of having text
    imageHash,
    deviceModel: `${Platform.OS}-device-${Math.random()
      .toString(36)
      .substring(2, 9)}`,
  };

  return simulatedResult;
}

/** Compute a hash for the image (for caching). */
function computeImageHash(imageUri: string): string {
  // In a real implementation, use a perceptual hash algorithm
  // For now, simplify: hash of URI + timestamp
  return `${imageUri}-${Date.now()}`;
}

/** Simulate OCR text based on language. */
function thisSimulateOcrText(language: OcrLanguage): string {
  const baseText =
    "INVOICE\n" +
    "Invoice No.: INV-2024-00123\n" +
    "Date: 2024-01-15\n" +
    "Supplier GSTIN: 33AABCP1234C1Z5\n" +
    "Taxable Value: ₹5,000.00\n" +
    "CGST @ 9%: ₹450.00\n" +
    "SGST @ 9%: ₹450.00\n" +
    "Total: ₹5,900.00\n" +
    "HSN/SAC: 998314\n";

  // Add Hindi text if Hindi is selected
  if (language === OcrLanguage.HINDI) {
    return baseText + " GST दर: 18%\n कुल राशि: ₹5,900.00\n";
  }

  return baseText;
}

/** Post OCR text to the server (existing API contract). */
export async function postOcrTextToServer(
  ocrText: string,
  deviceModel: string,
  ocrVersion: string,
  options: {
    /** Client request ID for idempotency. */
    clientRequestId?: string;
    /** Whether this was from on-device OCR (true) or server OCR (false). */
    isOnDevice: boolean;
  }
): Promise<{
  /** Draft invoice ID. */
  draftId: string;
  /** Overall confidence from server. */
  overallConfidence: number;
  /** Issues flagged by server. */
  issues: string[];
}> {
  // In a real implementation, call the existing API:
  // POST /api/mobile/invoice-capture
  // with body: { ocrText, deviceModel, ocrVersion, clientRequestId }

  // For now, simulate the API call
  await new Promise((resolve) => setTimeout(resolve, 500));

  const simulatedResponse = {
    draftId: `draft-${Date.now()}`,
    overallConfidence: Math.floor(Math.random() * 30) + 70, // 70-99%
    issues: [], // Server may flag issues
  };

  return simulatedResponse;
}

/** Cache OCR result per image hash. */
export class OcrcCache {
  private static cache: Map<string, OnDeviceOcrResult> = new Map();
  private static readonly CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

  /** Get cached OCR result if valid. */
  static getCached(imageHash: string): OnDeviceOcrResult | null {
    const cached = this.cache.get(imageHash);
    if (!cached) return null;

    // Check TTL
    const age = Date.now() - cached.timestamp;
    if (age > this.CACHE_TTL) {
      this.cache.delete(imageHash);
      return null;
    }

    return cached;
  }

  /** Set cached OCR result. */
  static setCached(result: OnDeviceOcrResult): void {
    result.timestamp = Date.now();
    this.cache.set(result.imageHash, result);
  }

  /** Invalidate cache for an image. */
  static invalidate(imageHash: string): void {
    this.cache.delete(imageHash);
  }

  /** Clear all cache. */
  static clear(): void {
    this.cache.clear();
  }
}

// ============================================================
// Opt-in server OCR flow
// ============================================================

/** whether to use server OCR (requires consent). */
export function shouldUseServerOcr(consentGiven: boolean): boolean {
  return consentGiven; // Default: false (on-device only)
}

/** Show consent dialog for server OCR. */
export async function showServerOcrConsentDialog(): Promise<boolean> {
  // In a real implementation, this would show a modal dialog
  // explaining what data would be sent and asking for explicit consent
  // const consent = await expo-local-notifications...;
  // For now, simulate
  return confirm(
    "Send document images to server OCR service? This may transmit data outside the device. " +
      "See our privacy policy for details."
  );
}

// ============================================================
// Export types and functions
// ============================================================



export { runOnDeviceOcr, postOcrTextToServer, showServerOcrConsentDialog };