/**
 * GET /api/organization/firm
 *
 * Firm roster, role hierarchy and the caller's effective permissions. Backed by
 * OrganizationMember rows — the previous in-memory prototype lost the firm on
 * restart and never reached an API.
 */

import { requireAuth } from "@/lib/auth/guard";
import { ok, toErrorResponse } from "@/lib/server/api";
import { getFirmOverview } from "@/lib/server/firm-collaboration";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await requireAuth();
    return ok(await getFirmOverview(ctx));
  } catch (err) {
    return toErrorResponse(err);
  }
}
