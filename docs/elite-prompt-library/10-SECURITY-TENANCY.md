# Domain 10 — Security and Multi-Tenancy

**Verified baseline.** `lib/server/rls-status.ts` sets `RLS_QUERY_LAYER_WIRED = true`; `prisma/rls.sql`, `lib/server/rls.ts`, `tenant-db.ts`, `rls-boot-gate.ts`, `tenancy.ts`, `tenant-isolation.ts`, and `scripts/tenancy-audit.mts` exist. `docs/rls-default-on.md` warns that policies bind only when the app connects as a **non-owner** role and `RLS_ENABLED=true`. `lib/server/role-guards.ts`, `coa-guards.ts`, `firm-collaboration.ts`, `mfa.ts`, `api-keys.ts`, `api-key-auth.ts`, `url-guard.ts`, and `security-headers.ts` exist. No third-party penetration test evidence is in the repository.

The security rule is absolute: tenant isolation must not depend on a UI checkbox or a single route remembering a `where` clause.

---

<a id="sec-01"></a>

### SEC-01 — Prove database-level RLS enforcement with a non-owner role

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **—** · External **PostgreSQL** · Wave **0**

**B. Context and repository investigation.** Read `prisma/rls.sql`, `lib/server/tenant-db.ts`, `rls.ts`, `rls-status.ts`, `rls-boot-gate.ts`, and `docs/rls-default-on.md`. Determine which tables have policies, which use `FORCE`, which GUCs are set, and whether the runtime role is the owner/superuser. Run `npm run tenancy:audit -- --strict` and record the exact output.

**C. Problem definition.** RLS is wired but can be silently bypassed by an owner/superuser connection, and a missing GUC can hide every row. Expected behaviour: production refuses to boot in an unsafe RLS posture, and tests prove policies bind for the runtime role.

**D. Implementation instructions.** Add a boot assertion: if `RLS_ENABLED=true` in production and the connected role is owner/superuser/`BYPASSRLS`, refuse to start with an actionable message. Ensure `withTenantContext()` sets both workspace and organization GUCs inside a transaction. Cover every tenant table with `ENABLE` + `FORCE ROW LEVEL SECURITY`; add SELECT-only bootstrap policies for auth discovery. Add a health report of role, superuser flag, bypass flag, policy count and GUC presence. Document role provisioning and migration-role separation.

**E. Testing strategy.** Integration (real Postgres): app role cannot read another tenant’s rows; owner role can (to prove policies are the boundary); missing GUC returns zero rows; auth bootstrap still works. Boot: production + owner role fails. Negative: `RLS_ENABLED=true` with no policies fails safely.

**F. Acceptance criteria.**
- [ ] Production boot refuses an owner/superuser/bypass role when RLS is enabled.
- [ ] Every tenant table has forced RLS and a tested policy.
- [ ] Auth bootstrap works without leaking other tenants.
- [ ] Health reports the real enforcement posture.
- [ ] A test proves the app role cannot cross tenants even with a crafted ID.
- [ ] Migration role and runtime role are separated in docs.

**G. Evidence and reporting.** Report policy coverage, role posture, test output, and any table intentionally excluded.

---

<a id="sec-02"></a>

### SEC-02 — Validate the non-owner database role continuously

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **SEC-01** · External **PostgreSQL** · Wave **1**

**B. Context and repository investigation.** Inspect `rls-boot-gate.ts`, `rls-posture.ts`, `app/api/health`, and deployment manifests (`charts/ledgerly`, `docker-compose.yml`, `docs/deploy-postgres.md`). Determine how the runtime role is created and whether any deployment uses the owner URL.

**C. Problem definition.** A correct role in one environment can be replaced by an admin URL in another. Expected behaviour: every deployment proves its role is non-owner/non-superuser and fails closed otherwise.

**D. Implementation instructions.** Add a startup and periodic check that queries `pg_roles`, `pg_class` ownership and `current_user`, and reports a machine-readable posture. Fail readiness (not liveness) when unsafe. Add a Helm/compose value that requires an application role and rejects the owner URL. Add a CI integration test that provisions both roles and asserts the app path. Document emergency bypass with an explicit env and loud warning.

**E. Testing strategy.** Integration: owner, superuser, bypassrls, plain role. Deployment template test: owner URL rejected. Health: readiness false when unsafe. Negative: missing role. Regression: local SQLite profile boots without RLS.

**F. Acceptance criteria.**
- [ ] Readiness fails when the runtime role can bypass RLS.
- [ ] Deployment templates cannot silently use the owner role.
- [ ] Health output names the role and flags without secrets.
- [ ] A plain role passes and enforces policies.
- [ ] Emergency bypass is explicit, loud and audited.
- [ ] SQLite development still boots with a clear “RLS unavailable” posture.

