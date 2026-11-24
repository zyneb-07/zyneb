import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { getFeatureRegistry } from "@/lib/features/generated";
import { FEATURE_REGISTRY, featureIdForSurface } from "@/lib/features/registry";
import {
  featureRegistrySchema,
  generatedRegistrySchema,
  type FeatureEntry,
} from "@/lib/features/types";

function walk(dir: string): string[] {
  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? walk(path) : [path];
    });
}

function routePath(file: string): string {
  const rel = relative(join(process.cwd(), "app"), file).split(sep).join("/");
  const withoutFile = rel.replace(/\/?page\.tsx$/, "").replace(/\/?route\.ts$/, "");
  const segments = withoutFile
    .split("/")
    .filter(Boolean)
    .filter((segment) => !/^\(.+\)$/.test(segment));
  return `/${segments.join("/")}`.replace(/\/+$/, "") || "/";
}

describe("feature registry", () => {
  it("validates every curated entry and has unique ids", () => {
    expect(() => featureRegistrySchema.parse(FEATURE_REGISTRY)).not.toThrow();
    expect(new Set(FEATURE_REGISTRY.map((feature) => feature.id)).size).toBe(FEATURE_REGISTRY.length);
  });

  it("rejects duplicate ids", () => {
    const duplicate = [FEATURE_REGISTRY[0], FEATURE_REGISTRY[0]] as FeatureEntry[];
    expect(() => featureRegistrySchema.parse(duplicate)).toThrow(/duplicate feature id/);
  });

  it("rejects a live claim without test, route and UI evidence", () => {
    const entry = {
      ...FEATURE_REGISTRY[0]!,
      id: "unsupported-live-claim",
      status: "live" as const,
      evidence: { test: "__tests__/unit/feature-registry.test.ts" },
    };
    expect(() => featureRegistrySchema.parse([entry])).toThrow(/needs a route evidence path/);
    expect(() => featureRegistrySchema.parse([entry])).toThrow(/needs a ui evidence path/);
  });

  it("maps known wedge surfaces to curated features", () => {
    expect(featureIdForSurface("/api/gst/reconciliation", "api")).toBe("gst-reconciliation");
    expect(featureIdForSurface("/api/e-invoicing/generate", "api")).toBe("e-invoicing");
    expect(featureIdForSurface("/api/dsc/validate", "api")).toBe("dsc-signing");
    expect(featureIdForSurface("/dashboard/gst-reconciliation", "page")).toBe("gst-reconciliation");
    expect(featureIdForSurface("/not-a-real-surface", "api")).toBeNull();
  });

  it("covers every page and API route with zero unmapped surfaces", () => {
    const files = walk(join(process.cwd(), "app"));
    const pages = files.filter((file) => file.endsWith(`${sep}page.tsx`));
    const routes = files.filter(
      (file) => file.endsWith(`${sep}route.ts`) && file.includes(`${sep}api${sep}`),
    );
    const registry = getFeatureRegistry();

    expect(registry.summary.pages).toBe(pages.length);
    expect(registry.summary.routes).toBe(routes.length);
    expect(registry.summary.mapped).toBe(pages.length + routes.length);
    expect(registry.summary.unmapped).toBe(0);

    for (const file of [...pages, ...routes]) {
      const kind = file.endsWith(`${sep}page.tsx`) ? "page" : "api";
      const path = routePath(file);
      expect(featureIdForSurface(path, kind)).not.toBeNull();
    }
  });

  it("keeps generated surface status in sync with the curated entry", () => {
    const registry = getFeatureRegistry();
    const byId = new Map(registry.features.map((feature) => [feature.id, feature]));
    for (const surface of registry.surfaces) {
      expect(surface.status).toBe(byId.get(surface.featureId)?.status);
    }
    expect(() => generatedRegistrySchema.parse(registry)).not.toThrow();
  });

  it("never publishes an owner email address", () => {
    for (const feature of FEATURE_REGISTRY) expect(feature.owner).not.toContain("@");
  });
});
