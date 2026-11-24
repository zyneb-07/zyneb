# Domain 11 — Reliability and Infrastructure

**Verified baseline.** `lib/server/slo.ts` evaluates ops alerts and renders metrics; `ops-metrics.ts`, `error-tracking.ts`, `job-queue.ts`, `queue.ts`, `queue-health.ts`, `backup-evidence.ts`, and `scripts/backup-drill.mjs` exist. `docs/DR-runbooak.md` and `docs/quality-baseline.md` record a database backup/restore drill. **No OpenTelemetry dependency was found** in `package.json` or `lib/` (verified). SLOs, tracing, object-storage restore and key recovery are not evidenced as production-proven.

Local drill success is not an enterprise reliability proof. Every task must state what was measured and on what infrastructure.

---

<a id="rel-01"></a>

### REL-01 — Define SLOs, SLIs and error budgets for the compliance journeys

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **REL-03** · External **none** · Wave **1**

**B. Context and repository investigation.** Inspect `lib/server/slo.ts`, `ops-metrics.ts`, health endpoints, and `docs/quality-baseline.md`. Identify existing metrics and whether they map to user journeys (login, reconcile, file, sign, export). Check the blueprint’s proposed SLOs but do not adopt them without measuring current baselines.

**C. Problem definition.** “Uptime” without SLIs is unmeasurable, and compliance journeys have different risk than browsing. Expected behaviour: documented SLOs per journey, measured from real telemetry, with error budgets and a burn-rate policy.

**D. Implementation instructions.** Define SLIs for: auth success/latency, GST reconciliation completion/latency, filing submission success (excluding portal rejection), DSC signing success, audit export generation, and API availability. Set targets only after a baseline window. Add error-budget calculation and burn-rate alerts (fast/slow). Publish an internal SLO dashboard and a monthly review. Exclude planned maintenance explicitly. Store SLO definitions in code with tests.

**E. Testing strategy.** Unit: SLI aggregation, budget math, window boundaries. Integration: seeded events produce expected SLI. Negative: missing data is “no data”, not 100%. Alert test: burn rate fires. Regression: existing ops alerts.

**F. Acceptance criteria.**
- [ ] At least five journey SLOs are documented with owners.
- [ ] SLIs are computed from real events, not estimates.
- [ ] Error budgets and burn-rate alerts work.
- [ ] Missing telemetry is reported as unknown.
- [ ] A baseline measurement is recorded before targets are set.
- [ ] Monthly review is scheduled.

**G. Evidence and reporting.** Report SLI definitions, baseline numbers, targets, alert tests, and data gaps.

---

<a id="rel-02"></a>

### REL-02 — Instrument the application with OpenTelemetry traces

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **—** · External **OTel backend (optional)** · Wave **1**

**B. Context and repository investigation.** Confirm no OpenTelemetry dependency (verified). Inspect `instrumentation.ts`, API middleware, Prisma setup, job worker, and outbound HTTP (connectors, filing, DSC, billing). Identify correlation ID propagation today.

**C. Problem definition.** Without traces, a slow or failed filing cannot be followed across route → service → Prisma → portal. Expected behaviour: end-to-end traces with tenant-safe attributes, sampling, and correlation with logs.

**D. Implementation instructions.** Add OpenTelemetry SDK initialization in `instrumentation.ts` with OTLP export configurable by env and disabled by default. Instrument HTTP, Prisma, fetch/undici, queue jobs and worker spans. Propagate `traceparent` and a request ID. Add attributes: route, method, status, duration, tenant hash (not raw ID), feature, provider, error class. Never record payloads, tokens, GSTINs or invoice values. Configure sampling and resource limits. Add a no-op mode for tests.

**E. Testing strategy.** Unit: attribute scrubbing, sampler. Integration: trace emitted for a request and a job; parent-child links. Negative: no secret attributes. Performance: overhead measured under a stated budget. Regression: tests run with OTel disabled.

**F. Acceptance criteria.**
- [ ] Traces cover route → service → DB → outbound call.
- [ ] Queue jobs are linked to their originating request.
- [ ] No PII/financial payload appears in spans.
- [ ] Export is configurable and off by default in tests.
- [ ] Overhead is measured.
- [ ] Missing exporter does not break the app.

**G. Evidence and reporting.** Report spans, attributes, sampling, overhead measurement, and backend setup.

---

<a id="rel-03"></a>

### REL-03 — Standardise structured logging with correlation and redaction

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **—** · External **none** · Wave **1**

