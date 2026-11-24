/* eslint-disable no-console */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const STATUSES = new Set(["live", "beta", "simulation", "internal", "stub", "deprecated"]);
const registryPath = join(ROOT, "docs", "feature-registry.json");
const markdownPath = join(ROOT, "docs", "feature-registry.md");

function fail(message) {
  console.error(`feature-registry check: ${message}`);
  process.exitCode = 1;
}

if (!existsSync(registryPath)) {
  fail("docs/feature-registry.json is missing; run npm run features:generate.");
  process.exit(1);
}

const registry = JSON.parse(readFileSync(registryPath, "utf8"));
const problems = [];

if (registry.schemaVersion !== 1) problems.push("schemaVersion must be 1.");
if (!Array.isArray(registry.features)) problems.push("features must be an array.");
if (!Array.isArray(registry.surfaces)) problems.push("surfaces must be an array.");
if (!Array.isArray(registry.excluded)) problems.push("excluded must be an array.");

const features = Array.isArray(registry.features) ? registry.features : [];
const surfaces = Array.isArray(registry.surfaces) ? registry.surfaces : [];
const excluded = Array.isArray(registry.excluded) ? registry.excluded : [];

const ids = new Set();
for (const feature of features) {
  if (!feature || typeof feature !== "object") {
    problems.push("feature entry is not an object.");
    continue;
  }
  if (ids.has(feature.id)) problems.push(`duplicate feature id '${feature.id}'.`);
  ids.add(feature.id);
  if (!STATUSES.has(feature.status)) problems.push(`feature '${feature.id}' has invalid status '${feature.status}'.`);
  if (!feature.owner || String(feature.owner).includes("@")) {
    problems.push(`feature '${feature.id}' must have a team owner, not an email address.`);
  }
  if (feature.status === "live") {
    for (const key of ["test", "route", "ui"]) {
      if (!feature.evidence || !feature.evidence[key]) {
        problems.push(`live feature '${feature.id}' is missing evidence.${key}.`);
      }
    }
  }
  for (const [key, value] of Object.entries(feature.evidence ?? {})) {
    if (!value) continue;
    if (key === "route") continue;
    if (key === "ui" && String(value).startsWith("/")) continue;
    if (!existsSync(join(ROOT, String(value)))) {
      problems.push(`feature '${feature.id}' evidence.${key} does not exist: ${value}`);
    }
  }
}

const surfaceKeys = new Set();
const pageRoutes = new Set(surfaces.filter((surface) => surface.kind === "page").map((surface) => surface.path));
const apiRoutes = new Set(surfaces.filter((surface) => surface.kind === "api").map((surface) => surface.path));

for (const surface of surfaces) {
  const key = `${surface.kind}:${surface.path}`;
  if (surfaceKeys.has(key)) problems.push(`duplicate surface ${key}.`);
  surfaceKeys.add(key);
  const feature = features.find((candidate) => candidate.id === surface.featureId);
  if (!feature) {
    problems.push(`surface ${key} points at unknown feature '${surface.featureId}'.`);
    continue;
  }
  if (surface.status !== feature.status) {
    problems.push(`surface ${key} status '${surface.status}' disagrees with feature status '${feature.status}'.`);
  }
}

for (const feature of features) {
  for (const [key, value] of Object.entries(feature.evidence ?? {})) {
    if (key === "route" && value && !apiRoutes.has(String(value))) {
      problems.push(`feature '${feature.id}' evidence.route is not a mapped API route: ${value}`);
    }
    if (key === "ui" && typeof value === "string" && value.startsWith("/") && !pageRoutes.has(value)) {
      problems.push(`feature '${feature.id}' evidence.ui is not a mapped page: ${value}`);
    }
  }
}

if (registry.summary) {
  const counts = {
    features: features.length,
    pages: surfaces.filter((surface) => surface.kind === "page").length,
    routes: surfaces.filter((surface) => surface.kind === "api").length,
    mapped: surfaces.length,
    excluded: excluded.length,
    unmapped: Number(registry.summary.unmapped ?? 0),
  };
  for (const [key, value] of Object.entries(counts)) {
    if (registry.summary[key] !== value) {
      problems.push(`summary.${key} is ${registry.summary[key]}, expected ${value}.`);
    }
  }
  if (counts.unmapped !== 0) problems.push(`${counts.unmapped} surfaces are unmapped.`);
}

if (!existsSync(markdownPath)) problems.push("docs/feature-registry.md is missing.");

if (problems.length > 0) {
  for (const problem of [...new Set(problems)]) fail(problem);
  process.exit(1);
}

console.log(
  `feature-registry check: ok — ${features.length} features, ${surfaces.length} mapped surfaces ` +
    `(${surfaces.filter((surface) => surface.kind === "page").length} pages, ` +
    `${surfaces.filter((surface) => surface.kind === "api").length} routes), ${excluded.length} excluded`,
);
