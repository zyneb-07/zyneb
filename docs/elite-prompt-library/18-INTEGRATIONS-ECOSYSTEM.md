# Domain 18 — Integrations and Connector Ecosystem

**Verified baseline.** Connector code lives in `lib/engine/connectors/` (`tally.ts`, `config.ts`, `pull.ts`, `pushdown.ts`, `ca-portals.ts`), with `lib/server/connectors.ts`, `connector-sync.ts`, `connectors/crypto.ts`, and `lib/server/url-guard.ts`. `app/api/connectors/**`, `app/api/webhooks/route.ts`, and Prisma models `WebhookEvent`, `WebhookSubscription`, `Plugin`, `MarketplacePlugin` exist. Credential encryption at rest is claimed; verify the implementation and key management.

Integrations are an attack surface and a support burden. Every connector needs a contract, bounded retries, credential isolation and honest health.

---

<a id="int-01"></a>

### INT-01 — Formalise the integration architecture and connector contract

**A. Identity.** Priority **P2** · Complexity **L** · Depends on **ARCH-05** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `lib/engine/connectors/config.ts`, `pull.ts`, `pushdown.ts`, Tally, Zoho/GST/bank connectors, `lib/server/connectors.ts`, and the connector UI. Determine the implicit interface each connector implements and where vendor-specific logic leaks into sync/orchestration.

**C. Problem definition.** Connectors with ad-hoc interfaces are hard to test, monitor and extend, and one vendor’s quirk can break sync for all. Expected behaviour: a typed connector contract with capabilities, schemas, rate limits, retry semantics and health.

**D. Implementation instructions.** Define a `Connector` port: `describe()`, `testConnection()`, `discoverSchema()`, `pull(request)`, `push?(request)`, `rateLimit()`, `health()`. Separate transport, auth, mapping and orchestration. Provide a conformance kit every connector must pass. Keep vendor quirks inside adapters. Publish a connector capability matrix (incremental sync, pushdown, write-back). Do not add a new connector until the contract exists.

**E. Testing strategy.** Contract tests for every connector. Unit: mapping, pagination, rate-limit headers. Integration: stub server. Negative: auth failure, malformed response, timeout. Regression: existing connector tests.

**F. Acceptance criteria.**
- [ ] One connector port and conformance kit exist.
- [ ] Every shipped connector passes the kit.
- [ ] Orchestration contains no vendor-specific branches.
- [ ] Capabilities are published per connector.
- [ ] No new connector bypasses the contract.
- [ ] Existing connectors keep working.

**G. Evidence and reporting.** Report port design, connectors migrated, conformance results, and capabilities not supported.

---

<a id="int-02"></a>

### INT-02 — Manage connector credential lifecycle and tenant isolation

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **SEC-07** · External **vendor OAuth apps** · Wave **2**

**B. Context and repository investigation.** Inspect `connectors/crypto.ts`, credential models, OAuth flows (Xero/Zoho/Google/Microsoft), `xero-oauth.ts`, and API key storage. Determine how credentials are encrypted, scoped, refreshed, revoked and isolated per tenant/connector.

**C. Problem definition.** Long-lived or shared credentials can leak across tenants and cannot be rotated safely. Expected behaviour: per-tenant, encrypted, refreshable credentials with least-privilege scopes and revocation.

**D. Implementation instructions.** Store credentials encrypted with a tenant-bound data key. Implement OAuth refresh with expiry handling and re-consent prompts. Request minimum scopes. Separate connection identity from connector instance. Support disconnect/revoke and purge. Never log tokens or include them in errors. Add a credential health view (expiry, scopes, last refresh). Ensure a connector instance cannot be reassigned across tenants without re-auth.

**E. Testing strategy.** Unit: encryption, refresh, expiry, scope validation. Integration: OAuth stub success/failure/refresh. Security: cross-tenant credential use denied; no token in logs. Negative: revoked token, missing scope. Regression: existing connectors.

**F. Acceptance criteria.**
- [ ] Credentials are encrypted per tenant and never shared.
- [ ] OAuth refresh and re-consent work.
- [ ] Minimum scopes are requested.
- [ ] Disconnect revokes and purges.
- [ ] Tokens never appear in logs/errors.
- [ ] Credential health is visible.

