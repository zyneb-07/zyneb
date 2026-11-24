#!/usr/bin/env node
/**
 * GOV-02 — technical-debt marker inventory.
 *
 * Scans source files for TODO/FIXME/HACK/XXX, stub, prototype, "not
 * implemented" and simulation markers, classifies each one, and fails when the
 * compliance or security categories grow past the committed baseline.
 *
 * Usage:
 *   node scripts/debt-counter.mjs                  # gate (fails on growth)
 *   node scripts/debt-counter.mjs --update-baseline
 *   node scripts/debt-counter.mjs --json           # machine-readable summary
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
const baselinePath = path.join(
  root,
  String(flags.baseline ?? "docs/engineering/technical-debt-baseline.json"),
);
const outputPath = path.join(root, "qa-report/governance/technical-debt-current.json");

const OWNER_BY_DOMAIN = {
  "lib/server": "server-platform",
  "lib/engine": "engine-platform",
  "app/api": "api-platform",
  app: "product-web",
  components: "product-web",
  prisma: "data-platform",
  scripts: "build-platform",
  mobile: "mobile",
  types: "platform-architecture",
  api: "api-platform",
};

const MARKER_PATTERNS = [
  { marker: "TODO", pattern: /\bTODO\b/i },
  { marker: "FIXME", pattern: /\bFIXME\b/i },
  { marker: "HACK", pattern: /\bHACK\b/i },
  { marker: "XXX", pattern: /\bXXX\b/i },
  { marker: "not implemented", pattern: /not\s+implemented/i },
  { marker: "stub", pattern: /\bstub(s|bed)?\b/i },
  { marker: "prototype", pattern: /\bprototype\b/i },
  { marker: "simulation", pattern: /\bsimulation\b/i },
];

const COMPLIANCE_PATH =
  /(^|\/)(gst|dsc|filing|filings|compliance|rls|tenancy|tenant|audit|dpdp|privacy)/i;
const SECURITY_PATH = /(^|\/)(auth|security|secrets?|crypto|encrypt|csrf)/i;
const COMPLIANCE_TEXT =
  /\b(gst|gstn|dsc|filing|compliance|rls|dpdp|privacy|statutory|audit trail|e-?sign)\b/i;
const SECURITY_TEXT = /\b(secret|credential|token|encrypt|csrf|xss|injection|auth)\b/i;
const INTENTIONAL_TEXT =
  /(intentional|prototype-grade|known limitation|deferred|not required|optional adapter|honestly labeled)/i;

const codeDirs = ["lib", "app", "components", "scripts", "prisma", "mobile", "types", "api"];
// The governance tooling deliberately contains the marker words; it is not
// technical debt and must not count itself.
const SELF = new Set([
  "scripts/debt-counter.mjs",
  "scripts/type-escape-audit.mjs",
  "scripts/prisma-lint.mjs",
  "scripts/boundary-check.mjs",
  "scripts/dialect-audit.mjs",
  "scripts/dependency-audit.mjs",
  "scripts/docs-check.mjs",
  "scripts/debt-report.mjs",
  "scripts/architecture-map.mjs",
  "scripts/lib/governance.mjs",
]);
const files = codeDirs
  .flatMap((dir) =>
    walk(path.join(root, dir), { extensions: [".ts", ".tsx", ".mts", ".js", ".mjs"] }),
  )
  .filter((file) => !SELF.has(rel(root, file)));

/** Owners: exact domain first, then the owning top-level directory. */
function ownerFor(domain, relative) {
  if (OWNER_BY_DOMAIN[domain]) return OWNER_BY_DOMAIN[domain];
  const top = relative.split("/")[0];
  return (
    {
      lib: "server-platform",
      app: "product-web",
      components: "product-web",
      prisma: "data-platform",
      scripts: "build-platform",
      mobile: "mobile",
      types: "platform-architecture",
      api: "api-platform",
    }[top] ?? "platform-architecture"
  );
}

