# Domain 19 — Engineering Governance and Maintainability

**Verified baseline.** 147 Prisma models, 395 API routes, 80 pages, 570 `lib/` files (blueprint), 374 test files, 37 SQLite + 37 PostgreSQL migration directories. `npx tsc --noEmit` exits 0 (verified). TypeScript is strict in `tsconfig.json` (verify exact flags). No coverage threshold. `scripts/tenancy-audit.mts`, `docs/ARCHITECTURE.md`, and `docs/hex-gap-analysis.md` exist. The blueprint reports 234 stub/prototype markers (not re-counted here).

Governance must reduce change amplification without freezing delivery. Prefer small, enforced rules over large refactors.

---

<a id="gov-01"></a>

### GOV-01 — Map the codebase architecture and ownership

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **ARCH-01, ARCH-05** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `docs/ARCHITECTURE.md`, `docs/hex-gap-analysis.md`, directory structure, and import graphs. Identify the top 30 modules by fan-in/fan-out and the routes/services that change together. Determine where documentation is stale.

**C. Problem definition.** New engineers cannot build a mental model, and key-person risk is high. Expected behaviour: a current architecture map with contexts, data flows, ownership and critical paths.

**D. Implementation instructions.** Produce `docs/architecture/overview.md` with a C4-style context/container/component view, request flow for GST filing and DSC sign-off, data ownership per model group, and top module owners. Generate the import graph with an existing tool or a script; commit the generated diagram. Mark deprecated paths. Link to ADRs and runbooks. Do not restructure code.

**E. Testing strategy.** Link check; import-graph generation deterministic; map covers all top-level directories. Review by a second engineer for accuracy.

**F. Acceptance criteria.**
- [ ] The map covers app, lib, components, prisma, scripts and deployment.
- [ ] Critical compliance flows are traced end to end.
- [ ] Top 30 modules have owners.
- [ ] Deprecated paths are marked.
- [ ] Links to ADRs/runbooks resolve.
- [ ] A non-author can navigate the codebase using the map.

**G. Evidence and reporting.** Report map sections, diagrams, owners, and areas that remain unclear.

---

<a id="gov-02"></a>

### GOV-02 — Build and burn down a technical-debt inventory

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **GOV-01** · External **none** · Wave **2**

**B. Context and repository investigation.** Count and categorize `TODO`, `FIXME`, `stub`, `prototype`, `not implemented`, `simulation` markers. Cross-check with the capability scorecard and the blueprint. Include structural debt: duplicate reconciliation paths, 147-model schema, unwrapped routes, missing tests, hard-coded values.

**C. Problem definition.** Debt is invisible and competes poorly with feature work. Expected behaviour: a scored inventory with owner, risk, effort and a burn-down plan tied to the wedge.

**D. Implementation instructions.** Create `docs/engineering/technical-debt.md` with categories (correctness, compliance, security, maintainability, performance, docs), severity, affected files, owner and target. Score by risk × likelihood. Distinguish “intentional stub with honest label” from “hidden gap”. Add a CI report that counts markers by directory and fails on growth in compliance paths. Schedule a monthly review.

**E. Testing strategy.** Inventory completeness against grep counts; marker counter test; no false “resolved” without evidence. Review with owners.

**F. Acceptance criteria.**
- [ ] Every marker is categorized or explicitly excluded.
- [ ] Items have severity, owner and target.
- [ ] Compliance-path marker growth fails CI.
- [ ] Intentional stubs are distinguished from gaps.
- [ ] A burn-down plan exists for the top 20 items.
- [ ] Monthly review is scheduled.

**G. Evidence and reporting.** Report counts, categories, top risks, and items closed/opened.

---

<a id="gov-03"></a>

