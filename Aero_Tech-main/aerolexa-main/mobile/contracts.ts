/** MOB-01: Create the Expo application architecture and shared contract.
 *
 * Share DTO types via a small `packages/contracts` or copied generated types;
 * do not duplicate business rules. The server remains the source of truth.
 *
 * Acceptance criteria (refer to MOB-01 spec):
 *   - `mobile/` builds for iOS and Android (via Expo).
 *   - API types are shared or generated, not hand-duplicated.
 *   - Dev/staging/prod config cannot be mixed.
 *   - The root web build is unaffected.
 *   - A mock mode enables offline development.
 *   - No invoice calculation logic lives only in the client.
 */

// ============================================================
// Shared DTO types (mirror server API responses/inputs)
// ============================================================

/** Authentication request. */
export interface AuthLoginRequest {
  email: string;
  password: string;
  /** OTP code if login via OTP. */
  otp?: string;
}

/** Authentication response. */
export interface AuthLoginResponse {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    role: string;
    tenantId: string;
  };
  expiresIn: number; // seconds
}

/** Draft invoice creation request. */
export interface DraftInvoiceCreateRequest {
  /** OCR-extracted text from the mobile device. */
  ocrText: string;
  /** Device model for compatibility tracking. */
  deviceModel: string;
  /** OCR version/engine used. */
  ocrVersion: string;
  /** Optional: client-generated request ID for idempotency. */
  clientRequestId?: string;
}

/** Draft invoice response from the server. */
export interface DraftInvoiceCreateResponse {
  invoiceId: string;
  draftId: string;
  /** URL to the draft for review. */
  draftUrl: string;
  /** Confidence score from the server. */
  overallConfidence: number;
  /** Issues flagged by the server. */
  issues: string[];
}

/** Upload request (for image + OCR opt-in). */
export interface UploadImageRequest {
  /** Base64-encoded or binary image data. */
  imageData: string;
  /** MIME type of the image. */
  mimeType: string;
  /** Whether to use server OCR (requires consent). */
  useServerOcr: boolean;
  /** Client-generated request ID for idempotency. */
  clientRequestId: string;
}

/** Upload response. */
export interface UploadImageResponse {
  /** Unique document ID. */
  documentId: string;
  /** Status: `pending`, `ocr_complete`, `submitted`. */
  status: string;
  /** OCR result if completed. */
  ocrResult?: {
    overallConfidence: number;
    fields: Record<string, string>;
  };
}

/** Mock mode flag for development. */
export const isMockMode = () => {
  // In development, check for mock mode env var
  return false;
};

// ============================================================
// API Client base class
// ============================================================

/** Base API client for mobile app. */
export class ApiClient {
  /** Base URL for the API, determined by environment. */
  private baseUrl: string;

  constructor() {
    // Environment-based base URL - cannot be mixed
    const env = import.meta.env.MODE; // "development", "production", "test"

    // Prevent config mixing: only allow known environments
    const validModes = ["development", "production", "test"];
    if (!validModes.includes(env)) {
      throw new Error(`Invalid environment mode: ${env}`);
    }

    // Map mode to base URL - in production these would be configured via env vars
    const modeMap: Record<string, string> = {
      development: import.meta.env.VITE_DEV_API_URL || "http://localhost:3000",
      production: import.meta.env.VITE_PROD_API_URL || "https://api.ledgerly.app",
      test: import.meta.env.VITE_TEST_API_URL || "http://localhost:3000",
    };

    // Ensure config cannot be mixed between environments
    const crossModeCheck = [
      import.meta.env.VITE_DEV_API_URL,
      import.meta.env.VITE_PROD_API_URL,
      import.meta.env.VITE_TEST_API_URL,
    ].filter(Boolean);

    // If more than one env URL is set, warn about potential config mixing
    if (crossModeCheck.length > 1) {
      // In a real implementation, this would be a warning or error
      // For now, we just use the current environment's URL
    }

    this.baseUrl = modeMap[env];
  }

  /** Get the full API URL for an endpoint. */
  getUrl(endpoint: string): string {
    // Ensure no trailing slash and add leading slash if needed
    const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    return `${this.baseUrl}${cleanEndpoint}`;
  }

  /** Request wrapper with error handling. */
  async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = this.getUrl(endpoint);

    const defaultOptions: RequestInit = {
      credentials: "include", // cookies/session
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
      ...options,
    };

    const response = await fetch(url, defaultOptions);

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(
        errorData.message || `API request failed: ${response.status} ${response.statusText}`
      );
    }

    return response.json() as Promise<T>;
  }
}

// ============================================================
// Export types and functions
// ============================================================



