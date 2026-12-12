# Three gaps — implementation report

Date: 12 December 2026
Scope: Ledgerly CA firm workspace (`Aero_Tech-main/aerolexa-main`)
Order: shared exception record → ledger anomaly engine → firm profitability

## What this report covers

The earlier product review named three real gaps in Ledgerly:

1. reconciliation exceptions lived in separate screens and had no shared record;
2. there was no voucher-level anomaly engine for ledgers;
3. the firm cockpit showed workload, but not profitability.

All three are now built. This report says what changed, how it works, what was
checked, and what still needs a live check.

## Summary

| Gap                     | Engine                                                                 | Storage                                       | API                                                                 | Surface             |
| ----------------------- | ---------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------- | ------------------- |
| Shared exception record | `lib/server/exception-record.ts`                                       | `PracticeException`, `PracticeExceptionEvent` | `/api/organization/exceptions`, `/api/organization/exceptions/[id]` | `/gst-recon` queue  |
| Ledger anomaly engine   | `lib/engine/ledger-anomaly.ts`                                         | none (compute only)                           | `/api/ca/ledger-anomaly`                                            | API                 |
| Firm profitability      | `lib/engine/firm-profitability.ts`, `lib/server/firm-profitability.ts` | cost rates in `Organization.settings`         | `/api/organization/practice/profitability`                          | `/operations` panel |

## 1. Shared exception record

### Why

GST, TDS and bank reconciliation each showed their own exceptions. A reviewer
could not answer three questions in one place:

- who owns this exception;
- when it is due;
- how and when it was closed.

### Data model

`PracticeException` holds:

- `organizationId`, optional `engagementId`;
- `source` (`gst`, `tds`, `bank`, `ledger`) and a stable `sourceRef`;
- `title`, `detail`, `amountMinor`, `severity`, `status`;
- `ownerId`, `ownerName`, `dueDate`;
- `evidence` (JSON string array);
- `resolutionNote`, `resolvedAt`, `createdById`;
- timestamps.

The unique key is `(organizationId, source, sourceRef)`. A repeated run updates
the same row. It does not create a duplicate.

`PracticeExceptionEvent` is an append-only trail with these kinds: `created`,
`assigned`, `noted`, `resolved`, `dismissed`, `reopened`.

### Rules

- A new row starts as `open`.
- Assigning an owner sets `assigned` and records the owner's firm membership.
- Closing (resolve or dismiss) needs a note of at least 3 characters.
- A resolved exception that a later run raises again returns to `open`, with a
  `reopened` event. The old close note stays on the trail.
- Only firm members can read or change the queue. Queries are scoped by
  `organizationId`.

### API

- `GET /api/organization/exceptions` — queue, counts and trail. Optional
  `status` and `source` filters.
- `POST /api/organization/exceptions` — record 1–500 exceptions from one run.
- `PATCH /api/organization/exceptions/[id]` — `assign`, `resolve`, `dismiss`,
  `reopen`, `note`.

### Surface

`/gst-recon` now has a **Track N in review queue** button in the Exceptions
card. It sends only the invoice key, verdict, reasons and tax difference. The
purchase register and GSTR-2B rows are still not saved.

The queue below the reconciliation shows evidence, owner, due date, close note
and trail. A user can assign a member, set a due date, resolve, dismiss, reopen
or add a note.

## 2. Ledger anomaly engine

### Why

The repo had metric and log anomaly detection, but nothing that read accounting
vouchers. A CA needs voucher-level signals before sign-off.

### Rules

`detectLedgerAnomalies` checks five things:

1. **Duplicate payment** — same party and same amount, paid more than once
   inside a short window. Impact is every payment after the first.
2. **Backdated entry** — posted more than `backdatingDays` after the voucher
   date. Impact is the voucher amount.
3. **Round-sum journal** — a manual journal at or above the large threshold,
   with an exact round figure. Reported as a documentation check with zero
   measured impact.
4. **Period-end clustering** — a month where at least three vouchers and the
   configured share fall in the last days. Impact is the value of those
   vouchers.
5. **After-hours posting** — weekend or outside business hours. Informational
   only. It never claims misconduct.

Defaults are configurable per call: duplicate window, duplicate floor, large
journal floor, round multiple, period-end days and share, minimum vouchers,
backdating grace, business hours.

### Output

Each finding has:

- a rule id and severity;
- the voucher ids and a rupee impact;
- a plain detail line;
- evidence lines.

The report also has per-rule counts, total impact, vouchers scanned and
methodology.

### API

`POST /api/ca/ledger-anomaly` takes vouchers and optional thresholds. Amounts
are paise.

## 3. Firm profitability

### Why

The firm cockpit answered "what is late and who owns it". It did not answer
"which client and which member make money".

