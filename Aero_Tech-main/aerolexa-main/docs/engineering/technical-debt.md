---
owner: platform-architecture
lastReviewed: 2026-11-23
status: current
evidence: docs/engineering/technical-debt-baseline.json
---

# Technical-debt inventory (GOV-02)

The inventory is generated, not estimated. `node scripts/debt-counter.mjs`
scans `lib/`, `app/`, `components/`, `scripts/`, `prisma/`, `mobile/` and
`types/` for `TODO`, `FIXME`, `HACK`, `XXX`, `stub`, `prototype`,
`not implemented` and `simulation` markers, classifies each one, and fails when
the compliance or security category grows past the committed baseline.

## Current snapshot (2026-11-23)

| Category | Count | What it means |
|---|---|---|
| `intentional-stub` | 97 | Honestly labelled stubs/simulation statuses; not hidden gaps |
| `maintenance` | 100 | Prototypes, stubs and deferred refactors |
| `correctness` | 21 | Unfinished logic and explicit "not implemented" paths |
| `compliance` | 10 | Money, GST, DSC, RLS, tenancy or DPDP paths |
| `security` | 4 | Auth, secrets and credential paths |
| **Total** | **232** | Across the scanned source tree |

Severity: **7 critical**, 16 high, 112 medium, 97 low.

Markers by area (top): `lib/engine` 55, `lib/server` 38, `lib` 19,
`app/api` 16, `app` 10, `lib/features` 10, `scripts` 9.

The full machine-readable list — file, line, snippet, category, severity and
owner — is written to `qa-report/governance/technical-debt-current.json` on
every run.

## How classification works

| Marker | Default category |
|---|---|
| `TODO`, `HACK` | correctness (compliance/security when the line or path is in those domains) |
| `FIXME`, `not implemented` | correctness, high severity |
| `stub`, `prototype` | maintenance, unless labelled intentional |
| `simulation` | intentional-stub when it is a capability status label; otherwise maintenance |

"Intentional stub with an honest label" is distinguished from a hidden gap: a
line containing intentional/known-limitation/deferred language, or a
`simulation` capability status, is categorised `intentional-stub` with severity
`low`. It is still inventoried and owned.

## Critical items (7)

| File | Marker | Owner | Target |
|---|---|---|---|
| `lib/server/dsc-signer.ts` | DSC signing is a stub (`stub-eMudhra`) | dsc-operations | 2027-01-31 |
| `lib/server/gst-return-generator.ts:312` | Opening ITC not pulled from the electronic credit ledger | gst-compliance | 2026-12-31 |
| `lib/server/gst-return-generator.ts:313` | ITC 2A/2B not pulled | gst-compliance | 2026-12-31 |
| `lib/server/gst-return-generator.ts:360` | Reversal invoices not pulled | gst-compliance | 2026-12-31 |
| `lib/server/dpdp.ts:155` | Historical metadata-stub export (replaced by `portability-enhanced.ts`) | data-governance | 2026-12-31 |

Critical markers keep their owner and target in `technical-debt-baseline.json`;
the CI gate fails if a critical marker ever lacks one.

## Structural debt

| Item | Evidence | Risk | Owner |
|---|---|---|---|
| 171 foreign keys without supporting indexes | `qa-report/governance/prisma-lint.json` | query latency at scale | data-platform |
| 30 optional tenant keys | prisma lint | tenancy gaps | data-platform |
| 21 unindexed tenant keys | prisma lint | slow, unsafe scoping | data-platform |
| 58 API routes without the shared error envelope | `qa-report/governance/error-envelope.json` | inconsistent client handling | api-platform |
| 21 routes still using `console.error` | error audit | unstructured logs | api-platform |
| 36 baselined module-boundary crossings | `boundary-baseline.json` | change amplification | platform-architecture |
| 4 unsafe raw-SQL call sites (`lib/server/sql-lab.ts`) | `dialect-inventory.json` | injection surface | server-platform |
| 2 000+ `any`/cast escapes (207 `any` in scanned code) | `type-escape-baseline.json` | hidden defects in money paths | server-platform |

## CI marker counter

`scripts/debt-counter.mjs`:

- compares the current counts with
  `docs/engineering/technical-debt-baseline.json`;
- fails when `compliance` or `security` grows, or when any marker has no owner;
- writes the per-marker snapshot to `qa-report/governance/technical-debt-current.json`;
- never auto-advances the baseline. `--update-baseline` is a reviewed action,
  and the only acceptable direction is down.

## Burn-down plan — top 20

| # | Item | Category | Severity | Owner | Target |
|---|---|---|---|---|---|
| 1 | Replace the DSC signer stub with a real provider or gate it as unavailable | compliance | critical | dsc-operations | 2027-01-31 |
| 2 | Pull opening ITC from the electronic credit ledger | compliance | critical | gst-compliance | 2026-12-31 |
| 3 | Pull ITC 2A/2B into GSTR generation | compliance | critical | gst-compliance | 2026-12-31 |
| 4 | Pull reversal invoices into GSTR generation | compliance | critical | gst-compliance | 2026-12-31 |
| 5 | Remove the historical metadata-stub export path | compliance | high | data-governance | 2026-12-31 |
| 6 | Formalise the prototype RLS guard in `lib/auth/guard.ts` | compliance | high | auth-platform | 2026-12-31 |
| 7 | Index the 21 unindexed tenant keys | compliance | high | data-platform | 2027-01-31 |
| 8 | Make 30 optional tenant keys non-nullable | compliance | high | data-platform | 2027-02-28 |
| 9 | Index the highest-traffic foreign keys (reduce 171) | performance | high | data-platform | 2027-02-28 |
| 10 | Move the remaining 58 routes onto `toErrorResponse` | correctness | high | api-platform | 2027-01-31 |
| 11 | Replace 21 `console.error` calls with the structured logger | maintenance | medium | api-platform | 2027-01-31 |
| 12 | Parameterise the 4 unsafe SQL calls in `sql-lab.ts` | security | high | server-platform | 2026-12-31 |
| 13 | Burn down the 11 `engine-no-server` boundary exceptions | maintenance | medium | engine-platform | 2027-02-28 |
| 14 | Burn down the 25 `ui-no-prisma` boundary exceptions | maintenance | medium | product-web | 2027-03-31 |
| 15 | Reduce `any` in `lib/engine` (40) and `lib/server` (22) | maintainability | medium | server-platform | 2027-03-31 |
| 16 | Replace the OCR stub suite with the connector import pipeline | maintenance | high | ai-platform | 2027-02-28 |
| 17 | Remove or implement the notebook prototype widgets | maintenance | high | ai-platform | 2027-02-28 |
| 18 | Add the missing usage-metering table for API keys or drop the write | maintenance | medium | server-platform | 2027-01-31 |
| 19 | Map the remaining provider errors (GSTN, IRP, DSC, Razorpay) to domain codes | correctness | medium | api-platform | 2027-02-28 |
| 20 | Remove the three reviewed-but-unused dependencies or wire them up | maintenance | low | build-platform | 2027-03-31 |

## Monthly review

The first-Monday checklist in `docs/engineering/governance-calendar.md` owns
this inventory: compare the trend, assign an owner to every positive delta,
close items only with evidence (merged PR, passing test, or removed exception),
and re-baseline downward.