**G. Evidence and reporting.** Report role checks, template changes, matrix results, and operational runbook updates.

---

<a id="sec-03"></a>

### SEC-03 — Build a cross-tenant isolation test matrix for the top routes

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **SEC-01** · External **PostgreSQL** · Wave **2**

**B. Context and repository investigation.** Inventory the top routes by sensitivity: books, invoices, GST returns, filing, DSC, payroll, audit, exports, connectors, members, client portal. Inspect `dataset-access.ts`, `tenancy.ts`, `tenant-isolation.ts`, and existing isolation tests. Identify routes that accept an ID without a tenant-scoped lookup.

**C. Problem definition.** One missed `where organizationId` is a breach. Point tests do not prove a matrix. Expected behaviour: an automated suite that attempts cross-tenant access on every critical route and fails on any data return.

**D. Implementation instructions.** Create two tenants with distinct data and actors. For each critical route, test: correct tenant succeeds; other tenant returns 403/404; crafted body/query ID cannot override; list endpoints never include foreign rows; exports and downloads are scoped; portal tokens are scoped. Include direct Prisma access attempts through API inputs. Run against real Postgres with RLS on and off (application guards must hold in both). Record coverage of routes.

**E. Testing strategy.** Integration: full matrix, both RLS modes. Authorization: role variants. Negative: IDOR, mass assignment, nested relation access, batch endpoints. Regression: run on every PR for changed routes and nightly for all. Performance: suite runtime budget.

**F. Acceptance criteria.**
- [ ] At least the top 25 sensitive routes have cross-tenant tests.
- [ ] No test returns another tenant’s data; a 404 is acceptable, data is not.
- [ ] Tests pass with RLS on and with application guards alone.
- [ ] IDOR and mass-assignment cases are covered.
- [ ] Coverage is reported and new routes must be added.
- [ ] Suite runs in CI within budget.

**G. Evidence and reporting.** Report route matrix, pass/fail, gaps, runtime, and any route that required a fix.

---

<a id="sec-04"></a>

### SEC-04 — Consolidate authorization into a testable policy layer

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **SEC-03** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `lib/auth/guard.ts`, `requireAuth`, `requireOrgRole`, `lib/server/role-guards.ts`, `coa-guards.ts`, `members.ts`, `firm-collaboration.ts`, and route-level checks. Determine whether authorization is consistent or reimplemented per route.

**C. Problem definition.** Scattered role checks drift and produce both over- and under-permission. Expected behaviour: one policy layer with explicit actions, resources and tenant scope, used by every route and UI gate.

**D. Implementation instructions.** Define policy decisions (`book.read`, `invoice.write`, `filing.submit`, `dsc.sign`, `audit.export`, `member.manage`, etc.) with role/attribute rules and tenant scope. Implement `authorize(actor, action, resource)` returning allow/deny with reason. Migrate the top 20 routes. Ensure UI visibility derives from the same policy (server-returned capabilities), not a separate role check. Log denials with actor/action/resource (no sensitive payload). Keep existing behaviour unless a documented bug is fixed.

**E. Testing strategy.** Unit: policy matrix for every role/action. API: allow/deny per route. UI: hidden actions match server denial. Negative: role escalation, cross-org, inactive member, auditor read-only. Regression: existing authorization tests.

**F. Acceptance criteria.**
- [ ] A single policy module owns authorization decisions.
- [ ] The top 20 routes use it; no duplicated role logic remains there.
- [ ] UI capabilities come from the server policy.
- [ ] Denials are logged and auditable.
- [ ] Role escalation and inactive members are denied.
- [ ] Behaviour changes are documented and tested.

**G. Evidence and reporting.** Report policy matrix, routes migrated, behaviour changes, and remaining direct checks.

---

<a id="sec-05"></a>

### SEC-05 — Define and enforce the organization/firm permission matrix

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **SEC-04** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `lib/server/firm-collaboration.ts`, `app/api/organization/firm/route.ts`, organization member models, `PracticeRole`, and the firm cockpit. Determine the current roles and whether partner/manager/article/auditor permissions are documented and enforced.

**C. Problem Definition.** Firms need least-privilege roles across clients, but ambiguous roles lead to articles seeing partner-only data or auditors editing books. Expected behaviour: a published matrix enforced in API and UI, with client-level scoping.

**D. Implementation instructions.** Define roles (Owner/Partner, Manager, Article/Staff, Auditor, Client user) and permissions per resource and action, including client/engagement scope. Enforce at the policy layer and in queries. Add an admin UI to view (not freely edit system roles) and assign. Support per-client access lists. Prevent self-escalation and last-owner removal. Audit role changes. Publish the matrix in docs.

**E. Testing strategy.** Unit: full role/action matrix. API: each role on each critical action. Tenant/client scope. Negative: self-escalation, removing last owner, auditor write. UI: controls hidden/disabled consistent with API. Regression: existing firm tests.

