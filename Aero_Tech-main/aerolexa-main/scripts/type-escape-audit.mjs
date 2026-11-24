#!/usr/bin/env node
/**
 * GOV-03 — measure and ratchet unsafe TypeScript escapes.
 *
 * Counts `any` annotations/casts, @ts-ignore, @ts-expect-error, `as unknown as`
 * and non-null assertions per directory. Fails when the high-risk directories
 * (lib/server, lib/engine, app/api) or the repo total grow past the baseline.
 * Every @ts-expect-error must carry a reason.
 *
 * Usage:
 *   node scripts/type-escape-audit.mjs
 *   node scripts/type-escape-audit.mjs --update-baseline
 */
import path from "node:path";

import {
  domainOf,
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
const baselinePath = path.join(root, "docs/engineering/type-escape-baseline.json");
const outputPath = path.join(root, "qa-report/governance/type-escapes.json");

const HIGH_RISK = new Set(["lib/server", "lib/engine", "app/api"]);
const dirs = ["lib", "app", "components", "__tests__", "scripts", "mobile", "types", "api"];
const files = dirs.flatMap((dir) =>
  walk(path.join(root, dir), { extensions: [".ts", ".tsx", ".mts"] }),
);

const PATTERNS = {
  any: /(?::\s*any\b|<any>|\bas\s+any\b|\bany\[\])/,
  tsIgnore: /@ts-ignore\b/,
  tsExpectError: /@ts-expect-error\b/,
  asUnknownAs: /\bas\s+unknown\s+as\b/,
  nonNullAssertion: /\b\w+!\./,
};

const counts = {};
const suppressions = [];
const missingReason = [];

for (const file of files) {
  const relative = rel(root, file);
  const domain = domainOf(relative);
  counts[domain] ??= {
    files: 0,
    any: 0,
    tsIgnore: 0,
    tsExpectError: 0,
    asUnknownAs: 0,
    nonNullAssertion: 0,
  };
  counts[domain].files += 1;

  readText(file)
    .split("\n")
    .forEach((line, index) => {
      for (const [kind, pattern] of Object.entries(PATTERNS)) {
        if (!pattern.test(line)) continue;
        counts[domain][kind] += 1;
        if (kind === "tsIgnore" || kind === "tsExpectError") {
          const reason = line.replace(/^.*@ts-(ignore|expect-error)\s*/, "").trim();
          const hasReason = /^[-–—:]\s*\S/.test(reason) || reason.length > 3;
          suppressions.push({
            file: relative,
            line: index + 1,
            kind,
            reason: reason || "(none)",
            domain,
          });
          if (!hasReason) missingReason.push(`${relative}:${index + 1}`);
        }
      }
    });
}

const totals = Object.values(counts).reduce(
  (acc, entry) => {
    for (const key of ["files", "any", "tsIgnore", "tsExpectError", "asUnknownAs", "nonNullAssertion"]) {
      acc[key] += entry[key] ?? 0;
    }
    return acc;
  },
  { files: 0, any: 0, tsIgnore: 0, tsExpectError: 0, asUnknownAs: 0, nonNullAssertion: 0 },
);

const current = {
  schemaVersion: 1,
  byDirectory: counts,
  totals,
  highRiskTotals: Object.fromEntries(
    Object.entries(counts)
      .filter(([domain]) => HIGH_RISK.has(domain))
      .map(([domain, entry]) => [domain, entry.any + entry.tsIgnore]),
  ),
  suppressions: suppressions.sort(
    (a, b) => a.file.localeCompare(b.file) || a.line - b.line,
  ),
};

const baseline = readJson(baselinePath, { totals: {}, highRiskTotals: {} });

if (flags["update-baseline"]) {
  writeJson(baselinePath, {
    schemaVersion: 1,
    note: "Ratchet baseline: counts may only go down. @ts-ignore is forbidden outright.",
    totals: current.totals,
    highRiskTotals: current.highRiskTotals,
  });
  console.log(`Baseline written to ${path.relative(root, baselinePath)}`);
}
writeJson(outputPath, current);

const problems = [];
if (current.totals.tsIgnore > 0) {
  problems.push(`${current.totals.tsIgnore} @ts-ignore suppression(s) — forbidden`);
}
for (const [domain, count] of Object.entries(current.highRiskTotals)) {
  const allowed = baseline.highRiskTotals?.[domain];
  if (allowed !== undefined && count > allowed) {
    problems.push(`${domain} unsafe escapes grew: ${allowed} → ${count}`);
  }
}
if (
  baseline.totals?.asUnknownAs !== undefined &&
  current.totals.asUnknownAs > baseline.totals.asUnknownAs
) {
  problems.push(
    `as unknown as grew: ${baseline.totals.asUnknownAs} → ${current.totals.asUnknownAs}`,
  );
}
if (missingReason.length > 0) {
  problems.push(`${missingReason.length} suppression(s) missing a reason: ${missingReason.join(", ")}`);
}

console.log(
  formatTable(
    Object.entries(counts)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([domain, entry]) => [
        domain,
        entry.any,
        entry.tsIgnore,
        entry.tsExpectError,
        entry.asUnknownAs,
        entry.nonNullAssertion,
      ]),
    ["Directory", "any", "@ts-ignore", "@ts-expect-error", "unknown-as", "non-null"],
  ),
);
console.log(
  `\nTotal any=${totals.any} · ts-ignore=${totals.tsIgnore} · ts-expect-error=${totals.tsExpectError} · as-unknown-as=${totals.asUnknownAs}`,
);
if (problems.length === 0) console.log("PASS — unsafe escapes within baseline");
else for (const problem of problems) console.log(`FAIL — ${problem}`);
process.exit(problems.length === 0 ? 0 : 1);
