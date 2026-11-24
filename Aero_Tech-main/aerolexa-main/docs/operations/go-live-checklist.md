# Go-live checklist (OPS-10)

Anyone on the release team can execute this. The automated command is the source
of truth; the manual items cover things no script can see.

## One command

```bash
DEPLOYMENT_PROFILE=production \
pnpm preflight:prod -- --out qa-report/preflight.json
```

Exit 0 is required. The report is JSON + human output, names variables but never
prints values, and is uploaded with the release evidence. A failing check prints
the exact remedy.

What it verifies:

- environment profile and cross-field contradictions (OPS-05);
- secret presence, format, placeholders, pairs and file permissions (OPS-08);
- database connectivity, runtime-role posture (no superuser/BYPASSRLS);
- migrations at the shipped count;
- object storage write → read → delete;
- queue depth/age/dead letters and the standalone worker heartbeat;
- backup receipt freshness;
- SMTP transport and the mail outbox;
- DSC provider (mock is blocked for production + live filing);
- filing gateway mode;
- enabled feature flags.

## Manual items

- [ ] Change ticket approved; rollback owner named.
- [ ] Backup restore rehearsed in the last 90 days (`data/backup-receipt.json` fresh).
- [ ] DNS/TLS verified from outside the cluster.
- [ ] SMTP test message delivered to a real inbox (not spam).
- [ ] Filing in simulation end-to-end; live filing only with signed DSC and
      written customer authorisation.
- [ ] Alert routes tested (worker stale, queue age, 5xx, DB down).
- [ ] On-call rota and escalation path published.
- [ ] Previous image digests retained in the registry.
- [ ] Release evidence attached: preflight JSON, image digest, SBOM, migration
      receipt, smoke output, helm revision history.

## After go-live (first 60 minutes)

- [ ] `/api/health` remains `ok` with migrations applied.
- [ ] `/api/metrics`: `ledgerly_worker_stale` is 0, queue age is falling.
- [ ] No new dead-letter jobs; mail outbox failed count is 0.
- [ ] Error rate and p95 latency within budget.
- [ ] One real customer journey completed and audited.
