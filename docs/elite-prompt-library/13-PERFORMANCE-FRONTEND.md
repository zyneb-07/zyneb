# Domain 13 — Performance and Frontend Engineering

**Verified baseline.** A 300 kB first-load JS budget is enforced by `scripts/check-bundle-budgets.mjs` in `npm run build`. `docs/quality-baseline.md` records a local sandbox 3D measurement of **2.0–2.3 fps against a 30 fps floor**, with depth-tier draw calls at 37/40. The blueprint calls the 3D experience a potential liability on low-end devices. `scripts/lighthouse-compare.mjs` and `npm run analyze` exist.

Do not put 3D or analytics code on compliance pages. Measure before and after; no speedup claim without a number.

---

<a id="perf-01"></a>

### PERF-01 — Establish Core Web Vitals baselines and budgets for compliance pages

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **—** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `next.config.mjs`, `app/layout.tsx`, marketing pages, and the compliance routes (`app/(app)/gst-recon`, `/compliance`, `/books`, `/deliverables`). Check existing Lighthouse scripts and any web-vitals reporting. Determine which pages load client-heavy components.

**C. Problem definition.** Performance is unknown on real devices, and the 3D marketing surface can overshadow the operational surface. Expected behaviour: measured LCP/INP/CLS on representative pages and devices, with budgets that fail CI.

**D. Implementation instructions.** Add a Lighthouse CI job for three compliance pages and the login page on mobile emulation. Record LCP, INP (or TBT proxy), CLS, TTFB and JS weight. Set budgets aligned to the product’s audience (mid-range Android on 4G). Ensure compliance pages do not import scene/3D, charts that are not needed, or large editors. Add a performance marks/report for slow routes. Store results as artifacts.

**E. Testing strategy.** Baseline run, then budgets. Seeded regression (large import) fails. Mobile emulation and throttling. Compare before/after with the same fixture. Negative: a page exceeding budget blocks merge.

**F. Acceptance criteria.**
- [ ] Baselines exist for at least four pages on mobile.
- [ ] Budgets are documented and enforced.
- [ ] Compliance pages load no 3D code.
- [ ] A seeded regression fails CI.
- [ ] Results are stored with date and commit.
- [ ] Improvements are reported as measured deltas.

**G. Evidence and reporting.** Report baselines, budgets, deltas, and pages that need architectural changes.

---

<a id="perf-02"></a>

### PERF-02 — Reduce first-load JavaScript without breaking features

**A. Identity.** Priority **P2** · Complexity **L** · Depends on **PERF-01** · External **none** · Wave **3**

**B. Context and repository investigation.** Run `npm run analyze` (or the configured analyzer) and inspect the route bundles. Identify heavy dependencies: ECharts, three.js, Pyodide, DuckDB WASM, xlsx, chart editors, 3D. Check `next/dynamic` usage and server/client boundaries. Confirm the 300 kB gate and which routes are near it.

**C. Problem definition.** Large bundles slow first interaction, especially on the compliance pages that should be fast. Expected behaviour: route-level splitting, lazy loading of editors/charts, and a smaller shared chunk.

**D. Implementation instructions.** Keep server components server-side; dynamically import heavy client-only modules with `ssr: false`; split chart/3D/notebook/editor bundles by route; replace oversized libraries where a smaller existing dependency suffices (do not add new ones casually); tree-shake imports; defer non-critical widgets. Set per-route budgets and track shared-chunk growth. Do not remove functionality to hit a number.

**E. Testing strategy.** Bundle diff per route, budget gate, feature smoke for lazy-loaded surfaces. Negative: a dynamically imported component must not break SSR/hydration. Measure interaction readiness.

**F. Acceptance criteria.**
- [ ] No route exceeds its budget.
- [ ] Compliance routes exclude 3D/notebook/editor bundles.
- [ ] Heavy modules load on demand.
- [ ] Shared chunk does not grow without justification.
- [ ] All lazily loaded features still work.
- [ ] Before/after bundle sizes are reported.

**G. Evidence and reporting.** Report analyzer output, route deltas, changes, and any feature trade-off.

---

<a id="perf-03"></a>