**B. Context and repository investigation.** Inspect `lib/server/logger.ts`, `error-tracking.ts`, `console.*` usage across routes/services, the worker, and job queue. Determine log format, levels, correlation IDs and redaction. Note `pino` is a devDependency (verify whether used).

**C. Problem definition.** Unstructured `console.log` makes incident diagnosis slow and leaks sensitive values. Expected behaviour: JSON logs with levels, request/job correlation, tenant hash, error codes and mandatory redaction.

**D. Implementation instructions.** Adopt one logger interface; replace direct console usage in server code progressively. Emit `timestamp`, `level`, `service`, `env`, `requestId`, `traceId`, `route`, `jobId`, `tenantHash`, `errorCode`, `durationMs`, `message`. Add redaction for tokens, cookies, authorization, GSTIN/PAN, amounts and file contents. Use child loggers per request/job. Set level by env. Add log sampling for high-volume paths. Do not log request bodies by default.

**E. Testing strategy.** Unit: redaction filters, child context, level filtering. Integration: request log includes correlation and no secrets. Negative: seeded secret is redacted. Regression: error tracking still works.

**F. Acceptance criteria.**
- [ ] All server logs are structured JSON through one logger.
- [ ] Every request/job log has a correlation ID.
- [ ] Known sensitive fields are redacted.
- [ ] No request body is logged by default.
- [ ] Log level is environment-controlled.
- [ ] A seeded secret never appears.

**G. Evidence and reporting.** Report logger adoption, field schema, redaction tests, and remaining console usage.

---

<a id="rel-04"></a>

### REL-04 — Build RED/USE metrics and operational dashboards

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **REL-02, REL-03** · External **metrics backend** · Wave **2**

**B. Context and repository investigation.** Inspect `ops-metrics.ts`, `slo.ts`, `/api/metrics`, health, queue metrics, and any Prometheus output. Determine what is measured today and whether labels are bounded.

**C. Problem definition.** Without rate/error/duration and utilization/saturation metrics, alerts are guesswork. Expected behaviour: bounded-cardinality metrics and dashboards for API, DB, queue, storage, filing and DSC.

**D. Implementation instructions.** Emit RED metrics per route group (not per raw path), error class and dependency; USE metrics for DB connections, pool saturation, queue depth/age, worker utilization, disk/object storage and memory. Add business metrics: reconciliations completed, filings submitted, sign-offs, exports. Enforce bounded label sets and no tenant IDs. Build dashboards with a documented query for each panel. Add metric retention and cost controls.

**E. Testing strategy.** Unit: metric naming/labels, cardinality guard. Integration: a request increments the right series. Negative: unknown route collapses to `other`, not unbounded. Dashboard query smoke test.

**F. Acceptance criteria.**
- [ ] RED metrics exist for all API groups.
- [ ] USE metrics cover DB, queue, worker, storage and memory.
- [ ] Labels are bounded and contain no tenant/PII.
- [ ] Business metrics are recorded.
- [ ] Dashboards have documented queries.
- [ ] Cardinality is monitored.

**G. Evidence and reporting.** Report metric catalogue, dashboards, cardinality estimate, and gaps.

---

<a id="rel-05"></a>

### REL-05 — Implement alerting, on-call routing and error-budget policy

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **REL-01, REL-04** · External **paging/alerting vendor** · Wave **2**

**B. Context and repository investigation.** Inspect `alerts.ts`, `slo.ts`, `ops-metrics.ts`, and any notification channels. Determine whether alerts are evaluated only on request or scheduled, and whether there is deduplication, ownership and runbook links.

**C. Problem definition.** Alerts that nobody owns or that fire on every blip cause fatigue and missed incidents. Expected behaviour: symptom-based alerts tied to SLOs, with severity, owner, runbook, dedupe and escalation.

**D. Implementation instructions.** Define alert rules: SLO burn rate, filing failure spike, DSC signing failure, queue age, DB saturation, backup failure, error rate, auth anomaly. Each rule has severity, threshold, window, owner, runbook and silence policy. Route critical to paging, warning to chat/ticket. Add dedupe and grouping. Test alerts with synthetic failures. Publish an on-call rota and escalation path. Do not alert on raw CPU alone unless it maps to a symptom.

**E. Testing strategy.** Unit: rule evaluation, dedupe, silence. Integration: seeded failure fires once and resolves. Negative: flapping does not spam. Runbook link validation.

