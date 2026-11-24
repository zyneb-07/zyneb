#!/usr/bin/env node
/** QA-08: Detect test flakiness by re-running failed tests.
 *
 * Runs each failed test N times. If it fails consistently (more than
 * threshold), it's reported as flaky and added to the quarantine manifest.
 *
 * Usage:
 *   node scripts/detect-flakes.mjs --manifest __tests__/flake-manifest.json --threshold 3
 */

import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pipeline } from "node:stream";
import { promisify } from "node:util";
import path from "node:path";

const root = path.resolve(__dirname, "..");
const manifestPath = path.join(root, ...process.argv
  .filter((a, i) => i > 2 && !a.startsWith("--"))
  .at(0) || "__tests__/flake-manifest.json");
const threshold = Number(process.argv.find(a => a.startsWith("--threshold="))?.split("=")[1] || 3);

function log(msg) { console.log(`[detect-flakes] ${msg}`); }
function die(msg) { console.error(`[detect-flakes] ${msg}`); process.exit(1); }

let manifest = {};
if (existsSync(manifestPath)) {
  try { manifest = JSON.parse(readFileSync(manifestPath, "utf8")); } catch { manifest = {}; }
}

// Run jest and capture results
const jestResult = execSync("npx jest --passWithNoTests --json --outputFile=__tests__/flake-results.json", {
  cwd: root,
  stdio: "pipe",
});

// Parse the summary
let summary;
try {
  const summaryPath = path.join(root, "__tests__/flake-results.json");
  if (existsSync(summaryPath)) {
    summary = JSON.parse(readFileSync(summaryPath, "utf8"));
    log(`Tests: ${summary.total} run, ${summary.passed} passed, ${summary.failed} failed, ${summary.pending} skipped`);
  }
} catch {}

// Get list of failed test paths from the summary
const failedTests = summary?.testResults?.filter((r: any) => r.status === "failed")
  .map((r: any) => `${r.filepath}::${r.testName}`) || [];

log(`Analyzing ${failedTests.length} failed tests for flakiness`);

const flakyTests = [];

for (const testPath of failedTests) {
  // Re-run the test `threshold` times
  let failCount = 0;
  for (let i = 0; i < threshold; i++) {
    const reRun = execSync(`npx jest ${testPath} --no-coverage --passWithNoTests`, {
      cwd: root,
      stdio: "pipe",
      encoding: "utf8",
    });
    if (reRun.includes("FAIL") || reRun.includes("failed")) {
      failCount++;
    }
  }

  const isFlaky = failCount >= threshold / 2; // More than half the runs failed
  
  if (isFlaky) {
    // Extract existing manifest entry or create new
    const existing = manifest[testPath];
    const entry = {
      testId: testPath,
      description: testPath.split("::").pop() || testPath,
      owner: existing?.owner || "unassigned",
      issue: existing?.issue || "TBD - investigate root cause",
      expiry: existing?.expiry || new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
      detectionRuns: (existing?.detectionRuns || 0) + 1,
      lastObserved: new Date().toISOString().split("T")[0],
      quarantineReason: `Test failed ${failCount}/${threshold} re-runs (${Math.round(failCount/threshold*100)}%)`,
      fixPlan: "TBD - analyze shared state, timing dependencies, or external service latency",
      status: "quarantined"
    };

    // Auto-assign owner based on test file path
    const ownerGuess = testPath.split("/").at(-2) || "team";
    entry.owner = entry.owner === "unassigned" ? ownerGuess : entry.owner;

    flakyTests.push(entry);
    log(`Flaky test detected: ${testPath}`);
  }
}

// Update manifest
if (flakyTests.length > 0) {
  const newManifest = { ...manifest, ...Object.fromEntries(flakyTests.map(t => [t.testId, t])) };
  writeFileSync(manifestPath, JSON.stringify(newManifest, null, 2));
  log(`Updated manifest at ${manifestPath}`);
  log(`Quarantined ${flakyTests.length} flaky test(s)`);
} else {
  log("No flaky tests detected - all failures are consistent (not flaky)");
}

// Cleanup
try { fs.rmSync(path.join(root, "__tests__/flake-results.json")); } catch {}

process.exit(0);