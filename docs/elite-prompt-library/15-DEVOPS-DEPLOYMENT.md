# Domain 15 — DevOps and Deployment

**Verified baseline.** `Dockerfile`, `docker-compose.yml`, `charts/ledgerly`, `values-staging.yaml`, `.github/workflows/ci.yml`, `tenancy-compliance.yml`, `scripts/preflight-prod.mts`, `scripts/worker.mts`, and `lib/server/job-worker.ts` exist. CI uses `pnpm` while the repository contains `package-lock.json` and npm scripts (verified inconsistency). Some CI steps use `|| true`.

Bless **one** production path: PostgreSQL + worker + S3-compatible storage. Make it excellent before supporting more.

---

<a id="ops-01"></a>

### OPS-01 — Define and document a single blessed production architecture

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **OPS-05** · External **cloud/K8s or VM** · Wave **1**

**B. Context and repository investigation.** Inspect `Dockerfile`, `docker-compose.yml`, `charts/ledgerly`, `values-staging.yaml`, `docs/deploy-postgres.md`, `docs/deploy-hosted-vps.md`, and `lib/server/storage/`. Enumerate supported deployment shapes and their differences. Identify what is actually tested.

**C. Problem definition.** Supporting SQLite, Compose, Helm and VPS equally means none is production-grade. Expected behaviour: one documented reference architecture with components, network boundaries, data flows, scaling and failure modes.

**D. Implementation instructions.** Write `docs/architecture/production-reference.md`: app replicas, worker, PostgreSQL with PITR, S3-compatible object storage, secret manager, ingress/TLS, DNS, observability, backup, and migration job. Define resource requests/limits, health checks, autoscaling signals and network policies. Mark other shapes as development/unsupported. Provide a deployment checklist and a diagram. Align Helm/compose defaults with the reference.

**E. Testing strategy.** Deploy the reference in staging from scratch. Smoke the critical journeys. Verify health/readiness, worker registration, storage and DB connectivity. Negative: missing dependency fails readiness. Document timing.

**F. Acceptance criteria.**
- [ ] One reference architecture is documented and deployed in staging.
- [ ] Components, ports, secrets and data flows are explicit.
- [ ] Health/readiness and scaling signals are defined.
- [ ] Other deployment shapes are labelled development/unsupported.
- [ ] A from-scratch deploy succeeds within the documented time.
- [ ] Smoke journeys pass.

**G. Evidence and reporting.** Report diagram, manifests, deploy timings, smoke results, and unsupported shapes.

---

<a id="ops-02"></a>

### OPS-02 — Harden the container image and supply chain

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **OPS-01** · External **registry/scanner** · Wave **2**

**B. Context and repository investigation.** Inspect `Dockerfile` multi-stage build, base image, user, entrypoint, `.dockerignore`, native dependencies (better-sqlite3, sharp, DuckDB), and build scripts. Determine whether it runs as non-root and whether the image includes dev dependencies or secrets.

**C. Problem definition.** A bloated or root-running image increases attack surface and CVE exposure. Expected behaviour: minimal, non-root, reproducible image with SBOM and scanning.

**D. Implementation instructions.** Use a pinned minimal base; multi-stage build; install only production deps; run as non-root with a read-only root filesystem where possible; drop capabilities; set `NODE_ENV=production`; add a healthcheck. Generate an SBOM and scan for critical/high CVEs in CI. Pin digests. Ensure no `.env`, source maps or test fixtures are copied. Document required writable paths. Sign the image if the registry supports it.

**E. Testing strategy.** Build and run the image; non-root assertion; healthcheck; scan. Negative: missing writable dir fails clearly. Reproducibility: same digest inputs. Regression: app starts and serves.

**F. Acceptance criteria.**
- [ ] Image runs as non-root with minimal packages.
- [ ] No secrets/dev files are included.
- [ ] SBOM is generated and scanned.
- [ ] Critical/high CVEs block or are triaged with owner.
- [ ] Base image is pinned.
- [ ] Container starts and passes healthcheck.

**G. Evidence and reporting.** Report image size, user, scan results, SBOM, and accepted CVEs.

---

<a id="ops-03"></a>

### OPS-03 — Harden the Helm chart for production

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **OPS-01** · External **Kubernetes** · Wave **3**

