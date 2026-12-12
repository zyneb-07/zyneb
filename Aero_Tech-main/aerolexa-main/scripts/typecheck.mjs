#!/usr/bin/env node
/**
 * Memory-safe project type check.
 *
 *   npm run typecheck
 *
 * `tsc --noEmit` over this repo in a single process needs well over 2 GB of
 * heap: app routes, components, the generated Prisma client and the test suite
 * all land in one program, and on an 8 GB box with an editor or browser open the
 * process is OOM-killed mid-check — it prints "Terminated" and no diagnostics,
 * which reads like a code failure but is not one.
 *
 * So the same program is checked in slices. Every slice extends the project
 * `tsconfig.json` verbatim (same compilerOptions, same `exclude`), so each file
 * is checked under exactly the settings the single-run check would use; only the
 * size of the graph per process changes. Slices run sequentially.
 *
 *   npm run typecheck:full   # one process, needs >= 4 GB free RAM
 *
 * Two safety properties:
 *   - A source file no slice claims is a hard error, so a new top-level
 *     directory can never silently drop out of type checking.
 *   - A slice that dies without emitting diagnostics (crash/OOM) is reported as
 *     a failure, never as "0 errors".
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sliceConfigPath = path.join(root, "tsconfig.typecheck.json");
const SOURCE_EXTENSIONS = [".ts", ".tsx"];
const SKIP_DIRS = new Set(["node_modules", ".git", ".venv", "coverage", "playwright-report", "test-results", "qa-report"]);

/**
 * Slices, in import-graph order. `owns` receives a repo-relative path such as
 * "app/api/tasks/route.ts" and decides which slice type-checks it.
 * Every slice also includes `types/**` so ambient module declarations apply.
 */
const SLICES = [
  { name: "app/api", owns: (file) => file.startsWith("app/api/") },
  { name: "app/ui", owns: (file) => file.startsWith("app/") || file.startsWith("components/") },
  // Next's generated route validator. It is part of the project program
  // (tsconfig includes .next/types), so a broken route signature fails here.
  { name: "next/types", owns: (file) => file.startsWith(".next/types/") },
  { name: "lib/engine", owns: (file) => file.startsWith("lib/engine/") },
  { name: "lib/server", owns: (file) => file.startsWith("lib/server/") },
  { name: "lib", owns: (file) => file.startsWith("lib/") },
  { name: "generated", owns: (file) => ["generated/", "prisma/", "docs/", "styles/"].some((dir) => file.startsWith(dir)) },
  { name: "tests", owns: (file) => file.startsWith("__tests__/") },
  {
    name: "tooling",
    // Everything else: scripts/, verification/, the standalone api/ helper,
    // types/ (also included in every slice as ambient declarations) and
    // root-level files such as middleware.ts, instrumentation.ts,
    // prisma.config.ts.
    owns: (file) =>
      ["scripts/", "verification/", "api/", "types/"].some((dir) => file.startsWith(dir)) || !file.includes("/"),
  },
];

/** Always part of every slice: Next's global types plus our ambient declares. */
const ALWAYS_INCLUDED = ["next-env.d.ts", "types/**/*.ts"];

function collectSources() {
  const files = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(full);
      } else if (SOURCE_EXTENSIONS.some((ext) => entry.name.endsWith(ext))) {
        files.push(path.relative(root, full).split(path.sep).join("/"));
      }
    }
  }
  walk(root);
  return files;
}

/** Mirrors the compiler's handling of plain-path `exclude` entries. */
function excludedByConfig(relativePath, tsconfig) {
  return (tsconfig.exclude ?? []).some((pattern) => {
    const normalized = pattern.replace(/^\.\//, "");
    if (normalized.includes("*")) return false; // glob excludes stay with tsc
    return relativePath === normalized || relativePath.startsWith(`${normalized}/`);
  });
}

function runSlice(slice) {
  const include = [...ALWAYS_INCLUDED, ...slice.files];
  // `incremental` is inherited as true; slices would otherwise share one
  // .tsbuildinfo file and reuse another slice's program state, silently
  // dropping diagnostics.
  writeFileSync(
    sliceConfigPath,
    `${JSON.stringify({ extends: "./tsconfig.json", compilerOptions: { incremental: false }, include }, null, 2)}\n`,
    "utf8",
  );

  const result = spawnSync("npx", ["tsc", "-p", "tsconfig.typecheck.json", "--noEmit", "--pretty", "false"], {
    cwd: root,
    encoding: "utf8",
    env: process.env.NODE_OPTIONS ? process.env : { ...process.env, NODE_OPTIONS: "--max-old-space-size=3072" },
  });
  if (result.error) throw result.error;

  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  const errors = output
    .split("\n")
    .filter((line) => /\berror TS\d+/.test(line))
    .map((line) => line.trim());
  // Non-zero exit with no parsed diagnostic means tsc itself failed (OOM,
  // crash, bad config) — report that instead of claiming a clean slice.
  if (result.status !== 0 && errors.length === 0) {
    throw new Error(
      `tsc exited with code ${result.status} for slice "${slice.name}" without diagnostics ` +
        `(likely out of memory). Re-run with more free RAM, or split this slice in scripts/typecheck.mjs:\n${output.trim()}`,
    );
  }
  for (const line of errors) console.error(line);
  console.log(`[typecheck] ${slice.name}: ${errors.length} error(s) in ${slice.files.length} file(s)`);
  return errors.length;
}

function main() {
  const tsconfig = JSON.parse(readFileSync(path.join(root, "tsconfig.json"), "utf8"));
  const sources = collectSources().filter((file) => !excludedByConfig(file, tsconfig));

  for (const slice of SLICES) slice.files = [];
  const orphans = [];
  for (const file of sources) {
    const slice = SLICES.find((candidate) => candidate.owns(file));
    if (slice) slice.files.push(file);
    else orphans.push(file);
  }
  if (orphans.length > 0) {
    console.error("No type-check slice covers these files — extend SLICES in scripts/typecheck.mjs:");
    for (const file of orphans.slice(0, 20)) console.error(`  ${file}`);
    process.exit(1);
  }

  const startedAt = Date.now();
  let totalErrors = 0;
  try {
    for (const slice of SLICES) {
      if (slice.files.length === 0) {
        console.log(`[typecheck] ${slice.name}: no sources, skipped`);
        continue;
      }
      totalErrors += runSlice(slice);
    }
  } finally {
    rmSync(sliceConfigPath, { force: true });
    rmSync(path.join(root, "tsconfig.typecheck.tsbuildinfo"), { force: true });
  }

  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  if (totalErrors > 0) {
    console.error(`\n[typecheck] FAILED — ${totalErrors} error(s) in ${seconds}s`);
    process.exit(1);
  }
  console.log(`\n[typecheck] OK — no type errors in ${sources.length} files (${seconds}s)`);
}

main();
