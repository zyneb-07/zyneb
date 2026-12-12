/* eslint-disable no-console */
import { mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import {
  EXCLUDED_SURFACES,
  FEATURE_REGISTRY,
  featureIdForSurface,
} from "../lib/features/registry";
import {
  FEATURE_STATUSES,
  generatedRegistrySchema,
  type GeneratedRegistry,
  type FeatureSurfaceRecord,
} from "../lib/features/types";

const ROOT = process.cwd();
const GENERATED_AT = process.env.FEATURE_REGISTRY_GENERATED_AT ?? "2026-11-21T00:00:00.000Z";

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else out.push(path);
  }
  return out;
}

function routePath(file: string): string {
  const rel = relative(join(ROOT, "app"), file).split(sep).join("/");
  const withoutFile = rel.replace(/\/?page\.tsx$/, "").replace(/\/?route\.ts$/, "");
  const segments = withoutFile
    .split("/")
    .filter(Boolean)
    .filter((segment) => !/^\(.+\)$/.test(segment));
  return `/${segments.join("/")}`.replace(/\/+$/, "") || "/";
}

function surfaces(): Array<{ path: string; kind: "page" | "api" }> {
  const app = join(ROOT, "app");
  const files = walk(app);
  const found: Array<{ path: string; kind: "page" | "api" }> = [];
  for (const file of files) {
    if (file.endsWith(`${sep}page.tsx`)) {
      found.push({ path: routePath(file), kind: "page" });
    } else if (file.endsWith(`${sep}route.ts`) && file.includes(`${sep}api${sep}`)) {
      found.push({ path: routePath(file), kind: "api" });
    }
  }
  return found.sort((a, b) => a.kind.localeCompare(b.kind) || a.path.localeCompare(b.path));
}

const byId = new Map(FEATURE_REGISTRY.map((feature) => [feature.id, feature]));
const mapped: FeatureSurfaceRecord[] = [];
const unmapped: string[] = [];

for (const surface of surfaces()) {
  const excluded = EXCLUDED_SURFACES.find(
    (item) => surface.path === item.path || surface.path.startsWith(`${item.path}/`),
  );
  if (excluded) continue;

  const featureId = featureIdForSurface(surface.path, surface.kind);
  const feature = featureId ? byId.get(featureId) : undefined;
  if (!feature) {
    unmapped.push(`${surface.kind}:${surface.path}`);
    continue;
  }
  mapped.push({
    path: surface.path,
    kind: surface.kind,
    featureId: feature.id,
    status: feature.status,
  });
}

const byStatus = Object.fromEntries(
  FEATURE_STATUSES.map((status) => [
    status,
    FEATURE_REGISTRY.filter((feature) => feature.status === status).length,
  ]),
) as GeneratedRegistry["summary"]["byStatus"];

const payload: GeneratedRegistry = {
  schemaVersion: 1,
  generatedAt: GENERATED_AT,
  source: "app/**/page.tsx + app/api/**/route.ts + lib/features/registry.ts",
  features: [...FEATURE_REGISTRY],
  surfaces: mapped,
  excluded: [...EXCLUDED_SURFACES],
  summary: {
    features: FEATURE_REGISTRY.length,
    pages: mapped.filter((surface) => surface.kind === "page").length,
    routes: mapped.filter((surface) => surface.kind === "api").length,
    mapped: mapped.length,
    excluded: EXCLUDED_SURFACES.length,
    unmapped: unmapped.length,
    byStatus,
  },
};

const parsed = generatedRegistrySchema.parse(payload);
mkdirSync(join(ROOT, "docs"), { recursive: true });
writeFileSync(
  join(ROOT, "docs", "feature-registry.json"),
  `${JSON.stringify(parsed, null, 2)}\n`,
  "utf8",
);

const markdown = [
  "# Ledgerly feature registry",
  "",
  `Generated from \`${parsed.source}\` at ${parsed.generatedAt}. Do not edit by hand; run \`npm run features:generate\`.`,
  "",
  "## Summary",
  "",
  `- Features: ${parsed.summary.features}`,
  `- Mapped pages: ${parsed.summary.pages}`,
  `- Mapped API routes: ${parsed.summary.routes}`,
  `- Excluded surfaces: ${parsed.summary.excluded}`,
  `- Unmapped surfaces: ${parsed.summary.unmapped}`,
  "",
  "## Status counts",
  "",
  ...FEATURE_STATUSES.map((status) => `- ${status}: ${parsed.summary.byStatus[status]}`),
  "",
  "## Features",
  "",
  "| ID | Name | Surface | Status | Owner | Evidence |",
  "| --- | --- | --- | --- | --- | --- |",
  ...parsed.features.map((feature) => {
    const evidence = [feature.evidence.test, feature.evidence.route, feature.evidence.ui, feature.evidence.docs]
      .filter(Boolean)
      .join("<br>");
    return `| ${feature.id} | ${feature.name} | ${feature.surface} | ${feature.status} | ${feature.owner} | ${evidence || "—"} |`;
  }),
  "",
  "## Surface map",
  "",
  "| Path | Kind | Feature | Status |",
  "| --- | --- | --- | --- |",
  ...parsed.surfaces.map(
    (surface) => `| ${surface.path} | ${surface.kind} | ${surface.featureId} | ${surface.status} |`,
  ),
  "",
  ...(unmapped.length ? ["## Unmapped (CI failure)", "", ...unmapped.map((item) => `- ${item}`), ""] : []),
].join("\n");

writeFileSync(join(ROOT, "docs", "feature-registry.md"), markdown, "utf8");

console.log(
  `feature-registry: ${parsed.summary.features} features, ${parsed.summary.pages} pages, ` +
    `${parsed.summary.routes} routes, ${parsed.summary.excluded} excluded, ${parsed.summary.unmapped} unmapped`,
);

if (unmapped.length > 0) {
  console.error("feature-registry: unmapped surfaces found:");
  for (const item of unmapped) console.error(`  - ${item}`);
  process.exitCode = 1;
}
