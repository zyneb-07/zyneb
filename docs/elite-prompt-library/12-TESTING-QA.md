# Domain 12 — Testing and Quality Engineering

**Verified baseline.** 374 test files exist. `jest.config.cjs` has **no `coverageThreshold`** (verified). `npm run test` runs unit/component suites; `test:api` and `test:postgres` exist. `.github/workflows/ci.yml` runs format, lint, typecheck, unit, integration, migration check and build, but migration/audit steps contain `|| true` and the dependency manager is inconsistent (`pnpm` in CI while the repo has `package-lock.json`). Full Jest reportedly requires PostgreSQL at `localhost:55432` (blueprint).

A green suite that skips the hard parts is worse than an honest red one. Gate quality on evidence, not test count.

---

<a id="qa-01"></a>

### QA-01 — Run the full suite against real PostgreSQL in CI

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **—** · External **CI Postgres service** · Wave **0**

**B. Context and repository investigation.** Inspect `jest.config.cjs`, `scripts/test-postgres.mjs`, `.github/workflows/ci.yml`, `__tests__/api`, and integration tests. Determine which suites need Postgres, how the DB URL is supplied, and why the full run is currently blocked. Check for skips/conditional tests.

**C. Problem definition.** Core accounting and tenancy behaviour is only proven on SQLite or with skipped integration suites. Expected behaviour: every pull request runs the full suite on PostgreSQL, with zero unexplained skips.

**D. Implementation instructions.** Add a Postgres 16 service to CI with a disposable database per job/worker. Run migrations from `prisma/migrations-postgres`, seed minimal fixtures, and execute unit + API + integration suites. Fail on any skipped test in the gated suite (use a documented allowlist with owner/expiry). Parallelize by suite if needed. Publish JUnit results and a summary. Keep SQLite coverage for the dev profile.

**E. Testing strategy.** CI dry run; verify a deliberately failing Postgres test fails the job. Verify no test silently skips. Migration application from scratch. Tenant/RLS suites run with the app role. Regression: SQLite unit suite.

**F. Acceptance criteria.**
- [ ] CI provisions Postgres and applies the Postgres migrations from scratch.
- [ ] The full gated suite runs on every PR.
- [ ] Zero unexplained skips; allowlisted skips have owner/expiry.
- [ ] JUnit results and a human summary are published.
- [ ] A seeded failure fails the job.
- [ ] SQLite development suite remains green.

**G. Evidence and reporting.** Report job configuration, suite counts, skips, runtime, and failures that were previously hidden.

---

<a id="qa-02"></a>

### QA-02 — Introduce a coverage ratchet with meaningful scopes

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **QA-01** · External **none** · Wave **1**

**B. Context and repository investigation.** Confirm no coverage threshold (verified). Inspect Jest config, test file distribution, and critical modules (`lib/server`, `lib/engine/filing`, `lib/engine/gst*`, payroll, auth, tenancy). Determine current line/branch coverage once Postgres runs.

**C. Problem definition.** Coverage is unknown, so regressions in untouched modules escape. Expected behaviour: measured coverage with a ratchet that can only improve, scoped to risk.

**D. Implementation instructions.** Enable coverage collection with JSON/HTML reports and a ratchet: overall floor at the measured baseline, higher floors for compliance-critical modules. Fail CI when coverage drops beyond a tolerance. Exclude generated code and tests explicitly. Publish a coverage badge/report. Add a per-PR diff comment. Do not chase 100%; prioritize branch coverage of money/compliance logic.

**E. Testing strategy.** Measure baseline first. Verify a new untested branch fails the ratchet. Verify exclusions are justified. Compare engine vs server vs UI.

**F. Acceptance criteria.**
- [ ] Baseline coverage is measured and published.
- [ ] A ratchet blocks regressions.
- [ ] Compliance modules have higher thresholds than UI.
- [ ] Exclusions are documented.
- [ ] PRs show coverage impact.
- [ ] No test is weakened to raise the number.

**G. Evidence and reporting.** Report baseline, thresholds, exclusions, and modules with the largest risk gaps.

---

<a id="qa-03"></a>

