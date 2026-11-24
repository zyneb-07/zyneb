---
owner: build-platform
lastReviewed: 2026-11-23
status: current
evidence: qa-report/governance/sbom.cyclonedx.json
---

# Dependency, license and supply-chain governance (GOV-06)

`node scripts/dependency-audit.mjs` is the source of truth. It writes a
CycloneDX SBOM to `qa-report/governance/sbom.cyclonedx.json` and a full
inventory to `docs/engineering/dependency-inventory.json` on every run.

## Current inventory (2026-11-23)

| Metric | Value |
|---|---|
| Direct runtime dependencies | 64 |
| Direct dev dependencies | 37 |
| Installed packages inspected | 101 |
| Denied licenses without an exception | 0 |
| Unreviewed unused runtime dependencies | 0 |

### Licenses

| License | Packages | Policy |
|---|---|---|
| MIT | 73 | allowed |
| Apache-2.0 | 14 | allowed |
| Apache-2.0 OR MIT | 2 | allowed |
| MIT-0 | 1 | allowed |
| ISC | 3 | allowed |
| BSD-2-Clause | 2 | allowed |
| Zlib | 1 | allowed |
| MPL-2.0 | 3 | weak copyleft — allowed for unmodified libraries |
| Hippocratic-2.1 (`react-leaflet`) | 1 | non-standard — flagged, reviewed |
| `SEE LICENSE IN LICENSE` (`react-apexcharts`) | 1 | **exception required** |

`react-apexcharts` ships a dual-license (free for non-commercial use, paid
licence for commercial products). It is recorded in
`docs/engineering/license-exceptions.json` with owner `product-web`, a reason,
and expiry `2027-03-31`: a commercial licence must be purchased before general
availability.

## Changes made in this cycle

| Change | Reason |
|---|---|
| Removed `swr` | Zero static or textual references; unused |
| Removed `@tanstack/react-query` | Deliberately not used (`lib/client/query-cache.ts` explains the custom cache); unused |
| Moved `stripe` to `dependencies` | Imported by runtime code (`lib/server/payment-integrator.ts`), not a dev tool |
| Moved `pino` to `dependencies` | Imported by runtime code (`lib/server/audit-events.ts`) |
| Added SBOM + license gate | Makes license and supply-chain risk visible on every PR |

`@tanstack/react-virtual`, `@tauri-apps/api` and `workerpool` have no static
reference but are deliberately retained; each has an owner, reason and review
target in `docs/engineering/unused-dependencies.json`. The audit fails for any
unreviewed unused runtime package.

## Automated updates

`.github/dependabot.yml` enables weekly grouped updates for npm and GitHub
Actions. Groups: security, Next/React, Prisma, testing and tooling. Security
updates are always opened, even outside the group schedule.

### CVE service levels

| Severity | Fix or mitigation | Owner |
|---|---|---|
| Critical | 7 days | build-platform |
| High | 30 days | build-platform |
| Medium | 90 days | package owner |
| Low | next scheduled minor | package owner |

The `security` CI job runs `pnpm audit --prod --audit-level=high`; the container
job runs Trivy with `exit-code: 1` for critical/high vulnerabilities.

## New dependency review

Every new **runtime** dependency needs this recorded in the PR:

- [ ] Maintenance: a release in the last six months and an active maintainer
- [ ] Size: bundle impact measured and justified (budget gate in `build`)
- [ ] Security: no open critical/high CVE; `pnpm audit --prod` clean
- [ ] License: on the allowlist, or an expiring exception with an owner
- [ ] Duplication: does not overlap an existing capability without justification
- [ ] Types: ships types or has a maintained `@types` package
- [ ] Alternatives: at least one alternative considered and why it was rejected

## Baseline and exceptions

`license-exceptions.json` and `unused-dependencies.json` are the only sanctioned
escape hatches. Both require `owner`, `reason` and an expiry date; the audit
treats an expired entry as a failure. Do not add a suppression comment instead.
