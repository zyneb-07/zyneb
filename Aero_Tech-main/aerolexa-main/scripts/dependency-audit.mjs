#!/usr/bin/env node
/**
 * GOV-06 — dependency, license and supply-chain audit.
 *
 * Emits a CycloneDX SBOM plus a license inventory, detects unused direct
 * dependencies, and fails on a denied license (unless a recorded, unexpired
 * exception exists) or a production import of a dev-only package.
 */
import { existsSync } from "node:fs";
import path from "node:path";

import {
  formatTable,
  importSpecifiers,
  parseArgs,
  readJson,
  readText,
  rel,
  resolveRoot,
  walk,
  writeJson,
} from "./lib/governance.mjs";

const flags = parseArgs();
const root = resolveRoot(flags);
const packageJson = readJson(path.join(root, "package.json"), {});
const exceptionsPath = path.join(root, "docs/engineering/license-exceptions.json");
const reviewedUnusedPath = path.join(root, "docs/engineering/unused-dependencies.json");
const reportPath = path.join(root, "docs/engineering/dependency-inventory.json");
const sbomPath = path.join(root, "qa-report/governance/sbom.cyclonedx.json");
const today = flags.date ? String(flags.date) : new Date().toISOString().slice(0, 10);

const ALLOWED = new Set([
  "MIT", "MIT-0", "ISC", "Apache-2.0", "Apache-2.0 OR MIT", "BSD-2-Clause",
  "BSD-3-Clause", "0BSD", "Unlicense", "CC0-1.0", "CC-BY-4.0", "BlueOak-1.0.0",
  "Python-2.0", "Zlib", "Artistic-2.0", "WTFPL",
]);
const WARN = new Set([
  "MPL-2.0", "LGPL-2.1", "LGPL-3.0", "EPL-2.0", "CC-BY-SA-4.0",
  "Hippocratic-2.1",
]);
const DENY = new Set([
  "GPL-2.0", "GPL-3.0", "AGPL-3.0", "SSPL-1.0", "BUSL-1.1", "CC-BY-NC-4.0",
  "SEE LICENSE IN LICENSE",
]);
const BUILD_TOOLS = new Set([
  "@tauri-apps/cli", "vite", "esbuild", "sharp", "@napi-rs/canvas", "typescript",
]);
const FRAMEWORK_PEERS = new Set(["react-dom"]);

const deps = { ...(packageJson.dependencies ?? {}) };
const devDeps = { ...(packageJson.devDependencies ?? {}) };

function licenseFromFile(packageDir, value) {
  const match = /^SEE LICENSE IN (.+)$/i.exec(value);
  if (!match) return value;
  const file = path.join(root, "node_modules", packageDir, match[1]);
  if (!existsSync(file)) return value;
  const text = readText(file);
  if (/Permission is hereby granted, free of charge/i.test(text)) return "MIT";
  if (/Apache License\s+Version 2\.0/i.test(text)) return "Apache-2.0";
  if (/ISC License/i.test(text)) return "ISC";
  return value;
}

function installedInfo(name) {
  const dir = path.join(root, "node_modules", name);
  try {
    const pkg = JSON.parse(readText(path.join(dir, "package.json")));
    const raw =
      typeof pkg.license === "string"
        ? pkg.license
        : Array.isArray(pkg.licenses)
          ? pkg.licenses.map((entry) => entry.type ?? entry).join(" OR ")
          : "UNKNOWN";
    return { version: pkg.version ?? null, license: licenseFromFile(name, raw) };
  } catch {
    return { version: null, license: "NOT_INSTALLED" };
  }
}

// Text corpus for usage detection: static imports are not the only use (configs,
// dynamic imports, Tauri shell, worker scripts).
const codeDirs = ["lib", "app", "components", "scripts", "types", "api", "mobile", "src-tauri"];
const codeFiles = codeDirs.flatMap((dir) =>
  walk(path.join(root, dir), { extensions: [".ts", ".tsx", ".mts", ".js", ".mjs", ".json", ".rs", ".toml"] }),
);
for (const file of ["next.config.mjs", "postcss.config.mjs", "tailwind.config.ts", "jest.config.cjs", "playwright.config.ts", "vitest.config.mjs", "middleware.ts", "Dockerfile", "docker-compose.yml"]) {
  const full = path.join(root, file);
  if (existsSync(full)) codeFiles.push(full);
}
const texts = codeFiles.map((file) => readText(file));
const specifiers = new Set();
for (const text of texts) {
  for (const spec of importSpecifiers(text)) {
    specifiers.add(spec);
    specifiers.add(spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]);
  }
}
const corpus = texts.join("\n");
const scriptText = Object.values(packageJson.scripts ?? {}).join("\n");

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function referenced(name) {
  if (specifiers.has(name)) return true;
  if (scriptText.includes(name)) return true;
  return new RegExp(`(^|[\\s"'(/])${escapeRegExp(name)}([\\s"')/]|$)`, "m").test(corpus);
}

const inventory = [];
for (const [name, range] of Object.entries(deps)) {
  const info = installedInfo(name);
  inventory.push({
    name,
    range,
    scope: "runtime",
    version: info.version,
    license: info.license,
    used:
      name.startsWith("@types/") ||
      BUILD_TOOLS.has(name) ||
      FRAMEWORK_PEERS.has(name) ||
      referenced(name),
  });
}
for (const [name, range] of Object.entries(devDeps)) {
  const info = installedInfo(name);
  inventory.push({
    name,
    range,
    scope: "dev",
    version: info.version,
    license: info.license,
    used: name.startsWith("@types/") || BUILD_TOOLS.has(name) || referenced(name),
  });
}
inventory.sort((a, b) => a.name.localeCompare(b.name));