### QA-03 — Add API contract tests for the compliance surface

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **QA-01** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `lib/server/openapi-spec.ts`, `/api/docs`, public API routes, and 395 route handlers. Determine whether responses are validated against a schema and whether breaking changes are detected.

**C. Problem definition.** With 395 routes, a response shape can change unnoticed and break the mobile app, integrations or exports. Expected behaviour: contract tests for the compliance/public surface with explicit versioning.

**D. Implementation instructions.** Define contracts (Zod/OpenAPI) for GST reconcile/return/filing, e-invoice, DSC, audit export, payroll, books and public API. Validate request and response bodies in tests and at runtime in dev. Add snapshot/diff checks for breaking changes. Test error envelopes, status codes, pagination and idempotency headers. Include auth/tenant cases. Version public contracts and document deprecations.

**E. Testing strategy.** Unit: schema validation. API: happy/error/auth paths. Contract: OpenAPI validation. Negative: unknown field, missing required field. Backward compatibility: old fixture still passes.

**F. Acceptance criteria.**
- [ ] The compliance surface has explicit request/response contracts.
- [ ] Tests validate status, body and error envelope.
- [ ] Breaking changes fail CI.
- [ ] Public contracts are versioned and documented.
- [ ] Auth/tenant cases are covered.
- [ ] Runtime dev validation catches drift.

**G. Evidence and reporting.** Report contract coverage, breaking-change checks, and routes still untyped.

---

<a id="qa-04"></a>

### QA-04 — Build an integration harness for DB, storage, queue and portal stubs

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **QA-01** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `__tests__/api`, test helpers, `lib/db.ts`, storage adapters, `job-queue.ts`, and filing/DSC stubs. Determine whether tests share state, use real transactions, or mock everything.

**C. Problem definition.** Unit tests with mocked Prisma cannot catch transaction, constraint or tenancy bugs. Expected behaviour: a repeatable integration harness with isolated tenants, real Postgres, temporary object storage and deterministic stubs.

**D. Implementation instructions.** Create helpers: `withTestTenant`, `withTestBook`, `seedInvoice`, `runJob`, `stubPortal`, `tempStorage`. Use a transaction rollback or schema-per-worker strategy. Provide deterministic clocks. Stub external gateways with recorded fixtures, not `jest.mock` of internal services. Assert audit-chain and evidence rows. Ensure tests are order-independent and parallel-safe.

**E. Testing strategy.** Harness self-tests: isolation, cleanup, parallel workers, failure rollback. Integration: booking → invoice → filing simulation → export. Negative: constraint violation rolls back. Performance: suite runtime.

**F. Acceptance criteria.**
- [ ] Tests run against real Postgres with isolated state.
- [ ] Tenants/books are created through helpers, not ad-hoc SQL.
- [ ] External systems are stubbed at the boundary.
- [ ] Tests are parallel-safe and order-independent.
- [ ] Audit/evidence rows are asserted.
- [ ] Suite runtime stays within budget.

**G. Evidence and reporting.** Report harness API, isolation strategy, runtime, and tests migrated.

---

<a id="qa-05"></a>

### QA-05 — Automate the eight critical end-to-end journeys

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **QA-04** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `playwright.config.ts`, `__tests__/e2e`, and the auth/onboarding flows. Identify the journeys that matter: signup/login → firm setup → book → invoice → reconcile → export → sign → file simulation; payroll → Form 16; Tally preview → import; DSC status; audit verification; tenant isolation. Determine current coverage.

**C. Problem definition.** Route-level tests can pass while the user journey is broken. Expected behaviour: deterministic E2E coverage of the revenue/compliance-critical paths with seeded data.

**D. Implementation instructions.** Build E2E specs with a seeded test tenant and stable fixtures. Cover: firm onboarding, first book, invoice creation, GST reconciliation, audit export, DSC sign-off, filing simulation, and one payroll/Form 16 path. Assert visible status labels and backend evidence. Use API setup for speed, UI for the critical interaction. Capture traces/screenshots on failure. Run in CI against a production build.