**B. Context and repository investigation.** Inspect `charts/ledgerly` templates, `values-staging.yaml`, probes, resources, security contexts, PDBs, NetworkPolicies, HPA and secret handling. Check whether migrations run as a Job and whether the worker is a separate deployment.

**C. Problem definition.** A chart that runs without probes, limits or network policy is not production-ready. Expected behaviour: secure defaults, separate app/worker, migration job, and tested upgrades/rollbacks.

**D. Implementation instructions.** Add securityContext (non-root, read-only FS), resource requests/limits, liveness/readiness/startup probes, PDB, HPA signals, NetworkPolicies, service account/RBAC least privilege, and external secret references. Separate app and worker deployments. Add a pre-upgrade migration Job with a lock. Support rolling updates and rollback. Validate with `helm lint` and `helm template`; deploy to a test cluster.

**E. Testing strategy.** `helm lint`, `helm template` snapshots, kubeconform/kubeval. Deploy/upgrade/rollback in a test cluster. Negative: missing secret fails fast. Probe test: unready pod removed.

**F. Acceptance criteria.**
- [ ] Chart passes lint and schema validation.
- [ ] App and worker are separate workloads.
- [ ] Probes, limits, PDB and NetworkPolicy are configured.
- [ ] Migrations run as a locked Job.
- [ ] Upgrade and rollback are tested.
- [ ] Secrets are referenced, not templated into values.

**G. Evidence and reporting.** Report templates, lint/template output, cluster test, and remaining cluster-specific assumptions.

---

<a id="ops-04"></a>

### OPS-04 — Repair and strengthen CI/CD consistency

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **QA-01** · External **CI** · Wave **1**

**B. Context and repository investigation.** Inspect `.github/workflows/ci.yml` and `tenancy-compliance.yml`. Note `pnpm` usage vs `package-lock.json`, `|| true` on audit/migrate/validate, duplicated installs, missing caching/concurrency, and whether deployment is gated. Check Node versions and action pinning.

**C. Problem definition.** CI can report green while ignoring security and migration failures, and the package manager mismatch makes builds non-reproducible. Expected behaviour: one deterministic pipeline with required gates and no silent failures.

**D. Implementation instructions.** Standardize on the repository’s actual package manager/lockfile. Remove `|| true` from security/migration/validation steps. Add dependency caching, concurrency cancellation, least-privilege `GITHUB_TOKEN`, pinned actions by SHA, and environment protection for deploys. Split fast PR checks from nightly heavy checks. Publish artifacts (JUnit, coverage, SBOM). Fail the workflow on any required step failure.

**E. Testing strategy.** Deliberately fail each gate. Verify caching and concurrency. Verify a fork PR cannot access secrets. Verify deploy requires approval. Measure pipeline duration.

**F. Acceptance criteria.**
- [ ] One package manager/lockfile is used consistently.
- [ ] No security/migration step is allowed to fail silently.
- [ ] Actions are pinned and permissions minimized.
- [ ] Deploys require environment approval.
- [ ] Pipeline duration is measured and reasonable.
- [ ] A seeded failure blocks merge/deploy.

**G. Evidence and reporting.** Report workflow changes, gate list, durations, and any check intentionally advisory.

---

<a id="ops-05"></a>

### OPS-05 — Enforce environment validation at boot

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **—** · External **none** · Wave **0**

**B. Context and repository investigation.** Inspect `lib/env.ts`, `.env.example`, `serverEnv()`, `lib/engine/filing/gateway.ts`, `lib/server/modules.ts`, and startup/preflight code. Determine which variables are required per profile, which are validated, and whether a half-configured live mode can boot.

**C. Problem definition.** Missing or contradictory configuration surfaces as runtime 500s or, worse, silent simulation. Expected behaviour: fail-fast validation with profile-aware requirements and no secrets printed.

**D. Implementation instructions.** Define a Zod schema per deployment profile (`development`, `test`, `production`) and per feature (RLS, filing live, e-invoice sandbox, DSC, Razorpay, storage, mail). Validate cross-field constraints (e.g. live filing requires channel credentials; production forbids mock DSC). Produce a machine-readable readiness report that names missing variables (names only). Fail boot for production-critical gaps. Keep development defaults explicit.