const exceptions = readJson(exceptionsPath, { exceptions: [] }).exceptions ?? [];
const exceptionFor = (entry) =>
  exceptions.find(
    (exception) => exception.package === entry.name && exception.expires >= today && Boolean(exception.reason),
  );
const reviewedUnused = readJson(reviewedUnusedPath, { reviewed: [] }).reviewed ?? [];
const reviewFor = (entry) => reviewedUnused.find((review) => review.package === entry.name && review.target >= today);

const byLicense = {};
for (const entry of inventory) {
  const key = entry.license || "UNKNOWN";
  byLicense[key] = (byLicense[key] ?? 0) + 1;
}

const denied = inventory.filter((entry) => DENY.has(entry.license) && !exceptionFor(entry));
const warnings = inventory.filter((entry) => WARN.has(entry.license));
const unused = inventory.filter(
  (entry) => entry.scope === "runtime" && !entry.used && !reviewFor(entry),
);
const unusedReviewed = inventory.filter(
  (entry) => entry.scope === "runtime" && !entry.used && reviewFor(entry),
);

const runtimeFiles = ["lib", "app", "components"].flatMap((dir) =>
  walk(path.join(root, dir), { extensions: [".ts", ".tsx"] }),
);
const devNames = new Set(Object.keys(devDeps));
const runtimeDevImports = [];
for (const file of runtimeFiles) {
  for (const spec of importSpecifiers(readText(file))) {
    const pkg = spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];
    if (devNames.has(pkg)) runtimeDevImports.push({ file: rel(root, file), package: pkg });
  }
}

const sbom = {
  bomFormat: "CycloneDX",
  specVersion: "1.5",
  version: 1,
  metadata: {
    component: { type: "application", name: packageJson.name, version: packageJson.version },
    tools: [{ name: "scripts/dependency-audit.mjs" }],
  },
  components: inventory
    .filter((entry) => entry.version)
    .map((entry) => ({
      type: "library",
      name: entry.name,
      version: entry.version,
      scope: entry.scope === "runtime" ? "required" : "optional",
      licenses: ALLOWED.has(entry.license) || WARN.has(entry.license) ? [{ license: { id: entry.license } }] : [],
      purl: `pkg:npm/${entry.name.replace("@", "%40")}@${entry.version}`,
    })),
};

const report = {
  schemaVersion: 1,
  direct: { runtime: Object.keys(deps).length, dev: Object.keys(devDeps).length },
  installed: inventory.filter((entry) => entry.version).length,
  byLicense: Object.fromEntries(Object.entries(byLicense).sort(([a], [b]) => a.localeCompare(b))),
  denied: denied.map((entry) => ({ name: entry.name, license: entry.license, scope: entry.scope })),
  licenseExceptions: inventory
    .filter((entry) => DENY.has(entry.license) && exceptionFor(entry))
    .map((entry) => ({ name: entry.name, license: entry.license, expires: exceptionFor(entry).expires })),
  weakCopyleft: warnings.map((entry) => ({ name: entry.name, license: entry.license })),
  unusedRuntime: unused.map((entry) => entry.name),
  unusedReviewed: unusedReviewed.map((entry) => ({
    name: entry.name,
    reason: reviewFor(entry).reason,
    target: reviewFor(entry).target,
  })),
  runtimeImportsOfDevPackages: runtimeDevImports,
  missingFromInstall: inventory.filter((entry) => !entry.version).map((entry) => entry.name),
  inventory: inventory.map(({ name, scope, version, license, used }) => ({ name, scope, version, license, used })),
};
writeJson(reportPath, report);
writeJson(sbomPath, sbom);

console.log(
  formatTable(
    Object.entries(byLicense).sort(([a], [b]) => a.localeCompare(b)),
    ["License", "Packages"],
  ),
);
console.log(`\nRuntime ${report.direct.runtime} · dev ${report.direct.dev} · installed ${report.installed}`);
if (unused.length > 0) console.log(`Unused runtime: ${unused.map((entry) => entry.name).join(", ")}`);
if (unusedReviewed.length > 0) {
  console.log(`Reviewed-kept unused: ${unusedReviewed.map((entry) => entry.name).join(", ")}`);
}
if (runtimeDevImports.length > 0) {
  const names = [...new Set(runtimeDevImports.map((entry) => entry.package))];
  console.log(`Dev packages imported by runtime code: ${names.join(", ")}`);
}

const problems = [];
if (denied.length > 0) problems.push(`denied licenses: ${denied.map((entry) => entry.name).join(", ")}`);
if (unused.length > 0) problems.push(`unused runtime dependencies: ${unused.map((entry) => entry.name).join(", ")}`);
if (runtimeDevImports.length > 0) {
  problems.push(`dev-only packages imported at runtime: ${[...new Set(runtimeDevImports.map((entry) => entry.package))].join(", ")}`);
}
console.log(problems.length === 0 ? "PASS — dependency inventory clean" : `FAIL — ${problems.join("; ")}`);
process.exit(problems.length === 0 ? 0 : 1);