### PERF-03 — Fix unnecessary React re-renders in data-heavy screens

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **PERF-06** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect dashboards, pivot tables, invoice lists, reconciliation tables, and chart wrappers. Look for unstable props, inline object/array creation, context values recreated each render, missing memoization, and large client components receiving server data. Use React Profiler on a representative screen.

**C. Problem definition.** Re-rendering thousands of rows or charts on every keystroke makes the app feel slow and drains battery. Expected behaviour: measured render counts and time, with targeted fixes, not blanket `useMemo`.

**D. Implementation instructions.** Profile first and record baseline commit counts/durations. Stabilize context values, split contexts by concern, memoize expensive derived data at the right level, virtualize long lists, and isolate input state from table state. Avoid memoizing trivial values. Keep server data fetching server-side where possible. Add performance marks for interaction latency.

**E. Testing strategy.** Profiler before/after with the same fixture. Component tests for behaviour unchanged. Interaction latency measurement. Negative: memoization must not hide stale props. Regression: table sorting/filtering correctness.

**F. Acceptance criteria.**
- [ ] A baseline render profile exists for at least two screens.
- [ ] Targeted fixes reduce render count/time measurably.
- [ ] Long lists are virtualized where appropriate.
- [ ] No blanket memoization was applied.
- [ ] Behaviour and accessibility are unchanged.
- [ ] Interaction latency is recorded.

**G. Evidence and reporting.** Report profiles, fixes, deltas, and screens still slow.

---

<a id="perf-04"></a>

### PERF-04 — Reduce API latency for the top compliance endpoints

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **REL-04, PERF-05** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect the top endpoints by traffic/cost: invoice list, reconciliation, filing status, audit export, dashboard portfolio. Measure p50/p95, query count and payload size. Look for over-fetching, serialization of large JSON, repeated auth/tenant lookups, and sequential awaits.

**C. Problem definition.** Slow reads make reconciliation feel unreliable and increase timeout risk. Expected behaviour: measured p95 improvements with fewer queries and smaller payloads.

**D. Implementation instructions.** Add timing spans per endpoint and query count. Select only needed fields; paginate; batch/parallelize independent queries; cache tenant-scoped immutable lookups with explicit invalidation; stream large exports; avoid recomputing reconciliation on every request by persisting a result with a version. Set statement timeouts. Do not cache tenant data without a tenant-scoped key.

**E. Testing strategy.** Load test before/after on fixed data. Query-count assertions. Cache correctness/invalidation tests. Negative: cross-tenant cache leakage. Regression: response contract.

**F. Acceptance criteria.**
- [ ] p50/p95 are measured before and after.
- [ ] Query count per endpoint is reduced or justified.
- [ ] Payload size is reduced.
- [ ] Caching is tenant-scoped and invalidated correctly.
- [ ] Exports stream rather than buffer unbounded data.
- [ ] Response contracts are unchanged.

**G. Evidence and reporting.** Report timings, query counts, cache design, and endpoints still above budget.

---

<a id="perf-05"></a>

### PERF-05 — Optimize database queries and eliminate N+1 patterns

**A. Identity.** Priority **P2** · Complexity **L** · Depends on **REL-06** · External **Postgres** · Wave **3**

**B. Context and repository investigation.** Inspect Prisma queries in books, reconciliation, filing, audit, payroll and portfolio. Enable query logging in a benchmark environment. Look for N+1, missing indexes, `SELECT *`, large `include`, offset pagination on big tables, and repeated tenant lookups.

**C. Problem definition.** A correct query can be unusably slow at 50k invoices, and N+1 patterns scale linearly with rows. Expected behaviour: measured query plans and counts, with indexes and query rewrites.

**D. Implementation instructions.** Capture top queries by total time. Add composite indexes for tenant/book/period/date and status filters. Replace N+1 with `include`/batched queries or raw SQL where appropriate. Use keyset pagination for large lists. Select only needed columns. Avoid `count(*)` on huge tables for UI badges; use approximations or cached counts. Verify with `EXPLAIN (ANALYZE, BUFFERS)`.

**E. Testing strategy.** Benchmark with production-shaped data. Query-count assertions. Index usage assertions. Negative: index does not break writes. Regression: correctness tests.

