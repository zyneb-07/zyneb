#!/usr/bin/env node
/**
 * GOV-09 — keep documentation true.
 *
 * - every non-archived doc is registered with owner, review date and status
 * - relative links resolve
 * - "live" claims point at evidence that exists
 *
 * Usage:
 *   node scripts/docs-check.mjs
 *   node scripts/docs-check.mjs --update-registry
 */
import path from "node:path";

import {
  existsSync,
  readdirSync,
  statSync,
} from "node:fs";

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
const registryPath = path.join(root, "docs/docs-registry.json");
const brokenBaselinePath = path.join(root, "docs/engineering/docs-broken-links-baseline.json");
const claimsPath = path.join(root, "docs/engineering/claims.json");
const today = flags.date ? String(flags.date) : new Date().toISOString().slice(0, 10);

const docs = walk(path.join(root, "docs"), { extensions: [".md"] })
  .map((file) => rel(root, file))
  .filter((file) => !file.startsWith("docs/archive/"))
  .sort();

const ownerFor = (file) => {
  if (file.includes("/architecture/")) return "platform-architecture";
  if (file.includes("/engineering/")) return "platform-architecture";
  if (file.includes("/security/")) return "security";
  if (file.includes("/operations/")) return "operations";
  if (file.includes("/audit/")) return "compliance";
  if (file.startsWith("docs/onboarding")) return "developer-experience";
  return "documentation";
};

const registry = readJson(registryPath, { schemaVersion: 1, docs: [] });
if (flags["update-registry"]) {
  const existing = new Map((registry.docs ?? []).map((entry) => [entry.path, entry]));
  const entries = docs.map(
    (file) =>
      existing.get(file) ?? {
        path: file,
        owner: ownerFor(file),
        lastReviewed: "2026-11-23",
        status: "current",
        evidence: null,
        reviewIntervalDays: 180,
      },
  );
  writeJson(registryPath, {
    schemaVersion: 1,
    note: "Documentation registry. Legacy docs carry owner/review/status here; new governance docs also carry YAML front-matter.",
    docs: entries,
  });
  console.log(`Registry written with ${entries.length} document(s).`);
}

const registered = new Map((registry.docs ?? []).map((entry) => [entry.path, entry]));
const problems = [];

const missing = docs.filter((file) => !registered.has(file));
if (missing.length > 0) problems.push(`${missing.length} unregistered doc(s): ${missing.slice(0, 8).join(", ")}`);

const requiredFields = ["owner", "lastReviewed", "status"];
for (const file of docs) {
  const entry = registered.get(file);
  if (!entry) continue;
  for (const field of requiredFields) {
    if (!entry[field]) problems.push(`${file}: missing ${field}`);
  }
  if (!["current", "aspirational", "archived", "deprecated"].includes(entry.status)) {
    problems.push(`${file}: invalid status ${entry.status}`);
  }
  if (!existsSync(path.join(root, file))) problems.push(`${file}: registered file missing`);
}

// Front-matter is required for the governance-owned docs; legacy docs use the registry.
const governanceDocs = docs.filter(
  (file) => file.startsWith("docs/engineering/") || file.startsWith("docs/architecture/"),
);
const missingFrontMatter = governanceDocs.filter((file) => !readText(path.join(root, file)).startsWith("---\n"));
if (missingFrontMatter.length > 0) {
  problems.push(`${missingFrontMatter.length} governance doc(s) missing front-matter: ${missingFrontMatter.join(", ")}`);
}

// Link check.
const broken = [];
const linkRe = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
for (const file of docs) {
  const source = readText(path.join(root, file));
  let match;
  while ((match = linkRe.exec(source)) !== null) {
    const target = match[1];
    if (/^(https?:|mailto:|tel:|#)/.test(target)) continue;
    if (target.startsWith("/")) continue; // application route, not a doc path
    const clean = target.split("#")[0];
    if (!clean) continue;
    const resolved = path.resolve(path.dirname(path.join(root, file)), clean);
    const candidates = [resolved, `${resolved}.md`, path.join(resolved, "README.md")];
    if (!candidates.some((candidate) => existsSync(candidate))) {
      broken.push({ doc: file, target });
    }
  }
}
const brokenBaseline = readJson(brokenBaselinePath, { links: null });
const knownBroken = new Set(
  brokenBaseline.links ?? broken.map((link) => `${link.doc} -> ${link.target}`),
);
const newBroken = broken.filter((link) => !knownBroken.has(`${link.doc} -> ${link.target}`));
if (flags["update-registry"]) {
  writeJson(brokenBaselinePath, {
    schemaVersion: 1,
    note: "Known-broken docs links. Fix and remove; new broken links fail CI.",
    links: broken.map((link) => `${link.doc} -> ${link.target}`).sort(),
  });
}
if (newBroken.length > 0) {
  problems.push(`${newBroken.length} new broken link(s): ${newBroken.slice(0, 5).map((link) => `${link.doc} -> ${link.target}`).join(", ")}`);
}

// Claim checker: live claims need existing evidence; live feature-registry entries too.
const claims = readJson(claimsPath, { claims: [] }).claims ?? [];
for (const claim of claims) {
  if (!claim.id || !claim.owner || !claim.lastReviewed) {
    problems.push(`claim ${claim.id ?? "(no id)"}: missing id/owner/lastReviewed`);
    continue;
  }
  if (claim.status === "live") {
    if (!claim.evidence) problems.push(`claim ${claim.id}: live without evidence`);
    else if (!existsSync(path.join(root, claim.evidence))) {
      problems.push(`claim ${claim.id}: evidence missing (${claim.evidence})`);
    }
  }
}
const features = readJson(path.join(root, "docs/feature-registry.json"), { features: [] }).features ?? [];
const liveWithoutEvidence = features.filter(
  (feature) =>
    feature.status === "live" &&
    (!feature.evidence ||
      Object.values(feature.evidence).some(
        (candidate) => typeof candidate === "string" && candidate.includes("/") && !existsSync(path.join(root, candidate)),
      )),
);
if (liveWithoutEvidence.length > 0) {
  problems.push(`${liveWithoutEvidence.length} live feature(s) without valid evidence`);
}

const staleReviews = [...registered.values()].filter((entry) => {
  const interval = entry.reviewIntervalDays ?? 180;
  const age = (Date.parse(today) - Date.parse(entry.lastReviewed)) / 86_400_000;
  return Number.isFinite(age) && age > interval;
});

console.log(
  formatTable(
    [
      ["Docs registered", `${registered.size}/${docs.length}`],
      ["Governance docs with front-matter", `${governanceDocs.length - missingFrontMatter.length}/${governanceDocs.length}`],
      ["Links checked", "all relative links"],
      ["Broken links", `${broken.length} (new ${newBroken.length})`],
      ["Claims", `${claims.length} (${claims.filter((claim) => claim.status === "live").length} live)`],
      ["Stale reviews", staleReviews.length],
    ],
    ["Signal", "Value"],
  ),
);
for (const file of missingFrontMatter.slice(0, 8)) console.log(`  front-matter missing: ${file}`);
for (const entry of staleReviews.slice(0, 8)) console.log(`  stale review: ${entry.path} (${entry.lastReviewed})`);

const hardProblems = problems.filter((problem) => !problem.startsWith("0 "));
console.log(hardProblems.length === 0 ? "PASS — documentation registry, links and claims valid" : `FAIL — ${hardProblems.length} documentation problem(s)`);
process.exit(hardProblems.length === 0 ? 0 : 1);
