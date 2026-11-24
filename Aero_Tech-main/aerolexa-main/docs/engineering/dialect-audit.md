---
owner: data-platform
lastReviewed: 2026-11-23
status: current
evidence: docs/engineering/dialect-inventory.json
---

# Dialect audit — SQLite vs PostgreSQL (GOV-05)

QA-07 proves the schemas match structurally. This audit covers **behaviour**:
the same scenario must return the same answer on both providers, or the
difference must be documented and the portable form used in application code.

## Inventory (generated)

`node scripts/dialect-audit.mjs` scans `lib/`, `app/` and `scripts/` for raw SQL
and provider conditionals. Current inventory (`dialect-inventory.json`):

| Signal | Count |
|---|---|
| Raw SQL statements (`$queryRaw` / `$executeRaw`) | 24 |
| Tagged-template (parameterised) | 17 |
| Explicitly parameterised (`$queryRaw` with args) | 3 |
| **Unsafe** (`$queryRawUnsafe` / `$executeRawUnsafe`) | **4** |
| Provider branches (`provider === "postgresql"` etc.) | 0 |

All four unsafe sites are in `lib/server/sql-lab.ts` (lines 13, 22, 55, 61),
the deliberately isolated SQL lab. They are baselined in
`docs/engineering/dialect-baseline.json`; any **new** unsafe call fails CI.
Everything else is parameterised or provider-neutral Prisma.

Provider switching is handled by `scripts/switch-provider.mjs` at the schema
level rather than by runtime branches, which is why the branch count is zero:
the application code uses Prisma query APIs that both providers implement.

## Behavioural results

`node scripts/dialect-parity.mjs` runs the same eight scenarios against an
in-memory SQLite database and a real PostgreSQL database. Last run
(2026-11-23): **8/8 behaviours pass on both providers**.

| Behaviour | SQLite | PostgreSQL | Portable approach |
|---|---|---|---|
| Case-insensitive search | PASS | PASS | `LOWER(column) = LOWER($1)` |
| Bare `LIKE` case sensitivity | PASS (documented CI) | PASS (documented CS) | Never rely on bare `LIKE` for case folding |
| JSON field extraction | PASS | PASS | `json_extract(col,'$.k')` / `col->>'k'` behind one adapter |
| Nulls-last ordering | PASS | PASS | `ORDER BY CASE WHEN col IS NULL THEN 1 ELSE 0 END, col` |
| Transaction rollback | PASS | PASS | `BEGIN` / `ROLLBACK` via Prisma `$transaction` |
| Unique constraint | PASS | PASS | Rely on the DB constraint; handle `P2002` |
| Money as integer minor units | PASS | PASS | Integer cents; never Float |
| Boolean normalisation | PASS | PASS | Normalise `0/1` and `true/false` at the boundary |

### Documented differences (do not paper over)

1. **`LIKE` is case-insensitive in SQLite (ASCII) and case-sensitive in
   PostgreSQL.** The parity suite asserts the difference explicitly so a future
   change cannot silently "fix" one provider. Application code uses `LOWER()`.
2. **JSON operators differ.** SQLite uses `json_extract`; PostgreSQL uses `->>`
   / `#>>`. JSON access is isolated to the dialect adapter; PostgreSQL-only
   JSONB operators are not used in shared code.
3. **Booleans** are stored as `0/1` in SQLite and `boolean` in PostgreSQL.
   Normalise at the boundary; never compare a raw value to `true` in shared
   code.
4. **`NULLS FIRST/LAST`** is not portable. Use the explicit `CASE` ordering.
5. **Savepoints/`ON CONFLICT`** differ in edge behaviour. Shared code uses
   check-then-write inside a transaction; provider-specific upserts stay behind
   a provider gate.

## Gaps and follow-ups

| Gap | Owner | Target |
|---|---|---|
| Remove or harden the SQL lab's 4 unsafe calls | server-platform | 2026-12-31 |
| Add the parity script to the migration-contract job (it currently runs in the governance workflow) | data-platform | 2027-01-31 |
| Add a case-sensitivity regression for GSTIN search | gst-compliance | 2026-12-31 |
| Document any PostgreSQL-only feature before it is used (none currently in shared code) | data-platform | ongoing |

## Commands

```bash
pnpm gov:dialect                 # inventory + unsafe-call ratchet
pnpm gov:dialect:parity          # dual-provider behavioural suite (needs PostgreSQL)
```

The governance workflow provides a PostgreSQL 16 service container for the
parity run. SQLite development stays usable for the core flow because the
shared code avoids the dialect-specific constructs listed above.
