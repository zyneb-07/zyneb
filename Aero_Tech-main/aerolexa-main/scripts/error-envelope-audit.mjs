#!/usr/bin/env node
/**
 * GOV-08 — audit API failure semantics.
 *
 * Counts routes, envelope usage, empty catches, console.error calls and raw
 * stack exposure. Existing gaps are baselined; growth fails.
 */
import path from "node:path";

import {
  formatTable,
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
const baselinePath = path.join(root, "docs/engineering/error-envelope-baseline.json");
const outputPath = path.join(root, "qa-report/governance/error-envelope.json");

const ENVELOPE = /(defineRoute|withApi|toErrorResponse|ApiError|apiError|jsonError|errorResponse|ok\()/;

const routes = walk(path.join(root, "app/api"), { extensions: [".ts"] }).filter((file) =>
  file.endsWith("route.ts"),
);
const apiFiles = walk(path.join(root, "app/api"), { extensions: [".ts"] });

const routeRows = routes.map((file) => {
  const source = readText(file);
  return {
    route: rel(root, file),
    envelope: ENVELOPE.test(source),
    emptyCatch: /catch\s*(\([^)]*\))?\s*\{\s*\}/.test(source),
    consoleError: /console\.error/.test(source),
    stackExposure: /\.stack\b/.test(source) && /NextResponse\.json|Response\.json/.test(source),
  };
});

const emptyCatches = [];
for (const file of [...apiFiles, ...walk(path.join(root, "lib/server"), { extensions: [".ts"] })]) {
  readText(file)
    .split("\n")
    .forEach((line, index) => {
      if (/catch\s*(\([^)]*\))?\s*\{\s*\}/.test(line)) {
        emptyCatches.push({ file: rel(root, file), line: index + 1, source: line.trim() });
      }
    });
}

const current = {
  schemaVersion: 1,
  routes: routeRows.length,
  routesWithoutEnvelope: routeRows.filter((row) => !row.envelope).length,
  routesWithEmptyCatch: routeRows.filter((row) => row.emptyCatch).length,
  routesWithConsoleError: routeRows.filter((row) => row.consoleError).length,
  routesExposingStack: routeRows.filter((row) => row.stackExposure).length,
  emptyCatchCount: emptyCatches.length,
  emptyCatches,
  missingEnvelopeRoutes: routeRows.filter((row) => !row.envelope).map((row) => row.route),
};
writeJson(outputPath, current);

const baseline = readJson(baselinePath, {
  routesWithoutEnvelope: current.routesWithoutEnvelope,
  emptyCatchCount: current.emptyCatchCount,
  routesWithConsoleError: current.routesWithConsoleError,
  routesExposingStack: current.routesExposingStack,
});

if (flags["update-baseline"]) {
  writeJson(baselinePath, {
    schemaVersion: 1,
    note: "Ratchet baseline for GOV-08. Counts may only go down.",
    routesWithoutEnvelope: current.routesWithoutEnvelope,
    emptyCatchCount: current.emptyCatchCount,
    routesWithConsoleError: current.routesWithConsoleError,
    routesExposingStack: current.routesExposingStack,
  });
  console.log(`Baseline written to ${path.relative(root, baselinePath)}`);
}

console.log(
  formatTable(
    [
      ["API routes", current.routes],
      ["Routes without envelope", `${current.routesWithoutEnvelope} (baseline ${baseline.routesWithoutEnvelope})`],
      ["Empty catch blocks", `${current.emptyCatchCount} (baseline ${baseline.emptyCatchCount})`],
      ["Routes with console.error", `${current.routesWithConsoleError} (baseline ${baseline.routesWithConsoleError})`],
      ["Routes exposing stack", `${current.routesExposingStack} (baseline ${baseline.routesExposingStack})`],
    ],
    ["Signal", "Value"],
  ),
);

const problems = [];
if (current.routesWithoutEnvelope > baseline.routesWithoutEnvelope) problems.push("envelope coverage regressed");
if (current.emptyCatchCount > baseline.emptyCatchCount) problems.push("empty catch blocks grew");
if (current.routesWithConsoleError > baseline.routesWithConsoleError) problems.push("console.error in routes grew");
if (current.routesExposingStack > baseline.routesExposingStack) problems.push("stack exposure grew");
console.log(problems.length === 0 ? "PASS — error semantics within baseline" : `FAIL — ${problems.join("; ")}`);
process.exit(problems.length === 0 ? 0 : 1);