**E. Testing strategy.** Unit: profile matrix, cross-field rules, redaction. Boot: production missing var fails; dev succeeds. Negative: live flag with missing credential. Regression: existing env tests.

**F. Acceptance criteria.**
- [ ] Required variables are validated per profile and feature.
- [ ] Cross-field contradictions fail at boot.
- [ ] Error output names variables but never values.
- [ ] Production cannot boot with mock statutory signing.
- [ ] A readiness report is available.
- [ ] Development defaults are explicit and documented.

**G. Evidence and reporting.** Report schema, profiles, failure matrix, and variables that remain optional.

---

<a id="ops-06"></a>

### OPS-06 — Automate database migrations with lock, backup and rollback

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **REL-06, OPS-05** · External **Postgres** · Wave **1**

**B. Context and repository investigation.** Inspect `prisma/migrations-postgres`, `scripts/switch-provider.mjs`, `package.json` scripts, Helm hooks/compose entrypoints, and `docs/deploy-postgres.md`. Determine whether migrations run automatically, concurrently, or as the owner role. Check for destructive changes.

**C. Problem definition.** Concurrent app replicas can race migrations, and an irreversible migration can turn a deploy into an outage. Expected behaviour: a single locked migration job, pre-migration backup, expand/contract changes and a tested rollback.

**D. Implementation instructions.** Run migrations in a dedicated Job/step with an advisory lock, using the owner/migration role (not the runtime role). Take a pre-migration backup or snapshot. Require expand/contract for destructive changes: add nullable, backfill, deploy code, then constrain/remove. Add a migration approval checklist and a dry run. Store migration version and checksum. Test rollback for the last release.

**E. Testing strategy.** Apply from scratch and incrementally. Concurrent deploy test: only one migration runs. Backup/restore before migration. Rollback test. Negative: destructive migration without approval is blocked. Regression: app boots after migration.

**F. Acceptance criteria.**
- [ ] Migrations run once under an advisory lock.
- [ ] Migration role is separate from runtime role.
- [ ] A pre-migration backup is taken.
- [ ] Destructive changes follow expand/contract.
- [ ] Rollback is tested for the last release.
- [ ] Migration version/checksum is recorded.

**G. Evidence and reporting.** Report job design, lock test, backup, rollback, and any irreversible migration.

---

<a id="ops-07"></a>

### OPS-07 — Make workers and background jobs reliable

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **REL-05** · External **queue backend (if any)** · Wave **2**

**B. Context and repository investigation.** Inspect `lib/server/job-queue.ts`, `queue.ts`, `job-worker.ts`, `scripts/worker.mts`, `queue-health.ts`, and scheduled jobs. Determine lease/visibility timeout, retry, dead-letter, idempotency, graceful shutdown and poison-message handling.

**C. Problem definition.** A worker crash can lose a filing, duplicate an email or leave a queue stuck. Expected behaviour: at-least-once delivery with idempotent handlers, lease recovery, DLQ and observability.

**D. Implementation instructions.** Define job types and idempotency keys. Implement lease acquisition with heartbeat, visibility timeout, bounded retries with backoff, dead-letter with reason, and manual replay. Add graceful shutdown (stop claiming, finish/abandon). Ensure handlers are idempotent and transactional with business writes. Add queue age/depth/failure metrics and alerts. Separate critical compliance jobs from best-effort notifications. Test poison messages.

**E. Testing strategy.** Integration: crash mid-job, lease expiry, duplicate delivery, poison message, graceful shutdown. Idempotency: same job twice → one effect. Negative: retry storm. Metrics: queue age alert. Regression: existing queue tests.

**F. Acceptance criteria.**
- [ ] Jobs are idempotent and safe under at-least-once delivery.
- [ ] Expired leases are recovered.
- [ ] Poison messages go to a DLQ with reason.
- [ ] Replay is manual and audited.
- [ ] Graceful shutdown loses no acknowledged work.
- [ ] Queue metrics and alerts exist.

**G. Evidence and reporting.** Report job model, lease/retry settings, tests, and failure modes still possible.

---

<a id="ops-08"></a>

### OPS-08 — Validate secrets and configuration in deployment

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **OPS-05, SEC-07** · External **secret manager** · Wave **1**