**F. Acceptance criteria.**
- [ ] Every alert has severity, owner, runbook and threshold.
- [ ] Critical alerts page; warnings do not.
- [ ] Dedupe/grouping works.
- [ ] Synthetic failures fire and resolve correctly.
- [ ] On-call rota and escalation are documented.
- [ ] Alert noise is reviewed monthly.

**G. Evidence and reporting.** Report rules, routing, test output, and alert-volume baseline.

---

<a id="rel-06"></a>

### REL-06 — Harden PostgreSQL for production workloads

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **—** · External **managed Postgres or self-hosted** · Wave **1**

**B. Context and repository investigation.** Inspect `prisma/schema.prisma`, indexes, `lib/db.ts`, connection pooling, migration jobs, `docs/deploy-postgres.md`, and `docker-compose.yml`. Identify missing indexes for tenant-scoped queries, long transactions, N+1 patterns, and pool configuration. Check RLS role separation.

**C. Problem definition.** A default Postgres setup can exhaust connections, scan large tenant tables and block on migrations. Expected behaviour: documented production parameters, indexes for the top queries, safe migrations, pooling and monitoring.

**D. Implementation instructions.** Configure pool size/timeouts for the app and worker separately; use a pooler where appropriate. Add composite indexes for `(organizationId, ...)`, `(bookId, period)`, audit/date and filing lookups based on `EXPLAIN` of top queries. Set statement/lock timeouts. Use online-safe migration patterns (add nullable, backfill, then constrain). Configure autovacuum for high-churn tables. Enable slow-query logging. Document backup/PITR and failover. Do not run migrations as the runtime role.

**E. Testing strategy.** Integration: top 20 queries have acceptable plans; index usage verified. Load: pool saturation behaviour. Migration: large-table migration is online-safe. Negative: statement timeout does not corrupt state. Regression: functional suite.

**F. Acceptance criteria.**
- [ ] Pool sizes/timeouts are documented and environment-specific.
- [ ] Top tenant queries use indexes, proven by `EXPLAIN`.
- [ ] Migrations are online-safe and separated from runtime role.
- [ ] Slow-query logging and PITR are enabled.
- [ ] Autovacuum settings are appropriate for hot tables.
- [ ] Load test shows no connection exhaustion.

**G. Evidence and reporting.** Report settings, indexes, query plans, load results, and managed-service assumptions.

---

<a id="rel-07"></a>

### REL-07 — Verify backups including object storage and encryption keys

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **REL-06** · External **object storage; KMS** · Wave **2**

**B. Context and repository investigation.** Inspect `scripts/backup-drill.mjs`, `backup-evidence.ts`, `docs/DR-runbook.md`, storage adapters, and key management. Determine whether the drill covers only the database, and whether documents and keys are included.

**C. Problem definition.** A database-only restore is incomplete: invoices, PDFs, signatures and keys may be lost. Expected behaviour: a verified restore of database, object storage and keys within the stated RPO/RTO.

**D. Implementation instructions.** Extend the drill to: restore DB to a disposable instance, restore object storage to a separate bucket, restore/decrypt a sample document, verify checksums, and confirm key availability. Record RPO/RTO measurements, row counts, document counts, hashes and operator. Fail the drill on any mismatch. Run on a schedule and store the receipt. Test partial restore and point-in-time recovery. Do not use production credentials for the drill.

**E. Testing strategy.** Integration: full drill with seeded DB + objects. Negative: corrupted backup fails verification. Recovery: missing key fails with a clear message. Security: drill credentials least-privilege. Regression: existing DB drill.

**F. Acceptance criteria.**
- [ ] The drill restores DB, objects and keys.
- [ ] Checksums and counts match the source.
- [ ] RPO/RTO are measured and recorded.
- [ ] A corrupted backup fails loudly.
- [ ] A missing key is detected before declaring success.
- [ ] Drill runs on a schedule with a stored receipt.

**G. Evidence and reporting.** Report scope, timings, checksums, failures, and production-readiness verdict.

---

<a id="rel-08"></a>

### REL-08 — Exercise disaster recovery end to end

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **REL-07** · External **staging environment** · Wave **3**

**B. Context and repository investigation.** Inspect `docs/DR-runbook.md`, infrastructure manifests, DNS/secret configuration, and the backup drill. Determine whether a full environment can be rebuilt and whether the runbook has been executed by someone other than the author.

**C. Problem definition.** A runbook that has never been exercised is a hypothesis. Expected behaviour: a measured, repeatable recovery of the service and data with named roles and communication.

