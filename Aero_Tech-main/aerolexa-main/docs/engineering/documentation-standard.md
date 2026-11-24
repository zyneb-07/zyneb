---
owner: platform-architecture
lastReviewed: 2026-11-23
status: current
evidence: docs/docs-registry.json
---

# Documentation standard (GOV-09)

Documentation is small, owned and checkable. `node scripts/docs-check.mjs` runs
on every PR and in the weekly governance workflow.

## Document types and owners

| Type | Location | Owner | Review interval |
|---|---|---|---|
| Setup / onboarding | `README.md`, `docs/getting-started.md` | developer-experience | 90 days |
| Architecture | `docs/architecture/` | platform-architecture | 180 days |
| Engineering standards | `docs/engineering/` | platform-architecture | 180 days |
| ADRs | `docs/audit/` | compliance | 365 days |
| Runbooks | `docs/operations/`, `docs/DR-runbook.md` | operations | 90 days |
| Security | `docs/security/` | security | 90 days |
| Claims / compliance | `docs/audit/claims-register.md`, `docs/engineering/claims.json` | compliance | 90 days |
| Superseded material | `docs/archive/` | documentation | n/a |

## Front-matter

Governance-owned docs (`docs/engineering/**`, `docs/architecture/**`) must start
with YAML front-matter:

```yaml
---
owner: platform-architecture
lastReviewed: 2026-11-23
status: current        # current | aspirational | archived | deprecated
evidence: qa-report/governance/boundary-report.md
---
```

Legacy docs carry the same fields in `docs/docs-registry.json`; the registry is
the source of truth for owner, last review date and status. Every non-archived
doc under `docs/` must be registered.

## Checks

| Check | What it enforces |
|---|---|
| Registry coverage | Every doc is registered; registered files exist |
| Front-matter | Governance docs declare owner, review date, status and evidence |
| Links | Relative links resolve; new broken links fail (known ones are baselined in `docs/engineering/docs-broken-links-baseline.json`) |
| Claims | Every `live` claim in `docs/engineering/claims.json` points at evidence that exists; live feature-registry entries have valid evidence |
| Staleness | A doc older than its review interval is reported as stale |

## Claims

A statement that the product is live, certified or production-grade must be:

1. recorded in `docs/engineering/claims.json` with an owner and review date, and
2. either backed by `evidence` (a file that exists in the repo) or marked
   `aspirational`.

```bash
pnpm gov:docs
node scripts/docs-check.mjs --update-registry   # register new docs, refresh baseline
```

`--update-registry` never invents evidence: a new live claim without evidence
fails the next check.

## Archiving

Move superseded docs to `docs/archive/` and add a one-line note at the top of
the archived file naming its replacement. Archived docs are excluded from the
registry and link checks, so contradictions cannot silently survive.