**E. Testing strategy.** Happy path + one failure/recovery per journey where relevant. Cross-browser (Chromium; add WebKit if supported). Accessibility smoke via axe. Negative: unauthorized access, invalid data. Flake control: retries only with quarantine tracking.

**F. Acceptance criteria.**
- [ ] At least eight critical journeys run in CI.
- [ ] Each journey asserts the persisted evidence, not only UI text.
- [ ] Failures produce traces/screenshots.
- [ ] Seeded data is isolated and reset.
- [ ] Tests run against a production build.
- [ ] No journey depends on a developer’s local state.

**G. Evidence and reporting.** Report journeys, pass/fail, runtime, and flaky tests quarantined.

---

<a id="qa-06"></a>

### QA-06 — Build a cross-tenant regression suite as a release gate

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **SEC-03, QA-04** · External **Postgres** · Wave **2**

**B. Context and repository investigation.** Inspect existing tenant-isolation tests, `tenancy:audit`, and the top sensitive routes. Determine whether the suite is a one-off or a gate, and whether it runs with RLS on and off.

**C. Problem definition.** Tenant leakage is a company-ending bug; it must be regression-tested on every release. Expected behaviour: a repeatable matrix that fails the build on any cross-tenant data return.

**D. Implementation instructions.** Reuse the SEC-03 matrix but integrate it as a required CI job. Seed two tenants with similar IDs/names to catch accidental joins. Test list, detail, update, delete, export, search, batch, portal, and file download. Run with RLS enforced and with application guards only. Fail on any 2xx returning foreign data. Publish coverage of routes.

**E. Testing strategy.** Full matrix, both modes. Negative: crafted IDs, nested relations, mass assignment, pagination leakage. Performance: runtime. Regression: run on every PR and nightly full.

**F. Acceptance criteria.**
- [ ] The tenant matrix is a required CI job.
- [ ] It runs with RLS on and off.
- [ ] Any 2xx with foreign data fails the build.
- [ ] Search, exports, downloads and portals are included.
- [ ] Route coverage is reported.
- [ ] New sensitive routes must be added to the matrix.

**G. Evidence and reporting.** Report matrix, runtime, gaps, and fixes required.

---

<a id="qa-07"></a>

### QA-07 — Prove SQLite/PostgreSQL migration parity

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **QA-01** · External **Postgres** · Wave **0**

**B. Context and repository investigation.** There are 37 SQLite and 37 PostgreSQL migration directories (verified), plus `prisma/migrations-sqlite`, `migrations-postgres`, and `migration-contract.test.ts`. Determine whether both sets apply cleanly and produce equivalent schemas, indexes, constraints and enums.

**C. Problem definition.** Divergent migrations cause production-only failures. Expected behaviour: an automated parity test that applies both sets to fresh databases and compares the resulting schema.

**D. Implementation instructions.** Add a CI job that creates fresh SQLite and Postgres databases, applies each migration set, and compares normalized schema metadata: tables, columns, types (with documented dialect mapping), nullability, defaults, indexes, unique constraints, FKs and enums. Fail on drift. Add a migration linter for destructive changes. Document any intentional difference in an allowlist with owner/expiry.

**E. Testing strategy.** Apply from scratch; apply incrementally; compare. Negative: a deliberately divergent migration fails. Rollback where supported. Regression: existing migration contract test.

**F. Acceptance criteria.**
- [ ] Both sets apply from scratch in CI.
- [ ] Normalized schema comparison passes or has documented exceptions.
- [ ] Drift fails the build.
- [ ] Destructive migrations are flagged.
- [ ] Exceptions have owner/expiry.
- [ ] Prisma validate passes for both providers.

**G. Evidence and reporting.** Report schema diff, exceptions, CI output, and migrations that needed repair.

---

<a id="qa-08"></a>

### QA-08 — Manage test flakiness with quarantine and ownership

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **QA-01, QA-05** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect CI history (if available), Playwright retries, timeouts, shared state and external stubs. Identify tests that depend on time, network, random data or ordering. Note any `test.skip`/conditional skips.

