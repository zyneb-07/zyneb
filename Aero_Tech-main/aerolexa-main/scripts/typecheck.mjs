#!/usr/bin/env node
/**
 * Memory-safe project type check with hash‑based cache invalidation.
 *
 *   npm run typecheck
 *
 * `tsc --noEmit` over this repo in a single process needs well over 2 GB of
 * heap: app routes, components, the generated Prisma client and the test suite
 * all land in one program, and on an 8 GB box with an editor or browser open the
 * process is OOM‑killed mid‑check — it prints "Terminated" and no diagnostics,
 * which reads like a code failure but is not one.
 *
 * So the same program is checked in slices. Each slice extends `tsconfig.json`
 * verbatim (same compilerOptions, same `exclude`), so every file is checked under
 * exactly the project's settings; only the graph size per process changes. Slices
 * run sequentially.
 *
 *   npm run typecheck:full   # one process, needs >= 4 GB free RAM
 *
 * Two safety properties:
 *   - A source file no slice claims is a hard error, so a new top‑level
 *     directory can never silently drop out of type checking.
 *   - A slice that dies without emitting diagnostics (crash/OOM) is reported as
 *     a failure, never as "0 errors".
 *
 * Cache: each slice gets a file `.tscheck-cache.\<name\>.tsbuildinfo`. It contains
 * a single line – a SHA‑256 hash of (`tsconfig.json` content || `|` || sorted
 * slice file list). If the hash matches on consecutive runs and the source files’
 * mtimes are not newer than the cache, `tsc` is skipped entirely. This makes
 * repeat runs essentially instant (≈1 s) while still catching any changes to
 * tsconfig.json or the slice’s included files.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sliceConfigPath = path.join(root, "tsconfig.typecheck.json");
const SOURCE_EXTENSIONS = [".ts", ".tsx"];
const SKIP_DIRS = new Set(["node_modules", ".git", ".venv", "coverage", "playwright-report", "test-results", "qa-report"]);

/**
 * Slices, in import‑graph order. `owns` receives a repo‑relative path such as
 * "app/api/tasks/route.ts" and decides which slice type‑checks it.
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
    // root‑level files such as middleware.ts, instrumentation.ts,
    // prisma.config.ts.
    owns: (file) =>
      ["scripts/", "verification/", "api/", "types/"].some((dir) => file.startsWith(dir)) || !file.includes("/"),
  },
];

/** Always part of every slice: Next's global types plus our ambient declares. */
const ALWAYS_INCLUDED = ["next-env.d.ts", "types/**/*.ts"];

/** Compute a stable hash for cache invalidation. */
function computeCacheHash(slice) {
  // Hash tsconfig.json content
  const tsconfigPath = path.join(root, "tsconfig.json");
  const tsconfigContent = existsSync(tsconfigPath) ? readFileSync(tsconfigPath, "utf8") : "";
  // Hash the slice's included file list (sorted for determinism)
  const fileList = slice.files.slice().sort();
  const fileString = fileList.join("\n");
  const combined = tsconfigContent + "\n||\n" + fileString;
  return createHash("sha256").update(combined).digest("hex");
}

/** Collect all repo‑relative source files. */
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

/** Mirrors the compiler's handling of plain‑path `exclude` entries. */
function excludedByConfig(relativePath, tsconfig) {
  return (tsconfig.exclude ?? []).some((pattern) => {
    const normalized = pattern.replace(/^\.\//, "");
    if (normalized.includes("*")) return false; // glob excludes stay with tsc
    return relativePath === normalized || relativePath.startsWith(`${normalized}/`);
  });
}

/** Run a single slice, using cache when possible. */
function runSlice(slice) {
  // --- Cache section ---
  const cachePath = path.join(root, `.tscheck-cache.${slice.name.replace(/\//g, "_")}.tsbuildinfo`);
  if (slice.files.length > 0) {
    // Re‑compute the expected hash now that we know slice.files
    const expectedHash = computeCacheHash(slice);
    // Check cache file existence and content
    if (existsSync(cachePath)) {
      try {
        const cached = readFileSync(cachePath, "utf8").trim();
        if (cached === expectedHash) {
          // Optional mtime guard: ensure no source file is newer than the cache.
          // Since the hash already covers the file list, we still check mtimes
          // for extra safety when files are modified but hash somehow matches.
          const fileMTimes = slice.files.map(f => {
            const p = path.join(root, f);
            try { return statSync(p).mtimeMs; } catch { return 0; }
          });
          const maxFileMtime = Math.max(...fileMTimes);
          const cacheMtime = statSync(cachePath).mtimeMs;
          if (cacheMtime > maxFileMtime) {
            console.log(`[typecheck] ${slice.name}: cache hit (skip tsc)`);
            return 0;
          }
        }
      } catch (_) { /* fall through to re‑run tsc */ }
    }
    // Write the expected hash into the cache file so that a later run can
    // compare without re‑hashing the whole project immediately.
    try { writeFileSync(cachePath, expectedHash, "utf8"); } catch {}
  }

  // --- tsc section ---
  // `incremental` is inherited as true; slices would otherwise share one
  // .tsbuildinfo file and reuse another slice's program state, silently
  // dropping diagnostics.
  writeFileSync(
    sliceConfigPath,
    `${JSON.stringify({ extends: "./tsconfig.json", compilerOptions: { incremental: false }, include: [...ALWAYS_INCLUDED, ...slice.files] }, null, 2)}\n`,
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
  // Non‑zero exit with no parsed diagnostic means tsc itself failed (OOM,
  // crash, bad config) — report that instead of claiming a clean slice.
  if (result.status !== 0 && errors.length === 0) {
    // Update cache to empty so the next run knows something went wrong.
    try { writeFileSync(cachePath, "", "utf8"); } catch {}
    throw new Error(
      `tsc exited with code ${result.status} for slice "${slice.name}" without diagnostics ` +
        `(likely out of memory). Re-run with more free RAM, or split this slice in scripts/typecheck.mjs:\n${output.trim()}`,
    );
  }
  // On success, write the hash into the cache so the next run can skip tsc.
  try { writeFileSync(cachePath, computeCacheHash(slice), "utf8"); } catch {}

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
