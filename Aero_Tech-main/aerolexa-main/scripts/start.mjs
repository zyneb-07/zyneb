#!/usr/bin/env node
/**
 * Production start:
 *
 *   npm run start
 *
 * Applies pending migrations (idempotent) and boots the compiled Next.js
 * server. Requires a prior `npm run build`. Secrets come from the process
 * environment — never from a committed file.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

// Keep the in-browser SQL engine's wasm/worker assets in public/duckdb fresh.
await import("./copy-duckdb-assets.mjs");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: root, stdio: "inherit", env: process.env });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited with code ${code}`))));
  });
}

try {
  // OPS-06: migrations belong to the dedicated locked Job, not to every app
  // replica. Keep the legacy in-process path behind an explicit opt-in for
  // single-node installs that cannot run a separate job.
  if (process.env.RUN_MIGRATIONS_ON_BOOT === "true") {
    console.log("[start] RUN_MIGRATIONS_ON_BOOT=true — applying migrations with the locked runner…");
    await run("node", ["scripts/migrate-deploy.mjs"]);
    console.log("[start] Migrations up to date.");
  } else {
    console.log("[start] Skipping migrations (the deploy runs the locked migration Job first).");
  }
  console.log("[start] Starting server…");
  const child = spawn("npx", ["next", "start"], { cwd: root, stdio: "inherit", env: process.env });
  child.on("error", (err) => {
    console.error("[start] Failed to start Next.js:", err.message);
    process.exit(1);
  });
  child.on("close", (code) => process.exit(code ?? 0));
  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.on(sig, () => child.kill(sig));
  }
} catch (err) {
  console.error("[start] Migration failed:", err.message);
  process.exit(1);
}
