---
owner: platform-architecture
lastReviewed: 2026-11-23
status: current
evidence: .github/workflows/governance.yml
---

# Governance calendar (GOV-02, GOV-09, GOV-10)

Automation does the measuring; humans own the decisions. Nothing here requires
a manual spreadsheet.

## Every pull request

`pnpm governance:check` runs in the `quality` job and the governance workflow:

| Gate | Script | Fails on |
|---|---|---|
| Architecture map current | `scripts/architecture-map.mjs --check` | stale committed graph, unowned top module, missing directory |
| Debt markers | `scripts/debt-counter.mjs` | growth in compliance/security markers, unowned markers |
| Type escapes | `scripts/type-escape-audit.mjs` | new `any` in `lib/server`/`lib/engine`/`app/api`, any `@ts-ignore`, suppression without reason |
| Prisma standard | `scripts/prisma-lint.mjs` | new schema violation, critical violation without owner/target |
| Raw SQL | `scripts/dialect-audit.mjs` | new `Unsafe` raw query |
| Dependencies | `scripts/dependency-audit.mjs` | denied license, unreviewed unused runtime dep, dev package imported at runtime |
| Boundaries | `scripts/boundary-check.mjs` | new violation, expired exception |
| Error semantics | `scripts/error-envelope-audit.mjs` | regression in envelope coverage, empty catches, stack exposure |
| Documentation | `scripts/docs-check.mjs` | unregistered/stale doc, new broken link, live claim without evidence |

`pnpm gov:dialect:parity` runs in the governance workflow against a real
PostgreSQL service; it asserts SQLite/PostgreSQL behavioural parity.

## Every Monday, 06:00 UTC

The governance workflow runs on a schedule and:

1. executes all gates above,
2. writes a debt snapshot to `docs/engineering/debt-snapshots/<date>.json`,
3. regenerates `docs/engineering/debt-trend.md`, and
4. uploads `qa-report/governance/` as a 90-day artifact.

The snapshot is retained even when a gate fails (`if: always()`), so trend
comparison survives a red build.

## First Monday of the month — 45-minute review

Owner: platform-architecture. Attendees: one owner per area with a positive
delta in the trend report.

1. Open `docs/engineering/debt-trend.md`; compare with the previous month.
2. For every positive delta in compliance/security markers, `any`, boundary
   violations or skipped tests: name an owner and a target date in
   `docs/engineering/technical-debt.md`.
3. Review the top 20 burn-down items; close items with evidence (a merged PR,
   a passing test, or a removed exception).
4. Review boundary exceptions expiring within 60 days; fix or renew with a
   written reason.
5. Review `docs/engineering/license-exceptions.json` and
   `docs/engineering/unused-dependencies.json` for expiries.
6. Confirm `pnpm gov:docs` is green and no live claim lacks evidence.
7. Record decisions in the meeting notes linked from this page.

## Quarterly

- Re-baseline `docs/engineering/technical-debt-baseline.json`,
  `type-escape-baseline.json`, `prisma-lint-baseline.json` and
  `boundary-baseline.json` **downward** after clean-up; upward changes need an
  ADR-level justification.
- Re-run `pnpm audit --prod --audit-level=high` and confirm the 30-day SLA for
  critical CVEs.
- Verify the architecture map still names an owner for every top-30 module.

## Ownership of the gates

| Gate | Owner |
|---|---|
| Architecture map, boundaries, docs | platform-architecture |
| Debt inventory and trend | platform-architecture |
| Type escapes | server-platform |
| Prisma standard | data-platform |
| Dialect parity | data-platform |
| Dependencies and licenses | build-platform |
| Error envelope | api-platform |