**D. Implementation instructions.** Define disaster scenarios (region loss, DB corruption, key loss, object storage loss, credential compromise). For each: RTO/RPO, decision owner, steps, verification and customer communication. Rehearse at least the region/DB scenario in staging: provision from IaC, restore data, deploy, run smoke journeys, verify tenants. Record actual timings and gaps. Update the runbook after the drill. Include a postmortem template.

**E. Testing strategy.** Staging rehearsal with smoke tests (login, reconcile, export). Negative: simulated key loss. Measure every step. Verify no cross-tenant data corruption. Tabletop for scenarios that cannot be rehearsed.

**F. Acceptance criteria.**
- [ ] At least one full recovery is rehearsed and timed.
- [ ] Smoke journeys pass after recovery.
- [ ] RTO/RPO are met or the gap is documented.
- [ ] A non-author executes the runbook.
- [ ] Communication and decision ownership are defined.
- [ ] Postmortem and follow-up actions are recorded.

**G. Evidence and reporting.** Report scenario, timings, smoke results, gaps, and runbook changes.

---

<a id="rel-09"></a>

### REL-09 — Make object storage durable and recoverable

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **REL-07** · External **S3-compatible storage** · Wave **3**

**B. Context and repository investigation.** Inspect `lib/server/storage/`, upload/download routes, document models, and backup scripts. Determine versioning, encryption, lifecycle, signed URL expiry, orphan handling and deletion semantics. Check whether local filesystem storage is used in production.

**C. Problem definition.** Lost or orphaned documents break audit evidence and DPDP deletion obligations. Expected behaviour: versioned, encrypted, lifecycle-managed storage with integrity checks and recoverable deletion.

**D. Implementation instructions.** Enable bucket versioning and default encryption; block public access. Use short-lived signed URLs scoped to tenant and object. Add checksums on write and a periodic integrity scan. Implement soft-delete with retention and a documented hard-delete path for erasure. Reconcile DB document rows to storage objects (orphans and missing). Document replication/backup and restore. Never serve objects through a path that bypasses authorization.

**E. Testing strategy.** Integration: upload/download/delete with two tenants. Security: signed URL expiry, cross-tenant object access denied. Integrity: corrupted object detected. Recovery: restore a version. Negative: missing object referenced by DB. Regression: existing uploads.

**F. Acceptance criteria.**
- [ ] Versioning, encryption and public-access block are enabled.
- [ ] Signed URLs are short-lived and tenant-scoped.
- [ ] DB↔storage reconciliation detects orphans and missing objects.
- [ ] Soft-delete and erasure follow retention policy.
- [ ] Integrity checks detect corruption.
- [ ] Restore of an object version is proven.

**G. Evidence and reporting.** Report bucket policy, lifecycle, reconciliation, tests, and cost/retention implications.

---

<a id="rel-10"></a>

### REL-10 — Plan capacity and prove it with load tests

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **REL-04, REL-06** · External **load-test environment** · Wave **4**

**B. Context and repository investigation.** Inspect metrics, worker concurrency, DB pool, file uploads, queue depth, and the blueprint’s target (e.g. p95 reads <300 ms). Determine current capacity assumptions and any benchmark scripts.

**C. Problem definition.** Capacity is unknown, so scaling is reactive. Expected behaviour: a measured model of users, tenants, invoices, filings and storage, with headroom and scaling triggers.

**D. Implementation instructions.** Build a load-test scenario for the critical journeys (login, list invoices, reconcile, export, file simulation) at 1x/2x/5x expected peak. Measure throughput, p50/p95/p99, error rate, DB connections, CPU/memory, queue age. Identify bottlenecks and add scaling triggers. Document cost per 1,000 invoices/filings. Re-run quarterly and after major changes. Do not test production with synthetic load without approval.

**E. Testing strategy.** Load test in staging with production-like data volume and Postgres. Negative: saturation behaviour degrades gracefully. Verify rate limits and timeouts. Compare against SLOs. Record test artifacts.

**F. Acceptance criteria.**
- [ ] A capacity model exists with assumptions and headroom.
- [ ] Load tests cover critical journeys at 1x/2x/5x.
- [ ] p95/p99 and error rates are recorded.
- [ ] Bottlenecks and scaling triggers are documented.
- [ ] Cost per unit is estimated.
- [ ] No production load test without written approval.

**G. Evidence and reporting.** Report model, test results, bottlenecks, triggers, and cost estimates.