**F. Acceptance criteria.**
- [ ] Top 10 queries have before/after timings and plans.
- [ ] N+1 patterns are removed or bounded.
- [ ] Indexes exist for tenant/book/period access paths.
- [ ] Large lists use keyset pagination.
- [ ] No query scans a full tenant table for a common screen.
- [ ] Correctness tests pass.

**G. Evidence and reporting.** Report queries, plans, indexes, timings, and remaining hotspots.

---

<a id="perf-06"></a>

### PERF-06 — Make dashboards scale to large books and many widgets

**A. Identity.** Priority **P2** · Complexity **L** · Depends on **PERF-03, PERF-05** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect dashboard builder/viewer, pivot grid, chart wrappers, cross-filter, and server aggregation routes. Determine whether each widget fetches independently, how filters propagate, and whether data is aggregated server-side.

**C. Problem definition.** A dashboard with 20 widgets can fire 20 expensive queries and re-render on every filter change. Expected behaviour: batched/parallel server aggregation, incremental loading, and responsive interaction.

**D. Implementation instructions.** Add a dashboard query planner that batches compatible widgets and pushes filters/aggregation to the server. Cache per dashboard/filter version with tenant scope. Load widgets progressively with skeletons; cancel stale requests. Virtualize long tables. Debounce filter changes. Send only aggregated series to the client. Measure widget count vs latency.

**E. Testing strategy.** Load test 20-widget dashboard on 100k rows. Verify filter correctness and cancellation. Negative: rapid filter changes do not produce out-of-order results. Regression: single-widget dashboards.

**F. Acceptance criteria.**
- [ ] Widget requests are batched or parallelized with a cap.
- [ ] Aggregation happens server-side.
- [ ] Stale requests are cancelled.
- [ ] 20-widget dashboard meets a documented latency budget.
- [ ] Filter changes remain correct under rapid interaction.
- [ ] Long tables are virtualized.

**G. Evidence and reporting.** Report planner design, timings, query counts, and widgets still slow.

---

<a id="perf-07"></a>

### PERF-07 — Contain the 3D workspace and keep it off compliance paths

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **PERF-02** · External **real devices** · Wave **3**

**B. Context and repository investigation.** Inspect `docs/3d-realism-master-plan.md`, `lib/scene/*`, `components/scene/*`, `__tests__/e2e/scene.spec.ts`, and tier selection. The measured sandbox is 2.0–2.3 fps vs a 30 floor (documented). Determine where 3D is imported and whether flat tier truly renders zero canvases.

**C. Problem definition.** A heavy 3D hero on low-end devices damages first impressions, and accidental imports on compliance pages slow the wedge. Expected behaviour: 3D isolated to marketing/optional views, measured on real devices, with a reliable flat fallback.

**D. Implementation instructions.** Enforce route-level isolation so no compliance page imports scene code. Keep dynamic import with `ssr:false`; default to flat when WebGL is weak/unavailable or reduced motion is set. Measure fps, draw calls, heap and load time on at least three real devices. Add a query/localStorage override with a visible reset. Record downgrade telemetry. Do not use 3D to encode compliance data without a 2D equivalent.

**E. Testing strategy.** E2E: flat override → zero canvases; studio only when WebGL. Device lab measurements. Bundle assertion: compliance routes have no scene chunk. Negative: low-memory device falls back. Regression: scene data mirrors engine values.

**F. Acceptance criteria.**
- [ ] No compliance route loads 3D code.
- [ ] Flat fallback renders zero canvases.
- [ ] Real-device fps/heap/draw calls are recorded.
- [ ] Low-end devices default to flat.
- [ ] A visible override exists and resets.
- [ ] 3D data always has a 2D equivalent.

**G. Evidence and reporting.** Report device matrix, measurements, isolation proof, and remaining risks.

---

<a id="perf-08"></a>

### PERF-08 — Design a low-end device and low-bandwidth fallback

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **PERF-07** · External **real devices** · Wave **4**

**B. Context and repository investigation.** Inspect device detection (`lib/scene/tier.ts`), responsive breakpoints, image loading, chart rendering, and the PWA/offline path. Determine what a 2 GB Android phone on 3G experiences on login, dashboard and reconciliation.