### Engine

`summariseFirmProfitability` computes:

- **Revenue** — invoice subtotal in the period. GST is excluded. Void invoices
  are excluded.
- **Collected** — paid invoices in the period.
- **Standard value** — billable minutes × the rate recorded on the entry.
- **Cost** — all recorded minutes × the member's cost rate.
- **Margin** — revenue − cost.
- **Realisation** — revenue ÷ standard value.
- **Utilisation** — billable minutes ÷ all recorded minutes.
- **Effective hourly rate** — revenue ÷ billable hours.

A member without a cost rate is **unpriced**, not free. Their minutes are
reported as `unpricedMinutes` and the UI shows a warning. The margin is not
flattered by a missing rate.

Results are split by client and by member, and rolled up to firm totals.

### Storage and API

Cost rates are stored in `Organization.settings.practiceCostRatesMinor`, keyed
by user id, in paise per hour. Saving them needs ADMIN.

- `GET /api/organization/practice/profitability?from=&to=`
- `POST /api/organization/practice/profitability` with `{ costRates }`

### Surface

`/operations` now has a **Firm profitability** panel under Practice economics:

- period picker;
- revenue, cost, margin, realisation and utilisation cards;
- client and member tables;
- a cost-rate editor per member.

## Files added

- `lib/server/exception-record.ts`
- `app/api/organization/exceptions/route.ts`
- `app/api/organization/exceptions/[id]/route.ts`
- `components/ca/exception-queue.tsx`
- `lib/engine/ledger-anomaly.ts`
- `app/api/ca/ledger-anomaly/route.ts`
- `lib/engine/firm-profitability.ts`
- `lib/server/firm-profitability.ts`
- `app/api/organization/practice/profitability/route.ts`
- `components/ca/firm-profitability-panel.tsx`
- `__tests__/unit/ledger-anomaly.test.ts`
- `__tests__/unit/firm-profitability.test.ts`
- `prisma/migrations/20261212000000_add_practice_exceptions/migration.sql`
- `prisma/migrations-sqlite/20261212000000_add_practice_exceptions/migration.sql`

## Files changed

- `prisma/schema.prisma` — the two new models and their relations.
- `lib/types.ts` — `practiceCostRatesMinor` on organization settings.
- `components/ca/gst-recon-workspace.tsx` — track button and queue.
- `components/ca/operations-workspace.tsx` — profitability panel.
- `app/(app)/gst-recon/page.tsx` — comment corrected: registers are not saved,
  tracked exceptions are.
- `docs/engineering/prisma-lint-baseline.json` — one intentional baseline entry
  for the optional `engagementId`.

## Deploy

Apply the migration before the new routes run:

```bash
npm run db:deploy
```

The dev copy is already generated with `npx prisma generate`.

## Checks run

| Check                                    | Result                                     |
| ---------------------------------------- | ------------------------------------------ |
| `npm run typecheck`                      | Pass — 0 errors in 2,432 files             |
| Ledger anomaly tests                     | Pass — 14 tests                            |
| Firm profitability tests                 | Pass — 10 tests                            |
| `prettier --write` on changed files      | Pass                                       |
| SQLite migration on a temporary database | Pass — both tables and all indexes created |
| `prisma generate`                        | Pass                                       |

## Checks that need attention

- **Prisma lint** still fails on 13 violations that were already in the repo
  (`Task` and `Review*` models are not in the baseline). This change adds no
  new violation; the one intentional optional tenant key is baselined.
- **ESLint** cannot run: the repository's ESLint config does not match the
  installed ESLint 8 flat-config format. This is a repo config problem, not a
  problem in the new files.
- **Feature-registry check** fails on five missing docs paths that were already
  missing (`docs/product-surface-decisions.md`, the prompt index, the route
  contract). The new routes map through existing prefixes.
- **Full `tsc --noEmit`** runs out of memory on this machine. The project's
  sliced `npm run typecheck` is the supported check and it passes.

## Not verified

- The migration was not applied to a live database.
- The new screens were not opened in a browser. `/gst-recon` and `/operations`
  need a visual check after deploy.
- No end-to-end run created a real exception and closed it through the API.
  The unit tests cover the two pure engines only.

## Known limits

- The exception queue has no bulk assign and no email reminder yet.
- TDS and bank reconciliation do not write to the queue yet. The API accepts
  `source: "tds"` and `"bank"`, so wiring them is a small next step.
- The ledger anomaly engine is API-only. It is not on an audit screen yet.
- Profitability uses invoice date for collection because the payment date is a
  separate field. It does not spread revenue across the work period.
- Overhead, rent and partner drawings are not in the cost model. The margin is
  a contribution margin, not a net profit.
