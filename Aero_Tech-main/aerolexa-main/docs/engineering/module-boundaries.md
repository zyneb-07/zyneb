---
owner: platform-architecture
lastReviewed: 2026-11-23
status: current
evidence: qa-report/governance/boundary-report.md
---

# Module boundaries (GOV-07)

Documented boundaries decay unless CI blocks new crossings. The rules below
mirror the contexts in `docs/architecture/overview.md`; they are enforced by
`node scripts/boundary-check.mjs` with a time-boxed exception budget.

## Rules

| Rule | From | May not import | Why |
|---|---|---|---|
| `engine-no-server` | `lib/engine/**` | `lib/server`, `app`, `components` | The engine is the pure domain layer; server/UI concerns stay outside it |
| `server-no-ui` | `lib/server/**` | `app`, `components` | Server modules must not pull in React/UI modules |
| `ui-no-prisma` | `components/**`, non-API `app/**` | `@/generated/prisma`, `@prisma/client`, `@/lib/db` | UI talks to server actions or API routes, never Prisma directly |
| `billing-no-filing` | `lib/server/billing.ts` | filing internals (`engine/filing`, `server/gst-*`, `server/dsc-*`, `server/signoff*`) | Billing integrates through a narrow port, not filing internals |
| `engine-no-react` | `lib/engine/**` | `react`, `react-dom`, `next/*` | Engine code stays runtime-agnostic |

`lib/server → components` is additionally enforced with zero tolerance through
ESLint `import/no-restricted-paths` (`.eslintrc.json`). The script covers the
edges that still have baselined violations.

## Current budget

As of 2026-11-23: **36** violations, all baselined in
`docs/engineering/boundary-baseline.json` with owner and expiry `2027-03-31`.

| Rule | Baselined violations |
|---|---|
| `ui-no-prisma` | 25 |
| `engine-no-server` | 11 |
| others | 0 |

The budget is a ceiling, not a target: the expected direction is down. Each
exception carries `owner`, `reason` and `expires`. An exception that is still
violating after its expiry fails CI until the import is fixed or the exception
is renewed by review.

## Commands

```bash
pnpm gov:boundaries                 # gate: fails on new/expired violations
node scripts/boundary-check.mjs --update-baseline
```

`--update-baseline` is for **reviewed** changes only. It preserves existing
owners/reasons/expiries and adds newly observed violations with the rule owner
and a default expiry; raising the budget must be explained in the PR.

## Weekly report

The governance workflow writes `qa-report/governance/boundary-report.md` and
uploads it with the run artifact. It lists violations by rule, every new
violation, and every expired exception. The monthly review reads the report and
assigns an owner to each new crossing.

## Adding a rule

1. Add the `from`/`to` pattern and rationale to `RULES` in
   `scripts/boundary-check.mjs`.
2. Run the check; if the codebase already violates it, add the violations to
   the baseline with an owner and expiry (never a bare suppression).
3. Document the rule in this file and reference it from the architecture map.
