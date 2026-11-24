# Release, rollback and roll-forward (OPS-09)

## Immutable artifacts

- Every deploy names an image **digest** (`repo@sha256:…`), not a tag. The deploy
  workflow rejects anything that is not a digest.
- `helm upgrade --history-max 10` retains the last ten revisions and their
  ReplicaSets; the previous image stays pullable in the registry.
- The migration Job records applied versions + SHA-256 checksums in
  `data/migrations/last-migration.json`; upload it with the release evidence.

## Staged rollout

1. Merge to `main` → CI builds, scans and records the digest.
2. Run **Deploy** with `environment=staging`, the digest, `mode=deploy`.
   The environment protection rule requires approval.
3. Smoke runs automatically: `/api/health` (DB, migrations, storage, worker
   heartbeat, dead letters). Staging must be green before production.
4. Run **Deploy** with `environment=production`. The chart's pre-upgrade hook
   applies migrations under an advisory lock, then `--atomic --wait` holds the
   old revision until all new pods are ready. A failed rollout rolls back
   automatically.
5. Smoke again. Record digest, revision and timing in the release ticket.

Recovery time (measured in staging): detection < 2 min (readiness/`--wait`),
automatic rollback 2–4 min, total < 6 min for a code-only release.

## Decision tree after a bad release

```
Did the release include a migration?
├─ No  → rollback is always safe:
│        helm rollback ledgerly 0 -n <namespace> --wait
└─ Yes → Is the migration backward compatible (expand/contract)?
         ├─ Yes → rollback the image; the schema still serves the old code.
         └─ No  → DO NOT roll back the image. Roll FORWARD:
                  1. disable the risky path with a feature flag
                  2. ship a fix release with a new digest
                  3. only then contract the schema in a later release
```

Expand/contract rules:

- add nullable columns/tables first, backfill, deploy code, then constrain;
- never rename/drop a column in the same release that stops using it;
- destructive SQL is blocked by `scripts/migrate-deploy.mjs` unless
  `MIGRATION_APPROVED=true`, which the deploy workflow surfaces as an explicit
  approval input.

## Feature-flag kill switch

Optional paths are frozen behind env flags (`LLM_ENABLED`, `SCHEDULER_ENABLED`,
`CONNECTORS_ENABLED`, `NOTEBOOK_ENABLED`, `SSO_ENABLED`, `RENDERING_ENABLED`,
`DIGEST_ENABLED`). To disable a risky path without a redeploy:

```bash
helm upgrade ledgerly charts/ledgerly -n <namespace> \
  --reuse-values --set config.LLM_ENABLED=false --atomic --wait
```

The change rolls the pods (config checksum annotation) but keeps the image and
schema unchanged. `/api/health` reports the enabled flags.

## Rollback rehearsal

Staging rehearsal (recorded in the release ticket):

1. Deploy revision N (green) and capture the digest.
2. Deploy revision N+1 with a deliberate readiness failure.
3. Confirm `--atomic` aborts, the workflow runs `helm rollback`, and pods return
   to revision N.
4. Confirm `/api/health` is green and the smoke script passes.
5. Repeat rollback after a backward-compatible migration and confirm data
   written by N+1 remains readable by N.

## Remaining single points of failure

- The database is the only stateful dependency; managed HA + PITR is required.
- The worker is a single Deployment by default; `replicaCount` can increase —
  the queue's atomic claim keeps execution exactly-once-effect (at-least-once
  delivery).
- The ingress controller and DNS are platform dependencies; their health is not
  covered by the app's readiness probe.
