/**
 * Shared helpers for the engineering-governance gates (GOV-01..GOV-10).
 *
 * Deterministic by design: every artifact this tooling writes is sorted, so a
 * re-run with no repository change produces byte-identical output. That is what
 * lets CI diff snapshots instead of merely printing a number.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

const DEFAULT_SKIP = new Set([
  "node_modules",
  ".git",
  ".next",
  "coverage",
  "qa-report",
  "test-results",
  "playwright-report",
  "public",
  "data",
  "dist",
  "out",
  ".venv",
  "generated",
  "migrations",
  "migrations-postgres",
  "migrations-sqlite",
  "migrations_sqlite_archive",
]);

/** Parse `--flag value` / `--flag` pairs. */
export function parseArgs(argv = process.argv.slice(2)) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags[key] = next;
      i += 1;
    } else {
      flags[key] = true;
    }
  }
  return flags;
}

export function resolveRoot(flags) {
  return flags.root ? path.resolve(String(flags.root)) : REPO_ROOT;
}

/** Recursively list files under `dir`, filtered by extension set. */
export function walk(dir, { extensions, skip = DEFAULT_SKIP } = {}) {
  if (!existsSync(dir)) return [];
  const out = [];
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      if (entry.isDirectory()) {
        if (skip.has(entry.name)) continue;
        stack.push(path.join(current, entry.name));
      } else if (entry.isFile()) {
        if (extensions && !extensions.some((ext) => entry.name.endsWith(ext))) {
          continue;
        }
        out.push(path.join(current, entry.name));
      }
    }
  }
  return out.sort();
}

export function rel(root, file) {
  return path.relative(root, file).split(path.sep).join("/");
}

export function readText(file) {
  return readFileSync(file, "utf8");
}

export function readJson(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

/** JSON.stringify with recursively sorted object keys. */
export function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function writeJson(file, value) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(JSON.parse(stableStringify(value)), null, 2)}\n`);
}

export function writeText(file, value) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, value.endsWith("\n") ? value : `${value}\n`);
}

export function isFile(file) {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

/** Extract every module specifier from import/require/dynamic-import syntax. */
export function importSpecifiers(source) {
  const found = [];
  const patterns = [
    /\bfrom\s+["']([^"']+)["']/g,
    /\brequire\(\s*["']([^"']+)["']\s*\)/g,
    /\bimport\(\s*["']([^"']+)["']\s*\)/g,
    /^\s*import\s+["']([^"']+)["']/gm,
  ];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(source)) !== null) {
      found.push(match[1]);
    }
  }
  return found;
}

/** Resolve a specifier to a repo-relative path, or null for packages. */
export function resolveSpecifier(spec, fromFile, root) {
  let base;
  if (spec.startsWith("@/")) {
    base = path.join(root, spec.slice(2));
  } else if (spec.startsWith(".")) {
    base = path.resolve(path.dirname(fromFile), spec);
  } else {
    return null;
  }
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mts`,
    `${base}.js`,
    `${base}.mjs`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
    path.join(base, "index.js"),
  ];
  for (const candidate of candidates) {
    if (isFile(candidate)) return rel(root, candidate);
  }
  return null;
}

/** First path segment + second segment, e.g. `lib/server`. */
export function domainOf(file) {
  const parts = file.split("/");
  if (parts[0] === "lib" || parts[0] === "app" || parts[0] === "components") {
    return parts.length > 2 ? `${parts[0]}/${parts[1]}` : parts[0];
  }
  return parts[0];
}

export function formatTable(rows, headers) {
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => String(row[index] ?? "").length)),
  );
  const line = (cells) =>
    cells
      .map((cell, index) => String(cell ?? "").padEnd(widths[index]))
      .join("  ")
      .trimEnd();
  return [line(headers), widths.map((width) => "-".repeat(width)).join("  "), ...rows.map(line)].join(
    "\n",
  );
}

export function printResult(title, passed, lines) {
  console.log(`\n${passed ? "PASS" : "FAIL"} — ${title}`);
  for (const line of lines) console.log(`  ${line}`);
}
