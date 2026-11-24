import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth/guard";
import { getFeatureRegistry } from "@/lib/features/generated";
import { FEATURE_STATUSES, type FeatureStatus } from "@/lib/features/types";
import { fail, ok, toErrorResponse } from "@/lib/server/api";

export const dynamic = "force-dynamic";

function etagFor(parts: string[]): string {
  return `"features-${parts.join("-").replace(/[^a-zA-Z0-9-]/g, "_")}"`;
}

/**
 * GET /api/features?domain=GST&status=beta
 *
 * Authenticated capability truth. The response is registry-backed only; it
 * never joins live database state or infers a status from a route name.
 */
export async function GET(request: Request) {
  try {
    await requireAuth();
    const url = new URL(request.url);
    const domain = url.searchParams.get("domain")?.trim();
    const status = url.searchParams.get("status")?.trim();
    const q = url.searchParams.get("q")?.trim().toLowerCase();

    if (status && !FEATURE_STATUSES.includes(status as FeatureStatus)) {
      return fail(
        400,
        "INVALID_STATUS",
        `status must be one of ${FEATURE_STATUSES.join(", ")}.`,
      );
    }

    const registry = getFeatureRegistry();
    const features = registry.features.filter((feature) => {
      if (domain && feature.domain.toLowerCase() !== domain.toLowerCase()) return false;
      if (status && feature.status !== status) return false;
      if (q) {
        const haystack = `${feature.id} ${feature.name} ${feature.domain} ${feature.owner}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const etag = etagFor([registry.generatedAt, domain ?? "", status ?? "", q ?? ""]);
    const headers = new Headers({
      ETag: etag,
      "Cache-Control": "private, max-age=60",
    });

    if (request.headers.get("if-none-match") === etag) {
      return new NextResponse(null, { status: 304, headers });
    }

    return ok(
      {
        schemaVersion: registry.schemaVersion,
        generatedAt: registry.generatedAt,
        filters: { domain: domain ?? null, status: status ?? null, q: q ?? null },
        summary: {
          ...registry.summary,
          returned: features.length,
        },
        features,
      },
      { headers },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
