#!/usr/bin/env node
/**
 * GOV-05 — inventory dialect-specific SQL and provider branches.
 *
 * Produces a machine-readable inventory of every raw SQL call, every
 * `Unsafe` variant, and every provider conditional. It does not rewrite code;
 * it gives the audit a countable surface and fails when a new `Unsafe` call
 * appears outside the baselined set.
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
const outputPath = path.join(root, "docs/engineering/dialect-inventory.json");
const baselinePath = path.join(root, "docs/engineering/dialect-baseline.json");

const files = ["lib", "app", "scripts"].flatMap((dir) =>
  walk(path.join(root, dir), { extensions: [".ts", ".tsx", ".mts", ".mjs"] }),
);

const sql = [];
const providerBranches = [];
for (const file of files) {
  const relative = rel(root, file);
  readText(file)
    .split("\n")
    .forEach((line, index) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("*")) return;
      if (/\$(queryRaw|executeRaw)/.test(trimmed)) {
        const kind = /Unsafe/.test(trimmed)
          ? "unsafe"
          : /\$(queryRaw|executeRaw)`/.test(trimmed)
            ? "tagged"
            : "parameterized";
        sql.push({
          file: relative,
          line: index + 1,
          kind,
          call: trimmed.slice(0, 200),
          owner: relative.includes("/engine/") ? "engine-platform" : "server-platform",
        });
      }
      if (/provider\s*(?:===|!==|==|!=)\s*["'](?:postgresql|postgres|sqlite|mysql|mongodb)["']/.test(trimmed) ||
          /["'](?:postgresql|postgres|sqlite)["']\s*(?:===|!==|==|!=)\s*provider/.test(trimmed)) {
        providerBranches.push({ file: relative, line: index + 1, branch: trimmed.slice(0, 200) });
      }
    });
}

const byKind = {};
for (const entry of sql) byKind[entry.kind] = (byKind[entry.kind] ?? 0) + 1;

const current = {
  schemaVersion: 1,
  rawSql: sql.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line),
  providerBranches: providerBranches.sort(
    (a, b) => a.file.localeCompare(b.file) || a.line - b.line,
  ),
  byKind,
  providerFiles: [...new Set(providerBranches.map((branch) => branch.file))].sort(),
};
writeJson(outputPath, current);

const baseline = readJson(baselinePath, { unsafe: null });
const unsafe = sql.filter((entry) => entry.kind === "unsafe");
const knownUnsafe = new Set(
  baseline.unsafe ?? unsafe.map((entry) => `${entry.file}:${entry.line}`),
);
const newUnsafe = unsafe.filter((entry) => !knownUnsafe.has(`${entry.file}:${entry.line}`));

if (flags["update-baseline"]) {
  writeJson(baselinePath, {
    schemaVersion: 1,
    note: "Unsafe raw-SQL call sites exist only at these reviewed locations; new ones fail CI.",
    unsafe: unsafe.map((entry) => `${entry.file}:${entry.line}`).sort(),
  });
  console.log(`Baseline written with ${unsafe.length} unsafe call site(s).`);
}

console.log(
  formatTable(
    [
      ["raw SQL statements", sql.length],
      ["unsafe (unparameterised)", unsafe.length],
      ["provider branches", providerBranches.length],
      ["files with provider branches", current.providerFiles.length],
    ],
    ["Signal", "Count"],
  ),
);
for (const entry of newUnsafe) {
  console.log(`  NEW unsafe SQL ${entry.file}:${entry.line} — ${entry.call}`);
}
const problems = newUnsafe.length > 0 ? [`${newUnsafe.length} new unsafe SQL call(s)`] : [];
console.log(problems.length === 0 ? "PASS — raw SQL inventory within baseline" : `FAIL — ${problems.join("; ")}`);
process.exit(problems.length === 0 ? 0 : 1);
