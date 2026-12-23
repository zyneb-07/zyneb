/**
 * DSC Certificate Validation API
 *
 * GET  /api/dsc/validate - status of the configured signing provider + certificate
 * POST /api/dsc/validate - validate a supplied PEM certificate before storing it
 *
 * The private key never reaches this route: only the certificate (public) is
 * validated. Revocation is checked only when DSC_REVOCATION_URL is configured;
 * otherwise the response says it was not checked.
 */

import type { NextApiRequest, NextApiResponse } from "next";

import { ApiError, requireAuth } from "@/lib/auth/guard";
import { dscCapability } from "@/lib/compliance/capability";
import { legacyRoute } from "@/lib/server/app-route-adapter";
import {
  applyDscRevocation,
  buildDscStatus,
  checkDscRevocation,
  dscConfigFromEnv,
} from "@/lib/server/dsc-status";


async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    // requireAuth throws ApiError(401) for anonymous requests.
    await requireAuth();

    if (req.method === "GET") {
      const config = dscConfigFromEnv();
      const base = buildDscStatus(config);
      const revocation = await checkDscRevocation(config);
      const status = applyDscRevocation(base, revocation);
      return res.status(200).json({
        ok: true,
        data: status,
        meta: { capability: dscCapability(status.isConfigured, status.revocationChecked) },
      });
    }

    if (req.method === "POST") {
      const body = (req.body ?? {}) as { certificatePem?: unknown; pem?: unknown };
      const pem = typeof body.certificatePem === "string" ? body.certificatePem : body.pem;
      if (typeof pem !== "string" || pem.trim() === "") {
        return res.status(400).json({
          ok: false,
          error: { code: "VALIDATION", message: "certificatePem is required." },
        });
      }

      const config = { ...dscConfigFromEnv(), certPem: pem };
      const base = buildDscStatus(config);
      const revocation = await checkDscRevocation(config);
      const status = applyDscRevocation(base, revocation);
      return res.status(200).json({
        ok: true,
        data: status,
        meta: { capability: dscCapability(status.isConfigured, status.revocationChecked) },
      });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (e: unknown) {
    if (e instanceof ApiError) {
      return res.status(e.status).json({ error: e.message });
    }
    console.error("DSC validation error:", e);
    return res.status(500).json({ error: "Internal server error" });
  }
}

export async function GET(request: Request) {
  return legacyRoute(handler, request);
}
export async function POST(request: Request) {
  return legacyRoute(handler, request);
}