**C. Problem definition.** Flaky tests train the team to ignore red builds. Expected behaviour: flaky tests are detected, quarantined with an owner/expiry, and fixed rather than retried indefinitely.

**D. Implementation instructions.** Add a flake detector that reruns failures and records test IDs. Quarantine only via an explicit manifest with owner, issue and expiry; quarantined tests do not block the main gate but run in a separate job. Remove sleeps and shared state; use deterministic clocks, seeded randomness and boundary stubs. Enforce a zero-unowned-flaky policy. Report flake rate weekly.

**E. Testing strategy.** Seed a flaky test and verify detection/quarantine. Verify expiry fails CI. Regression: stable suite runtime.

**F. Acceptance criteria.**
- [ ] Flakes are detected and reported, not hidden by retries.
- [ ] Quarantine requires owner and expiry.
- [ ] Expired quarantine fails CI.
- [ ] Tests use deterministic time/randomness.
- [ ] Weekly flake rate is published.
- [ ] No permanently skipped test lacks an owner.

**G. Evidence and reporting.** Report flake rate, quarantined tests, root causes, and fixes.

---

<a id="qa-09"></a>

### QA-09 — Add performance regression tests for compliance paths

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **QA-04, REL-10** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect bundle budget scripts, benchmark tests, and the performance docs. Determine whether any test measures reconciliation, export, filing payload generation or dashboard latency.

**C. Problem definition.** Performance work regresses silently. Expected behaviour: deterministic benchmarks with budgets that fail CI on meaningful regressions.

**D. Implementation instructions.** Add benchmarks for: 50k-row reconciliation, GSTR-1/3B generation, audit pack generation, invoice list, and portal payload construction. Use fixed fixtures and warm-up; report median/p95 over multiple runs. Set budgets with tolerance and fail on regression. Store results as artifacts and compare to a baseline. Keep heavy benchmarks out of the PR critical path or run on a dedicated job. Do not benchmark with mocks that skip the DB if the DB is the bottleneck.

**E. Testing strategy.** Baseline measurement, seeded regression, threshold stability across runs. Compare DB-backed vs pure-engine costs. Record environment.

**F. Acceptance criteria.**
- [ ] At least five compliance benchmarks exist.
- [ ] Budgets and tolerances are documented.
- [ ] A seeded regression fails the benchmark job.
- [ ] Results are stored and compared over time.
- [ ] Environment and fixture version are recorded.
- [ ] Benchmarks do not flake on the shared runner.

**G. Evidence and reporting.** Report benchmarks, baselines, variance, and regressions found.

---

<a id="qa-10"></a>

### QA-10 — Define release quality gates with evidence

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **QA-01…09, SEC-03** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `.github/workflows/ci.yml`, `tenancy-compliance.yml`, preflight scripts, and the blueprint’s release gates. Determine which checks are required, which contain `|| true`, and which can be bypassed. Note the pnpm/npm inconsistency.

**C. Problem definition.** A release can pass with skipped audit, ignored migration failure or unowned tests. Expected behaviour: a single, enforceable gate with no silent bypass and a signed release record.

**D. Implementation instructions.** Define gates: typecheck, lint, format, unit, API/integration on Postgres, tenant matrix, migration parity, tenancy audit strict, bundle budget, E2E critical journeys, dependency audit, secret scan, and docs/registry update. Remove `|| true` from security-critical steps. Standardize the package manager. Require a release record with commit, artifact digest, gate results and approver. Allow emergency bypass only with an incident ticket and post-release review. Make the gate the only path to deploy.

**E. Testing strategy.** Deliberately fail each gate and verify the release blocks. Verify bypass requires explicit approval and is logged. Test a clean release end to end. Validate artifact digest.

**F. Acceptance criteria.**
- [ ] All gates are required and none silently ignore failure.
- [ ] Package manager usage is consistent.
- [ ] A release record captures commit, digest, results and approver.
- [ ] Emergency bypass is explicit, logged and reviewed.
- [ ] A seeded failure blocks release.
- [ ] The deploy path cannot skip the gate.

**G. Evidence and reporting.** Report gate list, bypass policy, test results, and any remaining soft checks.
