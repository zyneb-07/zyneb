#!/usr/bin/env npx tsx
/** CI/CD Preflight Integration
 *
 *   npm run ci:preflight
 *   npm run ci:preflight -- --json > preflight-report.json
 *
 * Runs `npm run preflight:prod` and exits with the same status code.
 * Designed for GitHub Actions / GitLab CI pipelines.
 *
 * Outputs (stdout, when not --json):
 *   [PREFLIGHT] OK — all checks passed
 *   [PREFLIGHT] BLOCKED — errors or warnings found
 *
 * Outputs (json-only, when --json):
 *   The raw npm run preflight:prod JSON-like text output is passed through.
 *
 * The pipeline step should fail the job when exit code ≠ 0.
 */

import { execSync } from "child_process";

const args = process.argv.slice(2);
const jsonOnly = args.includes("--json");

try {
  // Build the npm command: passes --json if requested
  let cmd = "npm run preflight:prod";
  if (jsonOnly) {
    cmd += " -- --json";
  }

  const output = execSync(cmd, { encoding: "utf8", cwd: process.cwd() });
  process.stdout.write(output);

  // Determine exit status from output text
  const hasErrors = output.includes("Preflight BLOCKED");
  process.exitCode = hasErrors ? 1 : 0;
} catch (err) {
  process.stderr.write(`ci:preflight: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
}