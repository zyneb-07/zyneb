/**
 * POST /api/gst/notices/sync
 *
 * Pulls notices from the configured portal/GSP source (GST_NOTICE_SYNC_URL)
 * into the caller's workspace notice register. Returns a readable 503 when the
 * source is not configured.
 */

import { requireAuth } from "@/lib/auth/guard";
import { ok, toErrorResponse } from "@/lib/server/api";
import { syncGstNotices } from "@/lib/server/gst-notice-sync";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const ctx = await requireAuth();
    const result = await syncGstNotices(ctx.workspace.id);
    return ok(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}
