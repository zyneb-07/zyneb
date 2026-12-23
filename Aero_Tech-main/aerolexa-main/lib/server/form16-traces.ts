/**
 * Form 16 TRACES issuance adapter.
 *
 * TRACES (the income-tax e-filing portal) issues the statutory Form 16
 * certificate. The app cannot mint a TRACES-issued certificate locally, so when
 * a firm has a TRACES gateway (a GSP/agent or an internal bridge) this module
 * sends the normalised statement to it and returns the issued PDF plus the
 * TRACES receipt number. Without a configured gateway the route still renders
 * the local working-document PDF and labels it as such.
 */

import { ApiError } from "@/lib/auth/guard";
import { serverEnv } from "@/lib/env";

import { form16Totals, type Form16Statement } from "./form16-pdf";

export interface Form16TracesConfig {
  url: string;
  token: string;
  timeoutMs: number;
}

export interface Form16TracesIssue {
  pdf: Buffer;
  receiptNumber: string;
  issuedAt: string;
  vendor: string;
  simulated: false;
}

export function resolveForm16TracesConfig(): Form16TracesConfig {
  const env = serverEnv();
  return {
    url: env.FORM16_TRACES_URL.trim(),
    token: env.FORM16_TRACES_TOKEN.trim(),
    timeoutMs: env.FORM16_TRACES_TIMEOUT_MS,
  };
}

export function form16TracesConfigured(): boolean {
  return resolveForm16TracesConfig().url.length > 0;
}

function firstString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) return value.trim();
  }
  return "";
}

/**
 * Ask the configured TRACES gateway for a Form 16 certificate. The gateway
 * contract is JSON in, JSON out:
 *   POST { format: "form16-part-b", statement, totals }
 *   -> { certificatePdfBase64 (or pdfBase64), receiptNumber (or receipt), issuedAt? }
 */
export async function issueForm16FromTraces(
  statement: Form16Statement,
  deps: { config?: Form16TracesConfig; fetchImpl?: typeof fetch } = {},
): Promise<Form16TracesIssue> {
  const config = deps.config ?? resolveForm16TracesConfig();
  if (!config.url) {
    throw new ApiError(
      503,
      "FORM16_TRACES_NOT_CONFIGURED",
      "TRACES issuance is not configured. Set FORM16_TRACES_URL, or request the working-document PDF.",
    );
  }
  const fetchImpl = deps.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(500, config.timeoutMs));

  let response: Response;
  try {
    response = await fetchImpl(config.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(config.token ? { Authorization: `Bearer ${config.token}` } : {}),
      },
      body: JSON.stringify({
        format: "form16-part-b",
        statement,
        totals: form16Totals(statement),
      }),
      signal: controller.signal,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "unknown transport error";
    throw new ApiError(502, "FORM16_TRACES_FAILED", `Could not reach the TRACES gateway: ${reason}`);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new ApiError(502, "FORM16_TRACES_FAILED", `TRACES gateway returned HTTP ${response.status}.`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(502, "FORM16_TRACES_FAILED", "TRACES gateway returned invalid JSON.");
  }
  if (!payload || typeof payload !== "object") {
    throw new ApiError(502, "FORM16_TRACES_FAILED", "TRACES gateway returned an empty response.");
  }
  const record = payload as Record<string, unknown>;
  const base64 = firstString(record, ["certificatePdfBase64", "pdfBase64", "form16PdfBase64"]);
  const receiptNumber = firstString(record, ["receiptNumber", "receipt", "acknowledgementNumber"]);
  if (!base64 || !receiptNumber) {
    throw new ApiError(
      502,
      "FORM16_TRACES_FAILED",
      "TRACES gateway response must include a base64 PDF and a receipt number.",
    );
  }
  const pdf = Buffer.from(base64, "base64");
  if (pdf.length < 5 || !pdf.subarray(0, 5).toString("latin1").startsWith("%PDF-")) {
    throw new ApiError(502, "FORM16_TRACES_INVALID_PDF", "TRACES gateway did not return a valid PDF.");
  }
  const issuedAt =
    typeof record.issuedAt === "string" && record.issuedAt.trim().length > 0
      ? record.issuedAt.trim()
      : new Date().toISOString();

  return {
    pdf,
    receiptNumber: receiptNumber.slice(0, 120),
    issuedAt,
    vendor: "traces-gateway",
    simulated: false,
  };
}