**F. Acceptance criteria.**
- [ ] The matrix is documented and implemented in one place.
- [ ] Auditor is read-only except permitted evidence actions.
- [ ] Client users cannot see other clients.
- [ ] Self-escalation and last-owner removal are blocked.
- [ ] Role changes are audited.
- [ ] UI and API agree on every tested action.

**G. Evidence and reporting.** Report roles, matrix, enforcement points, tests, and policy decisions needing product input.

---

<a id="sec-06"></a>

### SEC-06 — Conduct and remediate an API security audit

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **SEC-03, SEC-04** · External **none** (internal) / pen test later · Wave **2**

**B. Context and repository investigation.** Inspect middleware, CORS/CSRF, security headers, rate limits, API key scopes, file upload, SSRF guard, webhook verification, error envelopes and logging. Sample high-risk routes: auth, upload, connectors, filing, billing, exports, portal. Review `lib/server/security-headers.ts`, `rate-limit.ts`, `api-key-rate-limiter.ts`, `url-guard.ts`.

**C. Problem definition.** A broad API surface without a systematic audit hides injection, IDOR, SSRF, mass-assignment, CSRF and rate-limit gaps. Expected behaviour: a documented threat model and a prioritized, tested remediation list.

**D. Implementation instructions.** Produce `docs/security/api-audit.md` covering authentication, authorization, input validation, output encoding, CSRF/CORS, rate limits, file upload, SSRF, webhooks, secrets, error leakage and dependency risk. Fix P0/P1 findings: enforce schema validation, scope API keys, verify webhook signatures, block private IPs, cap payloads, sanitize errors. Add regression tests for every fix. Do not weaken controls to make a test pass.

**E. Testing strategy.** Unit/integration for each finding. Negative: SSRF private IP, oversized upload, invalid signature, replayed webhook, mass assignment, IDOR. Security headers test. Rate-limit test. Regression: full focused suite.

**F. Acceptance criteria.**
- [ ] A threat model and findings register exist with severity and owner.
- [ ] All P0/P1 findings are fixed or explicitly accepted with rationale.
- [ ] Each fix has a regression test.
- [ ] Error responses leak no stack traces or secrets.
- [ ] Uploads, webhooks, API keys and SSRF have explicit controls.
- [ ] No control was disabled to pass a test.

**G. Evidence and reporting.** Report findings, fixes, tests, accepted risks, and items requiring external validation.

---

<a id="sec-07"></a>

### SEC-07 — Centralise secrets management and eliminate secret sprawl

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **—** · External **secret manager/KMS (optional)** · Wave **1**

**B. Context and repository investigation.** Inventory every env var in `.env.example`, `lib/env.ts`, connector credentials, `connectors/crypto.ts`, DSC signing, Razorpay, SMTP, AI providers. Check `.gitignore`, git history for committed secrets (report, do not print values), Docker/Helm manifests, and logs. Note that `.env` exists locally but must never be committed.

**C. Problem definition.** A single leaked connector/DSC/payment secret compromises client data or money. Expected behaviour: one typed secret loader, encrypted storage for tenant credentials, rotation, redaction and no secrets in repo/logs.

**D. Implementation instructions.** Add a secret schema with required/optional scopes and startup validation. Support env and a secret-manager adapter. Encrypt tenant connector credentials with a KMS/data key and envelope encryption. Redact known secret fields in logs/errors. Add rotation procedures and versioning. Add a pre-commit/CI secret scanner. Never echo a secret in diagnostics. Document least-privilege access.

**E. Testing strategy.** Unit: loader, redaction, encryption round-trip, rotation. Integration: connector credential decrypt. Security: scanner catches a seeded secret; logs contain none. Negative: missing required secret fails closed. Regression: existing env behaviour.

**F. Acceptance criteria.**
- [ ] All secrets load through one typed, validated layer.
- [ ] Tenant credentials are encrypted at rest with a rotatable key.
- [ ] Logs/errors/diagnostics contain no secret.
- [ ] CI scans for committed secrets.
- [ ] Rotation is documented and tested.
- [ ] Missing required secrets fail closed with the variable name only.

**G. Evidence and reporting.** Report inventory (names only), storage, rotation, scanner results, and any secret requiring immediate rotation.

---

<a id="sec-08"></a>

### SEC-08 — Define encryption and key-management standards

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **SEC-07** · External **KMS/HSM** · Wave **3**

**B. Context and repository investigation.** Inspect encryption usage: bcrypt passwords, JWT HS256, connector crypto, file storage, backups, DSC signing. Determine algorithms, key sizes, key storage, rotation and whether any sensitive field is plaintext. Check `lib/server/storage/` and backup scripts.