**C. Problem definition.** The target user may work on a mid-range phone at a client site; a desktop-first experience excludes them. Expected behaviour: a usable, fast fallback that preserves the compliance workflow.

**D. Implementation instructions.** Add capability detection (memory, cores, connection, WebGL) with conservative defaults. Serve static/2D charts, smaller images, fewer widgets and deferred analytics. Support text-first tables and forms. Ensure the reconciliation and export flows work without 3D or heavy charts. Test on throttled 3G and low memory. Provide a “light mode” toggle. Do not hide required functionality.

**E. Testing strategy.** Device emulation + real low-end device. Network throttling. Negative: detection failure falls back safely. Regression: desktop experience unchanged.

**F. Acceptance criteria.**
- [ ] Core compliance flows work on a low-end phone and 3G.
- [ ] Capability detection defaults conservatively.
- [ ] Heavy visuals are replaced, not merely hidden.
- [ ] A light-mode toggle exists.
- [ ] Required actions remain reachable.
- [ ] Measured load/interaction times are reported.

**G. Evidence and reporting.** Report device/network matrix, timings, fallbacks, and limitations.

---

<a id="perf-09"></a>

### PERF-09 — Control memory and resource usage in server and browser

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **PERF-04, PERF-06** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect `scripts/check-memory.mjs`, worker threads, DuckDB/Pyodide, large uploads/exports, and any in-memory caches. The blueprint notes OOM under Jest + Next dev. Determine unbounded buffers, caches and concurrency.

**C. Problem definition.** A large reconciliation or export can OOM the process, taking down all tenants. Expected behaviour: bounded memory with streaming, backpressure and explicit limits.

**D. Implementation instructions.** Stream file parsing/exports; cap upload size and row count with actionable errors; bound in-memory caches by size/TTL; limit worker concurrency; release DuckDB/Pyodide resources; avoid loading whole datasets for aggregates. Add memory metrics and a load test with a large file. Set Node heap guidance for CI only, not as a production fix. Fail gracefully with 413/507 rather than crashing.

**E. Testing strategy.** Load test large CSV/PDF/export. Memory profiling. Negative: oversized input returns a clear error. Recovery: worker crash does not take down the API. Regression: normal files.

**F. Acceptance criteria.**
- [ ] Uploads/exports stream or enforce explicit limits.
- [ ] Caches are bounded.
- [ ] Worker concurrency is capped.
- [ ] A large-file test measures peak memory.
- [ ] Oversized input fails gracefully.
- [ ] A worker crash does not crash the API process.

**G. Evidence and reporting.** Report memory measurements, limits, failure behaviour, and remaining unbounded paths.

---

<a id="perf-10"></a>

### PERF-10 — Make performance regression gates part of every release

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **PERF-01, QA-09** · External **CI runners** · Wave **4**

**B. Context and repository investigation.** Inspect bundle budget, Lighthouse scripts, benchmark tests and CI. Determine which performance checks are required and which are advisory. Check runner variability and baseline storage.

**C. Problem definition.** Performance improvements decay without gates. Expected behaviour: bundle, Lighthouse, API latency and benchmark budgets that block regressions with acceptable noise.

**D. Implementation instructions.** Define budgets per route and journey. Store baselines with commit/environment. Fail on statistically meaningful regressions beyond tolerance. Run heavy checks on a dedicated runner or nightly; run bundle and critical Lighthouse checks on PRs. Publish a performance dashboard. Require an explicit waiver with owner/expiry for exceptions. Do not compare across different hardware without normalization.

**E. Testing strategy.** Seed a bundle/regression and verify failure. Measure run-to-run variance. Test waiver expiry. Regression: clean build passes.

**F. Acceptance criteria.**
- [ ] Bundle, Lighthouse, API latency and benchmark gates exist.
- [ ] Baselines are versioned with environment.
- [ ] Noise tolerance is documented.
- [ ] A seeded regression blocks the release.
- [ ] Waivers require owner/expiry.
- [ ] Results are published.

**G. Evidence and reporting.** Report gates, baselines, variance, failures, and waivers.