**G. Evidence and reporting.** Report storage, refresh flow, scope choices, tests, and vendor-app configuration.

---

<a id="int-03"></a>

### INT-03 — Enforce per-connector rate limits and quotas

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **INT-01** · External **vendor APIs** · Wave **3**

**B. Context and repository investigation.** Inspect existing rate limiting (`rate-limit.ts`, `api-key-rate-limiter.ts`), connector pagination/backoff, and vendor headers. Determine whether limits are per tenant, per connector, per endpoint or global, and whether 429s are handled.

**C. Problem definition.** A noisy tenant can exhaust a shared vendor quota and break sync for everyone; ignoring 429s causes failures and bans. Expected behaviour: fair, per-tenant quotas with vendor-aware backoff and observability.

**D. Implementation instructions.** Implement a token-bucket/leaky-bucket limiter keyed by tenant + connector + endpoint class. Parse vendor rate-limit headers and respect `Retry-After`. Queue syncs fairly; cap concurrency. Expose quota usage and throttling metrics. Return a clear error to the user when a tenant exceeds its quota. Do not retry 429 immediately. Add a global circuit breaker for a vendor outage.

**E. Testing strategy.** Unit: bucket math, fairness, header parsing. Integration: stub 429/Retry-After, concurrent tenants. Negative: one tenant cannot starve another. Regression: sync throughput.

**F. Acceptance criteria.**
- [ ] Limits are per tenant/connector/endpoint class.
- [ ] `Retry-After` and vendor headers are honored.
- [ ] One tenant cannot exhaust another’s quota.
- [ ] Throttling is observable.
- [ ] Quota exhaustion produces an actionable error.
- [ ] Global vendor outage trips a breaker.

**G. Evidence and reporting.** Report limiter design, quotas, fairness test, and vendor limits.

---

<a id="int-04"></a>

### INT-04 — Add retries, idempotency and circuit breakers to sync

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **INT-01, INT-03** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `connector-sync.ts`, `pull.ts`, job queue retry semantics, and watermark/changelog handling. Determine whether a failed sync resumes correctly and whether records are duplicated.

**C. Problem definition.** Transient vendor failures cause duplicated records or stuck watermarks; a persistently failing vendor can tie up workers. Expected behaviour: idempotent sync with bounded retries, resumable watermarks and a circuit breaker.

**D. Implementation instructions.** Use a stable record key from the vendor plus a content hash. Upsert idempotently. Persist watermarks only after successful processing. Retry only transient errors with exponential backoff and jitter; classify permanent errors. Open a circuit after a failure threshold and probe with half-open. Record sync runs with counts, errors and duration. Support manual resume/backfill. Never advance a watermark on partial failure.

**E. Testing strategy.** Unit: retry classification, watermark, upsert. Integration: stub 5xx/timeout/partial page, duplicate delivery. Recovery: resume after crash. Negative: watermark advance on failure; circuit open behavior.

**F. Acceptance criteria.**
- [ ] Sync is idempotent under duplicate delivery.
- [ ] Watermarks advance only after complete processing.
- [ ] Retries are bounded and classified.
- [ ] Circuit breaker opens/probes/closes correctly.
- [ ] Sync runs are recorded with counts.
- [ ] Manual resume/backfill works.

**G. Evidence and reporting.** Report keys, watermark logic, retry/circuit settings, and recovery tests.

---

<a id="int-05"></a>

### INT-05 — Verify inbound webhooks and prevent replay

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **—** · External **webhook providers** · Wave **1**

**B. Context and repository investigation.** Inspect `app/api/webhooks/route.ts`, `WebhookSubscription`, `WebhookEvent`, Razorpay verification, and any connector webhook handling. Determine whether signatures are verified with raw bodies, whether timestamps are checked, and whether events are idempotent.

**C. Problem definition.** An unverified webhook can trigger payouts, syncs or state changes. A replayed event can duplicate them. Expected behaviour: verified, timestamp-bounded, idempotent webhook processing per provider.