**B. Context and repository investigation.** Inspect Helm/compose secret wiring, `.env.example`, `lib/env.ts`, and preflight. Determine whether secrets are templated into values, stored in CI, or referenced from a manager. Check file permissions and rotation.

**C. Problem definition.** A deployment can start with placeholder or missing secrets and fail only when a customer files. Expected behaviour: pre-deploy validation of presence, format and permissions without exposing values.

**D. Implementation instructions.** Add a preflight command that validates required secret keys, formats (length/prefix where known), file permissions and mutual consistency. Integrate it into the deploy gate. Reference secrets from a manager/CSI driver; do not commit or template them. Add rotation runbooks and version metadata. Fail the deploy, not the first request.

**E. Testing strategy.** Unit: format checks. Deploy: missing/placeholder secret blocks. Negative: secret value never printed. Rotation test. Regression: local dev.

**F. Acceptance criteria.**
- [ ] Deploy preflight validates presence, format and consistency.
- [ ] Placeholder secrets are rejected in production.
- [ ] Secret values are never printed.
- [ ] Secrets come from a manager, not values files.
- [ ] Rotation is documented and tested.
- [ ] A missing secret blocks deploy.

**G. Evidence and reporting.** Report checks, manager integration, rotation, and secret names (not values).

---

<a id="ops-09"></a>

### OPS-09 — Define release, rollback and roll-forward strategy

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **OPS-04, OPS-06** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect deployment workflow, image tagging, migration ordering, feature flags and changelog. Determine whether a rollback is safe with the current schema and whether the previous image is retained.

**C. Problem definition.** A bad release without a tested rollback becomes a prolonged outage, especially with schema changes. Expected behaviour: immutable artifacts, backward-compatible schema, canary/staged rollout and a documented decision tree.

**D. Implementation instructions.** Use immutable image digests and retain N previous versions. Deploy with a canary or staged rollout and health/SLO checks. Define rollback vs roll-forward criteria, especially after a migration. Use feature flags to disable risky paths without redeploy. Automate rollback for failed health checks. Document data implications. Rehearse both paths in staging.

**E. Testing strategy.** Deploy a bad image → automatic rollback. Rollback after a backward-compatible migration. Roll-forward when schema is incompatible. Feature-flag kill test. Measure detection/recovery time.

**F. Acceptance criteria.**
- [ ] Artifacts are immutable and previous versions are retained.
- [ ] Canary/staged rollout with automated abort exists.
- [ ] Rollback and roll-forward criteria are documented.
- [ ] Rollback is rehearsed after a migration.
- [ ] Feature flags can disable risky paths.
- [ ] Recovery time is measured.

**G. Evidence and reporting.** Report strategy, rehearsal timings, schema constraints, and remaining single points of failure.

---

<a id="ops-10"></a>

### OPS-10 — Automate production preflight and go-live evidence

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **OPS-05, OPS-08, REL-07** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `scripts/preflight-prod.mts`, `scripts/pilot-readiness.mts`, health endpoints and the blueprint’s release gates. Determine what preflight checks and whether it can pass with mocks/placeholders.

**C. Problem definition.** Go-live depends on a human remembering ten checks; missing one causes a failed pilot. Expected behaviour: one command that verifies configuration, DB, RLS, storage, mail, worker, backups, filing/DSC mode and produces signed evidence.

**D. Implementation instructions.** Expand preflight to check: env schema, DB connectivity/migrations/role posture, RLS posture, object storage write/read/delete, queue/worker heartbeat, mail transport, backup freshness, signing provider mode, filing mode/credentials, and feature flags. Output JSON + human report with pass/fail and remedy. Exit non-zero on any required failure. Store the report as a release artifact. Never print secrets. Add a one-page go-live checklist.

**E. Testing strategy.** Run against a healthy staging environment; run with each required dependency broken. Verify non-zero exit and precise remedy. Verify no secrets. Compare report to actual health.

**F. Acceptance criteria.**
- [ ] One command checks all go-live prerequisites.
- [ ] Every check has a pass/fail and remedy.
- [ ] Required failures exit non-zero.
- [ ] The report is stored with the release.
- [ ] No secrets appear.
- [ ] A non-author can execute the checklist.

**G. Evidence and reporting.** Report checks, staging output, failure matrix, and prerequisites still manual.
