#!/usr/bin/env node
/**
 * GOV-07 — module boundary enforcement with a time-boxed exception budget.
 *
 * Rules mirror the context map in docs/architecture/overview.md. Existing
 * violations are baselined with an owner, reason and expiry; any new violation
 * fails, and an expired exception that still violates fails too.
 *
 * Usage:
 *   node scripts/boundary-check.mjs
 *   node scripts/boundary-check.mjs --update-baseline
 */
import path from "node:path";

import {
  importSpecifiers,
  parseArgs,
  readJson,
  readText,
  rel,
  resolveRoot,
  walk,
  writeJson,
  writeText,
} from "./lib/governance.mjs";

const flags = parseArgs();
const root = resolveRoot(flags);
const baselinePath = path.join(root, "docs/engineering/boundary-baseline.json");
const reportPath = path.join(root, "qa-report/governance/boundary-report.md");
const outputPath = path.join(root, "qa-report/governance/boundary-violations.json");
const today = flags.date ? String(flags.date) : new Date().toISOString().slice(0, 10);

const RULES = [
  {
    id: "engine-no-server",
    from: /^lib\/engine\//,
    to: /^(?:@\/lib\/server|@\/app|@\/components|\.\.\/server|\.\.\/\.\.\/server)/,
    reason: "engine is the pure domain layer; it must not depend on server or UI",
    owner: "engine-platform",
  },
  {
    id: "server-no-ui",
    from: /^lib\/server\//,
    to: /^(?:@\/app\/|@\/components\/|\.\.\/\.\.\/components)/,
    reason: "server modules must not import React/UI modules",
    owner: "server-platform",
  },
  {
    id: "ui-no-prisma",
    from: /^(?:components|app\/(?!api\/))/,
    to: /^(?:@\/generated\/prisma|@prisma\/client|@\/lib\/db$)/,
    reason: "UI must not import Prisma directly; use a server action or API route",
    owner: "product-web",
  },
  {
    id: "billing-no-filing",
    from: /^lib\/server\/billing\.ts$/,
    to: /^(?:@\/lib\/engine\/filing|@\/lib\/server\/(?:gst-|dsc-|signoff))/,
    reason: "billing must not depend on filing internals; share a narrow port instead",
    owner: "billing",
  },
  {
    id: "engine-no-react",
    from: /^lib\/engine\//,
    to: /^(?:react|react-dom|next\/)/,
    reason: "engine modules must stay runtime-agnostic (no React/Next imports)",
    owner: "engine-platform",
  },
];

const files = ["lib", "app", "components"].flatMap((dir) =>
  walk(path.join(root, dir), { extensions: [".ts", ".tsx", ".mts"] }),
);

const violationMap = new Map();
for (const file of files) {
  const relative = rel(root, file);
  for (const rule of RULES) {
    if (!rule.from.test(relative)) continue;
    for (const spec of importSpecifiers(readText(file))) {
      if (!rule.to.test(spec)) continue;
      const key = `${relative} -> ${spec}`;
      if (violationMap.has(key)) continue;
      violationMap.set(key, {
        key,
        rule: rule.id,
        from: relative,
        to: spec,
        owner: rule.owner,
        reason: rule.reason,
      });
    }
  }
}
const violations = [...violationMap.values()].sort((a, b) => a.key.localeCompare(b.key));

const baseline = readJson(baselinePath, { exceptions: [] });
const exceptionMap = new Map(
  (baseline.exceptions ?? []).map((exception) => [exception.key, exception]),
);

if (flags["update-baseline"]) {
  const existing = new Map(exceptionMap);
  const exceptions = violations.map((violation) => {
    const prior = existing.get(violation.key);
    return {
      key: violation.key,
      rule: violation.rule,
      owner: prior?.owner ?? violation.owner,
      reason: prior?.reason ?? violation.reason,
      expires: prior?.expires ?? "2027-03-31",
    };
  });
  writeJson(baselinePath, {
    schemaVersion: 1,
    note: "Time-boxed boundary exceptions. New violations fail; expired entries fail until fixed or renewed by review.",
    exceptions: exceptions.sort((a, b) => a.key.localeCompare(b.key)),
  });
  console.log(`Baseline written with ${exceptions.length} exception(s).`);
}

const newViolations = violations.filter((violation) => !exceptionMap.has(violation.key));
const expired = violations.filter((violation) => {
  const exception = exceptionMap.get(violation.key);
  return exception && exception.expires < today;
});
const stale = [...exceptionMap.values()].filter(
  (exception) => !violations.some((violation) => violation.key === exception.key),
);

writeJson(outputPath, {
  schemaVersion: 1,
  generatedFor: today,
  rules: RULES.map(({ id, reason, owner }) => ({ id, reason, owner })),
  violations: violations.sort((a, b) => a.key.localeCompare(b.key)),
  newViolations,
  expired,
  staleExceptions: stale,
});

writeText(
  reportPath,
  `# Module boundary report — ${today}

Rules: ${RULES.length} · violations: ${violations.length} · new: ${newViolations.length} · expired exceptions: ${expired.length}

| Rule | Violations | Baseline | Owner |
|---|---|---|---|
${RULES.map((rule) => {
  const count = violations.filter((violation) => violation.rule === rule.id).length;
  const allowed = (baseline.exceptions ?? []).filter((exception) => exception.rule === rule.id).length;
  return `| \`${rule.id}\` | ${count} | ${allowed} | ${rule.owner} |`;
}).join("\n")}

## New violations (must be zero)

${newViolations.length === 0 ? "_None._" : newViolations.map((violation) => `- \`${violation.from}\` imports \`${violation.to}\` (${violation.rule})`).join("\n")}

## Expired exceptions

${expired.length === 0 ? "_None._" : expired.map((violation) => `- \`${violation.key}\` — expired`).join("\n")}
`,
);

console.log(`Boundary rules: ${RULES.length} · violations ${violations.length} · new ${newViolations.length} · expired ${expired.length}`);
for (const violation of newViolations.slice(0, 15)) {
  console.log(`  NEW ${violation.from} -> ${violation.to} (${violation.rule})`);
}
for (const violation of expired.slice(0, 10)) {
  console.log(`  EXPIRED ${violation.key}`);
}

const problems = [];
if (newViolations.length > 0) problems.push(`${newViolations.length} new boundary violation(s)`);
if (expired.length > 0) problems.push(`${expired.length} expired exception(s)`);
console.log(problems.length === 0 ? "PASS — boundaries within budget" : `FAIL — ${problems.join("; ")}`);
process.exit(problems.length === 0 ? 0 : 1);