**D. Implementation instructions.** Verify HMAC/RSA signatures using the raw body and a timing-safe compare. Validate timestamp tolerance and reject stale events. Persist provider event ID with a unique constraint before side effects. Process transactionally; return 2xx only after durable handling. Support secret rotation with multiple active secrets. Add per-provider verification adapters. Log metadata, never payload secrets. Provide a replay endpoint restricted to operators, audited.

**E. Testing strategy.** Unit: signature valid/invalid, stale timestamp, rotation. Integration: duplicate/out-of-order events. Negative: body re-serialization breaks signature; replay. Security: no secret leakage.

**F. Acceptance criteria.**
- [ ] Every inbound webhook is signature-verified with the raw body.
- [ ] Stale/replayed events are rejected or deduplicated.
- [ ] Event ID uniqueness prevents double side effects.
- [ ] Secret rotation is supported without downtime.
- [ ] Unknown providers are rejected.
- [ ] Replay is operator-only and audited.

**G. Evidence and reporting.** Report providers, verification, replay tests, and rotation procedure.

---

<a id="int-06"></a>

### INT-06 — Instrument connector runs for observability

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **REL-02, INT-04** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect sync run records, logs, metrics and error tracking. Determine whether a support engineer can answer “what happened in last night’s Zoho sync for tenant X?” without reading code.

**C. Problem definition.** Connector failures are opaque, so support escalates to engineering. Expected behaviour: per-run traces, metrics and structured errors with tenant-safe identifiers.

**D. Implementation instructions.** Emit spans for connect, auth, fetch page, map, upsert and watermark. Record counts (fetched/mapped/inserted/updated/skipped/failed), duration, bytes, retries and error class. Add metrics by connector and tenant hash. Build a run-detail view with a redacted error sample. Do not log payloads, tokens or PII. Correlate with the job/request ID.

**E. Testing strategy.** Unit: span attributes, redaction. Integration: sync emits expected counts. Negative: error path still records a run. Dashboard query smoke.

**F. Acceptance criteria.**
- [ ] Every sync run has a trace and record.
- [ ] Counts and error classes are visible per tenant.
- [ ] No payload/token/PII is logged.
- [ ] Support can diagnose a run without engineering.
- [ ] Runs correlate to jobs/requests.
- [ ] Metrics are bounded.

**G. Evidence and reporting.** Report spans, metrics, run view, and redaction tests.

---

<a id="int-07"></a>

### INT-07 — Build integration health monitoring and customer-visible status

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **INT-06** · External **vendor status APIs (optional)** · Wave **4**

**B. Context and repository investigation.** Inspect connector health fields, `ConnectorSync`/run models, and the connector UI. Determine whether stale or failing connections are surfaced to the tenant.

**C. Problem definition.** Silent sync failure means the CA reconciles against stale data. Expected behaviour: per-connection health with last success, staleness, errors and a next action, plus alerts.

**D. Implementation instructions.** Compute health from last success, watermark lag, consecutive failures, credential expiry and vendor incidents. Show a badge and a run history. Alert the tenant on repeated failure or stale data. Provide “test connection” and “resync” actions. Distinguish vendor outage from tenant misconfiguration. Publish internal vendor-health dashboards.

**E. Testing strategy.** Unit: health derivation, staleness. Integration: failing/stale/healthy states. API: health endpoint. Negative: no false healthy when data is stale. Regression: connector UI.

**F. Acceptance criteria.**
- [ ] Every connection has a health state with last success.
- [ ] Stale/failing connections alert the tenant.
- [ ] Vendor outage is distinguished from misconfiguration.
- [ ] Test/resync actions work and are audited.
- [ ] No stale connection shows “healthy”.
- [ ] Internal vendor health is visible.

**G. Evidence and reporting.** Report health model, alerts, tests, and vendor dependencies.

---

<a id="int-08"></a>

### INT-08 — Design a narrow, versioned plugin SDK

**A. Identity.** Priority **P3** · Complexity **L** · Depends on **INT-01, INT-09** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect `Plugin` and `MarketplacePlugin` models, any plugin loader, and partner docs. Determine whether plugins are just metadata or executable, and what a safe extension point could be.

