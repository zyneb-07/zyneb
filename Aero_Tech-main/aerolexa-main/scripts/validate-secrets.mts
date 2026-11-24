/**
 * Deploy-gate secret validation (OPS-08).
 *
 *   npm run secrets:validate
 *   npm run secrets:validate -- --json
 *
 * Checks presence, format, placeholders, paired credentials and file
 * permissions. Prints variable NAMES only — never values — and exits non-zero
 * when a required secret is missing or malformed, so the deploy fails here
 * rather than at the first customer request.
 */

import "dotenv/config";

import { formatSecretReport, validateSecrets } from "../lib/server/secret-preflight";

const json = process.argv.includes("--json");
const report = validateSecrets(process.env);

if (json) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  process.stdout.write(`${formatSecretReport(report)}\n`);
}

process.exitCode = report.ok ? 0 : 1;
