---
owner: platform-architecture
lastReviewed: 2026-11-23
status: current
evidence: docs/architecture/overview.md
---

# Production reference architecture (OPS-01)

**Status: blessed.** This is the one supported production shape. Everything else
in the repository is development, CI, or explicitly unsupported.

| Shape                                    | Status                                   | Notes                                                                                                 |
| ---------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Kubernetes + Helm (this document)        | **Blessed production**                   | PostgreSQL, standalone worker, S3-compatible storage, external secrets                                |
| `docker compose --profile pg`            | Development / staging rehearsal          | Same components, single host, no HA; MinIO stands in for S3                                           |
| `docker compose up` (SQLite)             | Prototype only                           | Not supported for a paying firm                                                                       |
| `docs/deploy-hosted-vps.md` (single VPS) | Development / unsupported for production | Fine for a pilot; no autoscaling, PDB, PITR or network boundary                                       |
| Bare `next start` + SQLite               | Development only                         | `DEPLOYMENT_PROFILE=production` refuses to boot without the explicit `ALLOW_SQLITE_PROD` escape hatch |

Enforcement lives in code, not this table: `lib/env.ts` fails boot for a
`DEPLOYMENT_PROFILE=production` install that lacks PostgreSQL, S3 storage or
(while filing live) real DSC signing; `scripts/preflight-prod.mts` checks the
same invariants plus storage/worker/backup evidence.

## 1. Diagram

```mermaid
flowchart LR
  user[CA firm browser] -->|HTTPS 443| dns[DNS app.example.com]
  dns --> ingress[Ingress + TLS<br/>cert-manager]
  ingress -->|:3000| web1[Web pod 1]
  ingress --> web2[Web pod 2]
  ingress --> webN[Web pod N (HPA 3–12)]

  subgraph cluster[Kubernetes namespace]
    web1 & web2 & webN -->|5432 TLS| pg[(PostgreSQL 16<br/>PITR + read replica)]
    web1 & web2 & webN -->|443| s3[(S3-compatible<br/>bucket, versioned)]
    worker[Worker pod<br/>JobQueue + MailOutbox] -->|5432| pg
    worker -->|443| s3
    worker -->|587 STARTTLS| smtp[Transactional SMTP]
    web1 & web2 & webN -->|587| smtp
    migrate[Migration Job<br/>advisory lock] -->|5432 owner role| pg
    migrate -->|pg_dump| backup[(Backup bucket / PVC)]
    webN -.->|/api/metrics| prom[Prometheus]
    worker -.->|heartbeat row| pg
  end

  secrets[Secret manager<br/>Vault / External Secrets] -.->|mounted env| web1
  secrets -.-> worker
  secrets -.-> migrate
```

## 2. Components, ports and boundaries

| Component             | Replicas      | Port        | Responsibility                                   | Boundary          |
| --------------------- | ------------- | ----------- | ------------------------------------------------ | ----------------- |
| Ingress               | managed       | 443         | TLS termination, body-size limit, WAF/rate limit | Public            |
| Web Deployment        | 3–12 (HPA)    | 3000        | Next.js routes, auth, uploads, reads             | Cluster-internal  |
| Worker Deployment     | 1+            | none        | JobQueue drain, mail outbox, scheduler           | No inbound        |
| Migration Job         | 1 per release | none        | `prisma migrate deploy` under advisory lock      | Runs before app   |
| PostgreSQL            | managed / HA  | 5432        | System of record, RLS, queue, audit              | Private subnet    |
| S3-compatible storage | managed       | 443         | Uploads, parsed NDJSON, exports                  | Private endpoint  |
| SMTP                  | managed       | 587         | Verification, invitations, reports               | Egress allow-list |
| Prometheus            | managed       | scrape 3000 | `/api/health`, `/api/metrics`                    | Cluster-internal  |

Ports exposed publicly: **443 only**. PostgreSQL, S3 and SMTP are never exposed
to the internet. The NetworkPolicy templates allow egress only to DNS, the
database CIDR (5432), HTTPS (443) and SMTP (587).

## 3. Secrets

Secrets are **never** in `values.yaml`, the image, or a ConfigMap. The chart
references `secrets.existingSecret` or an `ExternalSecret`:

| Variable                                                | Source                                  | Used by                |
| ------------------------------------------------------- | --------------------------------------- | ---------------------- |
| `DATABASE_URL`                                          | secret manager                          | web, worker, migration |
| `AUTH_SECRET`                                           | secret manager (`openssl rand -hex 32`) | web                    |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET` | secret manager                          | web, worker            |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`                   | secret manager                          | web, worker            |
| `FILING_*`, `FILING_SIGNING_*`                          | secret manager                          | web, worker            |
| `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`        | secret manager                          | web                    |
| `METRICS_TOKEN`                                         | secret manager (optional)               | `/api/metrics`         |

`pnpm secrets:validate` checks presence, format, placeholders, paired
credentials and file permissions — names only, never values. Kubernetes should
mount secrets as files with `0400`/`0600`; the chart never templates them.

## 4. Data flows

1. **Upload** → ingress → web → `MAX_UPLOAD_BYTES` check → local temp → S3
   (`uploads/<id>.raw`) → parsed NDJSON (`parsed/<id>.ndjson`) → cache on disk.
2. **Read** → web → local cache → on miss, S3 fetch once → stream. S3 is the
   source of truth; the local disk is a cache.