**C. Problem definition.** Ad-hoc encryption without key rotation or purpose separation is fragile and hard to certify. Expected behaviour: a documented standard with envelope encryption, key rotation, purpose-bound keys and crypto-agility.

**D. Implementation instructions.** Publish a crypto standard: TLS 1.2+, AES-256-GCM for data at rest, bcrypt/Argon2 for passwords, asymmetric signing for tokens where appropriate, and no custom crypto. Use envelope encryption with a KMS master key and per-tenant data keys. Separate keys by purpose (connector credentials, documents, backups, signing). Add key version metadata and rotation with re-encryption jobs. Ensure backups are encrypted and keys are recoverable. Do not log plaintext or keys.

**E. Testing strategy.** Unit: encrypt/decrypt, wrong key, tamper, versioning. Integration: rotation re-encrypts and old data remains readable. Backup: restore with key. Negative: missing key fails closed. Security: no key in repo/env dump. Regression: existing auth.

**F. Acceptance criteria.**
- [ ] A written crypto standard exists and is followed.
- [ ] Data at rest uses envelope encryption with purpose-separated keys.
- [ ] Key rotation is tested and does not lose data.
- [ ] Backups are encrypted and key recovery is documented.
- [ ] No custom cryptographic primitive is introduced.
- [ ] Secrets/keys never appear in logs or repository files.

**G. Evidence and reporting.** Report algorithms, key hierarchy, rotation test, backup/key recovery, and gaps.

---

<a id="sec-09"></a>

### SEC-09 — Monitor security events and wire actionable alerts

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **SEC-04, SEC-06** · External **SIEM/alerting (optional)** · Wave **3**

**B. Context and repository investigation.** Inspect `lib/server/audit-events.ts`, `audit-logger.ts`, `error-tracking.ts`, `alerts.ts`, `ops-metrics.ts`, and auth logging. Determine which security events are recorded (failed login, MFA change, role change, API key creation, cross-tenant denial, export, DSC sign, filing) and whether they alert.

**C. Problem definition.** Audit logs exist but may not be monitored; a breach or privilege change can go unnoticed. Expected behaviour: a defined event taxonomy, tamper-evident storage, retention, and alerts on high-risk patterns.

**D. Implementation instructions.** Define security events with severity and required fields (actor, tenant, IP, user agent, action, result, correlation ID). Emit them consistently from auth, policy, admin, export, signing and filing. Protect logs from tenant tampering (append-only/hash chain). Add detection rules: repeated failed logins, MFA disable, role escalation, mass export, unusual filing, cross-tenant denials. Route critical alerts to the ops channel. Document retention and access.

**E. Testing strategy.** Unit: event schema and emission. Integration: trigger each event. Detection: seeded pattern fires once. Security: tenant cannot delete/modify events. Privacy: no payload content. Regression: audit UI/export.

**F. Acceptance criteria.**
- [ ] A documented event taxonomy exists and is emitted consistently.
- [ ] High-risk events alert within the stated window.
- [ ] Logs are tamper-evident and tenant-scoped.
- [ ] A tenant cannot delete its security events.
- [ ] Alert deduplication works.
- [ ] No sensitive content is logged.

**G. Evidence and reporting.** Report events, detection rules, alert routing, retention, and tests.

---

<a id="sec-10"></a>

### SEC-10 — Run a third-party penetration test and close all highs

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **SEC-03, SEC-06** · External **pen-test vendor; production-like staging** · Wave **4**

**B. Context and repository investigation.** Confirm no pen-test report exists in the repo. Inspect `docs/SECURITY_ASSESSMENT.md` and `docs/security-and-data.md` for prior internal findings. Define scope: web app, API, auth, tenant isolation, file upload, payment webhooks, mobile (if shipped).

**C. Problem definition.** Enterprise buyers require independent assurance; internal audits cannot substitute. Expected behaviour: a scoped test, a findings register, fixes for all highs, retest evidence and a public summary.

**D. Implementation instructions.** Commission a scoped test with rules of engagement and test accounts for two tenants. Triage findings by severity and exploitability. Fix all critical/high; fix mediums or accept with owner/date. Add regression tests for each fixed finding. Obtain a retest letter. Publish a responsible summary (no exploit details). Track remediation to closure.

**E. Testing strategy.** Retest each finding; regression suite; cross-tenant scenarios. Verify fixes in staging, not only locally. Negative: confirm the exploit no longer works.

**F. Acceptance criteria.**
- [ ] A signed pen-test report and retest letter exist.
- [ ] All critical/high findings are closed and retested.
- [ ] Medium findings have an owner and date.
- [ ] Regression tests cover each fixed finding.
- [ ] A public summary is published.
- [ ] No finding is marked fixed without retest evidence.

**G. Evidence and reporting.** Report scope, findings, fixes, retest status, accepted risks, and vendor/date.
