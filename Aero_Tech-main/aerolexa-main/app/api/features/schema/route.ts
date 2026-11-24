import { NextResponse } from "next/server";

import { FEATURE_REGISTRY_JSON_SCHEMA } from "@/lib/features/types";

export const dynamic = "force-static";

/**
 * GET /api/features/schema
 *
 * The schema is public on purpose: buyers, CI jobs and support tooling need to
 * validate the registry without a session. It contains no tenant or personal
 * data.
 */
export async function GET() {
  return NextResponse.json(FEATURE_REGISTRY_JSON_SCHEMA, {
    headers: {
      "Cache-Control": "public, max-age=3600",
      ETag: '"feature-registry-schema-v1"',
    },
  });
}