### GOV-03 — Ratchet TypeScript strictness and remove unsafe escapes

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **—** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `tsconfig.json` flags (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`), `any` usage, `@ts-ignore`, `@ts-expect-error`, non-null assertions, and `as unknown as` casts. Confirm `tsc --noEmit` is clean.

**C. Problem definition.** Unsafe casts hide defects precisely in money/compliance code. Expected behaviour: stricter flags where feasible, with a tracked baseline and no new escapes.

**D. Implementation instructions.** Count escapes by directory. Enable `noUncheckedIndexedAccess` and other high-value flags incrementally with a baseline file for existing errors, or fix high-risk modules first. Replace `any` with `unknown` + validation at boundaries. Require a reason comment for every `@ts-expect-error` and forbid `@ts-ignore`. Add an ESLint rule for `no-explicit-any` in `lib/server` and `lib/engine`. Do not suppress to pass.

**E. Testing strategy.** Typecheck with new flags; baseline comparison; lint rule test; negative: new `any` fails. Regression: runtime tests.

**F. Acceptance criteria.**
- [ ] Unsafe escape counts are measured and ratcheted.
- [ ] High-risk modules have no `any`/`ts-ignore`.
- [ ] New escapes fail CI.
- [ ] Boundary inputs use `unknown` + schema validation.
- [ ] Every remaining suppression has a reason.
- [ ] Typecheck remains clean or baseline is explicit.

**G. Evidence and reporting.** Report counts by directory, flags enabled, fixes, and remaining exceptions.

---

<a id="gov-04"></a>

### GOV-04 — Improve Prisma schema quality and model governance

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **—** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `prisma/schema.prisma` (147 models), naming, indexes, relations, enums, money types, soft deletes, tenancy columns and cascade rules. Identify models without tenant keys, missing indexes, ambiguous names, duplicated concepts and unconstrained strings.

**C. Problem definition.** A large schema with inconsistent conventions causes query bugs, tenancy gaps and migration risk. Expected behaviour: a documented schema standard with automated checks and targeted fixes.

**D. Implementation instructions.** Publish `docs/engineering/prisma-standard.md`: naming, ID strategy, money as integer minor units or Decimal (never Float), timestamps, soft delete, tenant keys, indexes, relation naming, enum usage. Add a schema lint/check script for required tenant indexes, Float money, missing `@@index` on foreign keys and orphan-prone relations. Fix high-risk violations only; do not rename models wholesale. Add a model ownership list.

**E. Testing strategy.** Schema validation; lint script on seeded violations; migration parity; query tests for fixed indexes. Negative: Float money detected.

**F. Acceptance criteria.**
- [ ] A schema standard exists and is referenced in PR review.
- [ ] Money is never stored as Float.
- [ ] Tenant models have tenant keys and indexes.
- [ ] Foreign keys have supporting indexes where needed.
- [ ] Schema checks run in CI.
- [ ] High-risk violations are fixed or tracked.

**G. Evidence and reporting.** Report violations by category, fixes, and models awaiting ownership.

---

<a id="gov-05"></a>

### GOV-05 — Audit dialect-specific behaviour across SQLite and PostgreSQL

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **QA-07, GOV-04** · External **Postgres** · Wave **2**

**B. Context and repository investigation.** Inspect raw SQL (`$queryRaw`, `$executeRaw`), case sensitivity, JSON operators, enums, `NULLS LAST`, booleans, date/time handling, transactions and `Decimal` usage. Check `scripts/switch-provider.mjs` and provider-specific code paths. QA-07 tests structural parity; this task tests **behavioural** parity.

**C. Problem definition.** A schema can match while queries behave differently, causing production-only bugs. Expected behaviour: a dialect audit with fixes and tests for every raw/vendor-specific query.

**D. Implementation instructions.** Inventory raw SQL and provider branches. Rewrite non-portable SQL or isolate it behind a repository adapter. Add integration tests that run the same scenario on both providers for: case-insensitive search, JSON fields, date ranges, ordering with nulls, transactions, unique constraints and decimal rounding. Document intentionally Postgres-only features and gate them.

**E. Testing strategy.** Dual-provider integration suite for the identified behaviours. Negative: a seeded case-sensitivity difference fails. Regression: existing tests.

**F. Acceptance criteria.**
- [ ] Every raw query is inventoried and portable or isolated.
- [ ] Dual-provider tests cover the identified behaviours.
- [ ] Intentionally Postgres-only features are gated and documented.
- [ ] No production-only SQL behaviour is untested.
- [ ] SQLite dev remains usable for the core flow.
- [ ] Failures identify the dialect and query.

**G. Evidence and reporting.** Report inventory, fixes, dual-provider results, and unsupported SQLite features.

---

<a id="gov-06"></a>

### GOV-06 — Govern dependencies, licenses and supply chain

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **—** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `package.json`, `package-lock.json`, npm overrides, `npm audit` output, license files, abandoned packages, duplicate libraries (charts, PDF, date, validation) and dev-only packages in production. Note `stripe` in devDependencies and Razorpay implemented manually.

**C. Problem definition.** Unmanaged dependencies create CVEs, license risk and bundle bloat. Expected behaviour: an allowlisted, audited dependency set with an update process.

**D. Implementation instructions.** Generate an SBOM and license inventory. Classify licenses; flag copyleft/incompatible ones. Remove unused/duplicate dependencies. Pin or constrain versions; document overrides. Add Dependabot/Renovate with grouped updates and an SLA for critical CVEs. Require a review for new runtime dependencies (maintenance, size, security, alternative). Do not add a library that duplicates an existing capability without justification.

**E. Testing strategy.** Audit script; license check; unused-dependency detector; build/test after removals. Negative: a disallowed license fails CI. Update PR test.

**F. Acceptance criteria.**
- [ ] SBOM and license inventory exist.
- [ ] Disallowed licenses fail CI.
- [ ] Critical CVEs have an SLA and owner.
- [ ] Unused/duplicate dependencies are removed.
- [ ] New dependencies require a recorded justification.
- [ ] Automated update PRs are enabled.

**G. Evidence and reporting.** Report inventory, removals, CVEs, licenses, and update policy.

---

<a id="gov-07"></a>

### GOV-07 — Enforce module boundaries in CI with an exception budget

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **ARCH-05** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect ESLint config, path aliases, import patterns and the ARCH-05 context map. Count existing forbidden-direction imports. Determine whether a boundary tool is already installed.

**C. Problem definition.** Documented boundaries without enforcement decay. Expected behaviour: CI blocks new violations while allowing a time-boxed baseline.

**D. Implementation instructions.** Add `eslint-plugin-boundaries`, `import/no-restricted-paths`, or dependency-cruiser (choose one already available or justify). Encode rules: engine cannot import server/UI; server cannot import components; UI cannot import Prisma; billing cannot import filing internals. Generate a baseline of existing violations with owner/expiry. Fail on any new violation. Publish a weekly boundary report.

**E. Testing strategy.** Seeded forbidden import fails; baseline expiry fails; allowed imports pass. Regression: full lint.

**F. Acceptance criteria.**
- [ ] Boundary rules run in CI.
- [ ] New violations fail.
- [ ] Existing violations are baselined with owner/expiry.
- [ ] Expired exceptions fail.
- [ ] Rules reflect the context map.
- [ ] A weekly report exists.

**G. Evidence and reporting.** Report rules, baseline size, new violations caught, and exceptions.

---

<a id="gov-08"></a>

### GOV-08 — Standardise error handling and API failure semantics

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **ARCH-07** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `lib/server/api.ts`, `ApiError`, `toErrorResponse`, route catch blocks, `console.error`, and error codes. Determine whether routes return inconsistent shapes, leak stack traces, or swallow errors.

**C. Problem definition.** Inconsistent errors break clients, hide incidents and leak internals. Expected behaviour: one error taxonomy, one envelope, no swallowed exceptions, and actionable codes.

**D. Implementation instructions.** Define error categories (validation, auth, forbidden, not found, conflict, rate limit, dependency, internal) with stable codes and HTTP status. Ensure `ApiError` is the only expected error; unknown errors are logged with a correlation ID and returned as a generic 500. Add a lint rule against empty catch blocks and `console.error` in routes. Map dependency errors (GSTN, IRP, DSC, Razorpay) to domain codes without leaking provider payloads. Document the envelope.

**E. Testing strategy.** Unit: mapping, redaction. API: each category shape/status. Negative: thrown string, unknown error, provider error. Regression: existing clients.

**F. Acceptance criteria.**
- [ ] All routes use one error envelope and code taxonomy.
- [ ] No stack trace or secret leaks in responses.
- [ ] Unknown errors are logged with a correlation ID.
- [ ] No empty catch or swallowed promise rejection.
- [ ] Provider errors map to domain codes.
- [ ] The envelope is documented.

**G. Evidence and reporting.** Report taxonomy, routes migrated, lint rules, and remaining inconsistencies.

---

<a id="gov-09"></a>

### GOV-09 — Build engineering documentation that stays true

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **GOV-01** · External **none** · Wave **3**

**B. Context and repository investigation.** Inventory docs, runbooks, ADRs and README claims. Identify stale/aspirational statements, broken links and undocumented operational procedures. Note the blueprint’s documentation-truth drift finding.

**C. Problem definition.** Stale docs cause wrong claims and slow onboarding. Expected behaviour: a small, current documentation set with owners, review dates and evidence links.

**D. Implementation instructions.** Define doc types and owners: README (setup), architecture, ADRs, runbooks, API, security, compliance claims. Add front-matter (`owner`, `lastReviewed`, `status`, `evidence`). Add a link checker and a claim checker that fails when a “Live” claim lacks a registry entry. Archive superseded docs rather than leaving contradictions. Add a monthly review checklist.

**E. Testing strategy.** Link checker; front-matter schema; claim/evidence validation. Negative: a stale “Live” claim fails. Review by a non-author following a runbook.

**F. Acceptance criteria.**
- [ ] Every doc has owner, review date and status.
- [ ] Links resolve.
- [ ] Claims link to evidence or are marked aspirational.
- [ ] Runbooks are executable by a non-author.
- [ ] Superseded docs are archived.
- [ ] Monthly review is scheduled.

**G. Evidence and reporting.** Report doc inventory, stale claims fixed, link results, and remaining gaps.

---

<a id="gov-10"></a>

### GOV-10 — Automate technical-debt tracking and trend reporting

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **GOV-02, GOV-03, GOV-07** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect existing scripts and CI artifacts. Determine whether debt counts, type escapes, boundary violations, skipped tests and coverage are tracked over time or only at a point.

**C. Problem definition.** Point-in-time cleanup regresses without trend visibility. Expected behavior: a weekly debt report with trends and owners, tied to release gates.

**D. Implementation instructions.** Create a script that collects: marker counts by domain, `any`/suppression counts, boundary violations, skipped tests, coverage, TODO age, migration drift, dependency CVEs and flaky tests. Store JSON snapshots and render a trend page. Fail on growth in compliance-critical categories. Assign owners. Integrate with the monthly review and roadmap.

**E. Testing strategy.** Snapshot generation deterministic; seeded growth fails; report renders; historical comparison correct. Regression: no runtime impact.

**F. Acceptance criteria.**
- [ ] Metrics are collected automatically on a schedule.
- [ ] Trends are visible with owners.
- [ ] Compliance-critical growth fails or alerts.
- [ ] Snapshots are retained for comparison.
- [ ] The report feeds the monthly review.
- [ ] No manual spreadsheet is required.

**G. Evidence and reporting.** Report metrics, trend baseline, failures, and owner assignments.