3. **Job** → web enqueues `JobQueue` row (idempotency key) → worker claims with
   a conditional update, heartbeats the lease, retries with backoff, parks in
   `dead` after `maxAttempts`.
4. **Filing** → web/worker → filing gateway → audit evidence + compliance row.
   Live filing requires channel credentials and remote DSC signing.
5. **Audit** → append-only audit log; compliance evidence rows are hash-chained.

## 5. Resource sizing (starting point)

| Workload   | Requests                 | Limits           | Scaling signal                                      |
| ---------- | ------------------------ | ---------------- | --------------------------------------------------- |
| Web        | 250m CPU / 512Mi         | 1 CPU / 1Gi      | CPU 70%, memory 80%, min 3                          |
| Worker     | 100m CPU / 256Mi         | 500m / 512Mi     | queue age (`ledgerly_queue_oldest_pending_seconds`) |
| Migration  | 100m CPU / 256Mi         | 500m / 512Mi     | one-shot                                            |
| PostgreSQL | 2 vCPU / 8Gi / 100Gi SSD | provider-managed | connections, IOPS, replica lag                      |

`DATABASE_POOL_MAX × web replicas` must stay below the database's
`max_connections` with headroom for the worker and migration role.

## 6. Health, readiness and failure modes

`GET /api/health` is both:

- **liveness**: the process answers;
- **readiness**: `200` only when the database round-trip succeeds and
  (with `DEPLOYMENT_DATABASE=postgres`) the applied migration count is at least
  the count shipped in the build. A behind-schema replica stays out of the LB.

`/api/metrics` exposes queue depth/age/dead and worker heartbeat age. Alerts:

| Alert         | Condition                                      | Action                                           |
| ------------- | ---------------------------------------------- | ------------------------------------------------ |
| Worker absent | `ledgerly_worker_stale == 1` for 5m            | Check worker pod + heartbeat table               |
| Queue stuck   | `ledgerly_queue_oldest_pending_seconds > 3600` | Scale worker / inspect slow handler              |
| Dead letters  | `ledgerly_queue_dead > 0`                      | Fix cause, replay with `replayDeadJob` (audited) |
| DB down       | `/api/health` 503 on all pods                  | Failover; do not restart pods                    |

Failure modes and expected behaviour:

- **DB unavailable**: pods stay alive, readiness 503, LB stops routing; no
  migration runs.
- **S3 unavailable**: uploads fail with a readable error; reads use cache; the
  preflight storage round-trip fails, blocking go-live.
- **Worker crash mid-job**: lease expires, another worker re-claims; handlers
  are idempotent and the queue is at-least-once.
- **Bad release**: `helm --atomic` rolls back; if the migration was not
  backward compatible, roll forward (see release-rollback.md).

## 7. Backup and recovery

- PostgreSQL: managed PITR with a documented RPO ≤ 5 minutes and RTO ≤ 1 hour.
  Nightly logical dump to a versioned bucket for portability.
- Pre-migration dump: the migration Job writes a custom-format dump to the
  backups PVC/bucket before applying anything (`PRE_MIGRATION_BACKUP_DIR`).
- S3: bucket versioning + lifecycle; object lock for compliance evidence.
- Restore drill: `pnpm drill:backup` writes a receipt; preflight treats a stale
  or missing receipt as a failure/warning.

## 8. Deployment checklist (from scratch)

- [ ] DNS A/AAAA record for the ingress host.
- [ ] TLS certificate (cert-manager issuer or managed certificate).
- [ ] PostgreSQL 16 provisioned, TLS enforced, PITR on, owner + runtime roles created.
- [ ] Runtime role is **not** owner/superuser and cannot `BYPASSRLS`.
- [ ] `prisma/rls.sql` applied; `RLS_ENABLED=true`; `/api/health` reports enforcement.
- [ ] S3 bucket created, versioned, private; credentials in the secret manager.
- [ ] SMTP credentials verified; sender domain authenticated (SPF/DKIM).
- [ ] Secret manager entries created; `pnpm secrets:validate` passes.
- [ ] ExternalSecret synced (or the existing Secret applied by the platform team).
- [ ] `helm upgrade --install` with an **immutable digest**; pre-upgrade migration Job succeeds.
- [ ] `helm history --max 5` shows the new revision; previous revisions retained.
- [ ] `pnpm preflight:prod -- --out preflight.json` passes; artifact stored.
- [ ] Smoke: login, upload, profile, report export; filing in simulation.
- [ ] Alerts wired: worker stale, queue age, dead letters, 5xx rate, DB down.
- [ ] Backup restore rehearsed and receipt present.

### Timing

| Step                                       | Wall clock  |
| ------------------------------------------ | ----------- |
| Provision DB + bucket + secrets (parallel) | ~20 min     |
| Namespace, ExternalSecret, chart install   | ~6 min      |
| Migration Job (cold schema)                | 1–3 min     |
| Rollout to 3 ready pods                    | ~2 min      |
| Preflight + smoke                          | ~4 min      |
| **From-scratch total**                     | **~35 min** |

## 9. What is intentionally unsupported

- SQLite in production (`DEPLOYMENT_PROFILE=production` refuses).
- Local-disk storage behind more than one replica.
- More than one process running migrations (the advisory lock serialises them,
  but the deployment contract is one Job).
- The mock DSC provider with a live filing gateway.
- Console mail in production.

`docs/deploy-postgres.md` and `docs/deploy-hosted-vps.md` remain useful runbooks
for development, staging and pilots, but this document is the production
contract.