const entries = [];
for (const file of files) {
  const relative = rel(root, file);
  const domain = domainOf(relative);
  const lines = readText(file).split("\n");
  lines.forEach((line, index) => {
    if (/^\s*(\/\/|\*|#)\s*(eslint|prettier|@ts)/.test(line)) return;
    for (const { marker, pattern } of MARKER_PATTERNS) {
      if (!pattern.test(line)) continue;
      const snippet = line.trim().slice(0, 160);
      const lower = snippet.toLowerCase();
      const intentional =
        INTENTIONAL_TEXT.test(snippet) ||
        (lower.includes("stub") &&
          (lower.includes("intentional") || lower.includes("only") || lower.includes("optional")));

      let category;
      // A `simulation` status label is an honest capability disclosure, not a
      // hidden gap. Unresolved markers in the same line still count as debt.
      if (marker === "simulation" && !/\b(TODO|FIXME|HACK|XXX)\b|not\s+implemented/i.test(line)) {
        category = "intentional-stub";
      } else if (intentional) category = "intentional-stub";
      else if (COMPLIANCE_TEXT.test(snippet) || COMPLIANCE_PATH.test(relative))
        category = "compliance";
      else if (SECURITY_TEXT.test(snippet) || SECURITY_PATH.test(relative)) category = "security";
      else if (marker === "stub" || marker === "prototype" || marker === "simulation")
        category = "maintenance";
      else category = "correctness";

      const severity =
        category === "compliance"
          ? COMPLIANCE_PATH.test(relative)
            ? "critical"
            : "high"
          : category === "security"
            ? "high"
            : category === "correctness"
              ? marker === "TODO" || marker === "HACK"
                ? "medium"
                : "high"
              : category === "intentional-stub"
                ? "low"
                : "medium";

      entries.push({
        file: relative,
        line: index + 1,
        marker,
        snippet,
        domain,
        category,
        severity,
        owner: ownerFor(domain, relative),
        intentional: category === "intentional-stub",
      });
      break;
    }
  });
}

const byCategory = {};
const bySeverity = {};
const byDomain = {};
for (const entry of entries) {
  byCategory[entry.category] = (byCategory[entry.category] ?? 0) + 1;
  bySeverity[entry.severity] = (bySeverity[entry.severity] ?? 0) + 1;
  byDomain[entry.domain] = (byDomain[entry.domain] ?? 0) + 1;
}

const current = {
  schemaVersion: 1,
  total: entries.length,
  byCategory,
  bySeverity,
  byDomain,
  entries: entries.sort(
    (a, b) =>
      a.category.localeCompare(b.category) ||
      a.file.localeCompare(b.file) ||
      a.line - b.line,
  ),
};

const baseline = readJson(baselinePath, { byCategory: {}, bySeverity: {} });

if (flags["update-baseline"]) {
  writeJson(baselinePath, {
    schemaVersion: 1,
    note: "Ratchet baseline. Lower the numbers as debt is paid; raising them needs a reviewed PR.",
    byCategory,
    bySeverity,
  });
  console.log(`Baseline written to ${path.relative(root, baselinePath)}`);
} else {
  writeJson(outputPath, current);
}

const complianceBaseline = baseline.byCategory?.compliance ?? current.byCategory.compliance ?? 0;
const securityBaseline = baseline.byCategory?.security ?? current.byCategory.security ?? 0;
const complianceCurrent = current.byCategory.compliance ?? 0;
const securityCurrent = current.byCategory.security ?? 0;
const unowned = entries.filter((entry) => entry.owner === "unassigned");

const problems = [];
if (complianceCurrent > complianceBaseline) {
  problems.push(`compliance markers grew: ${complianceBaseline} → ${complianceCurrent}`);
}
if (securityCurrent > securityBaseline) {
  problems.push(`security markers grew: ${securityBaseline} → ${securityCurrent}`);
}
if (unowned.length > 0) problems.push(`${unowned.length} marker(s) have no owner`);

if (flags.json) {
  console.log(JSON.stringify(current, null, 2));
} else {
  console.log(
    formatTable(
      Object.entries(byCategory).sort(([a], [b]) => a.localeCompare(b)),
      ["Category", "Count"],
    ),
  );
  console.log("");
  console.log(
    formatTable(
      Object.entries(byDomain).sort(([a], [b]) => a.localeCompare(b)),
      ["Domain", "Markers"],
    ),
  );
  console.log(
    `\nTotal ${current.total} markers · compliance ${complianceCurrent}/${complianceBaseline} · security ${securityCurrent}/${securityBaseline}`,
  );
  if (problems.length === 0) console.log("PASS — no compliance-critical debt growth");
  else for (const problem of problems) console.log(`FAIL — ${problem}`);
}

process.exit(problems.length === 0 ? 0 : 1);