**C. Problem definition.** A broad plugin API creates security and support risk; no API means no ecosystem. Expected behaviour: a deliberately narrow SDK for connectors, report templates and validation rules, versioned and sandboxed.

**D. Implementation instructions.** Define plugin types with explicit contracts: connector adapter, report template, validation rule. Publish a versioned SDK, manifest schema, capability declarations and compatibility range. Require signing and review. Do not allow arbitrary code execution inside the main process. Provide a local development kit and sample plugin. Log installed versions per tenant.

**E. Testing strategy.** SDK type tests, manifest validation, compatibility matrix, sandbox escape attempts. Negative: unsigned/expired plugin rejected. Regression: core unaffected.

**F. Acceptance criteria.**
- [ ] SDK supports at least three narrow plugin types.
- [ ] Manifests are versioned and validated.
- [ ] Unsigned/incompatible plugins are rejected.
- [ ] Plugins cannot execute arbitrary code in-process.
- [ ] A sample plugin passes the kit.
- [ ] Installed versions are tracked.

**G. Evidence and reporting.** Report SDK surface, sandbox model, tests, and deliberate exclusions.

---

<a id="int-09"></a>

### INT-09 — Sandbox plugins and enforce permissions

**A. Identity.** Priority **P3** · Complexity **L** · Depends on **INT-08, SEC-04** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect any plugin execution, connector permissions, tenant model, and secret access. Determine what a plugin could read or call today and whether there is a capability model.

**C. Problem definition.** A plugin with ambient access can exfiltrate client data. Expected behaviour: least-privilege capabilities, a sandbox, resource limits and audit.

**D. Implementation instructions.** Define capabilities (read connector data, emit report, validate invoice) granted per install with tenant consent. Run untrusted code in an isolated worker/container with no network by default, CPU/memory/time limits and an explicit egress allowlist. Provide only scoped APIs, never raw DB/env. Audit every install, permission change and invocation failure. Support revocation and bulk disable.

**E. Testing strategy.** Unit: capability enforcement. Integration: sandbox escape/network attempt blocked. Resource limit test. Negative: plugin without capability denied. Audit: install/revoke.

**F. Acceptance criteria.**
- [ ] Plugins receive only explicitly granted capabilities.
- [ ] Untrusted code runs isolated with resource limits.
- [ ] Network egress is denied by default.
- [ ] Raw DB/env access is impossible.
- [ ] Installs/permission changes/revocations are audited.
- [ ] Bulk disable works.

**G. Evidence and reporting.** Report capability model, sandbox, escape tests, and residual risk.

---

<a id="int-10"></a>

### INT-10 — Certify connectors with a conformance and regression suite

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **INT-01…05** · External **vendor sandboxes** · Wave **4**

**B. Context and repository investigation.** Inspect existing connector tests and fixtures. Determine whether each connector has recorded success/failure responses, pagination, auth refresh and mapping tests, and whether a connector can regress unnoticed.

**C. Problem definition.** Connectors break when vendors change APIs, and there is no gate to catch it. Expected behaviour: a conformance suite per connector with recorded fixtures and a live smoke test where credentials allow.

**D. Implementation instructions.** Build a shared conformance kit: auth, pagination, incremental sync, schema mapping, error taxonomy, rate limit, idempotency and disconnect. Store redacted recorded fixtures. Add a nightly live smoke for connectors with sandbox credentials, labelled as sandbox. Report a capability/health matrix. Fail the release on a broken connector or mark it degraded with customer notice.

**E. Testing strategy.** Offline fixture suite; live sandbox smoke; negative fixtures; regression on mapping. Measure pass/fail per connector. Security: fixtures contain no real credentials/PII.

**F. Acceptance criteria.**
- [ ] Every connector passes the shared conformance kit.
- [ ] Fixtures are recorded, redacted and versioned.
- [ ] Nightly sandbox smoke exists where credentials allow.
- [ ] A broken connector blocks or is visibly degraded.
- [ ] Capability matrix is published.
- [ ] No customer data is stored in fixtures.

**G. Evidence and reporting.** Report connector matrix, results, fixtures, and connectors not covered by live tests.
