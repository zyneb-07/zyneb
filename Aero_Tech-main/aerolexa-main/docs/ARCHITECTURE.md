# Architecture Overview — Ledgerly / Aerolexa

> **Structured guides:** [Architecture docs index](architecture/README.md) ·
> [Control flow](architecture/control-flow.md) ·
> [App structure](architecture/app-structure.md)

## 1. Application Layout
- **Framework:** Next.js 15 (app‑router) with TypeScript.
- **Pages/UI:** `app/` directory contains route groups (`/(app)`), dashboards, GST filing UI, bank‑match UI, audit exports.
- **API Routes:** `app/api/…` – all server‑side logic (GST generation, bank matching, DSC signing, sign‑off workflow, pricing, etc.).
- **Middleware:** `middleware.ts` – runs on every request; enforces tenant context, RLS role switching, and auth guards (next‑auth session validation).
- **Server Actions / Actions:** Used sparingly; most logic lives in `lib/server/` modules.
- **Background Workers:** `scripts/worker.mts` scheduled via `npm run worker`; claims `scheduled-report` jobs and generates PDFs/reports.
- **File Storage:** DuckDB for analytical queries; S3 (`@aws-sdk/client-s3`) for arbitrary blobs; local `data/` folder for drills and exports.
- **Environment Splitting:** `.env` contains `DATABASE_URL` (ledgerly_app role), `DIRECT_URL` (aerolexa owner role for migrations), `MAIL_TRANSPORT=smtp`, `AUTH_REQUIRE_EMAIL_VERIFY=true`, `RLS_ENABLED=true`, `SCHEDULER_ENABLED=false`.

## 2. Database Architecture
- **Primary DB:** PostgreSQL (produced by `prisma migrate deploy`).
- **RLS (Row‑Level Security):**
  - Role `ledgerly_app` = `LOGIN PASSWORD '<random 48‑hex>' NOBYPASSRLS NOSUPERUSER`.
  - All 28 tables have `FORCE ROW LEVEL SECURITY` policies created by migration `20261121160000_rls_full_policies`.
  - Policies enforce that a query can only see rows belonging to the caller’s `organization_id` / `engagement_id` (via `lib/auth/guard.ts`).
  - A parallel owner role `aerolexa` (superuser) holds `DIRECT_URL` for migrations only; never used in production traffic.
- **Schema:** ~150 Prisma models (Workspace, Organization, Engagement, Invoice, GstEntity, etc.) – see `prisma/schema.prisma`.
- **Migrations:** Located in `prisma/migrations-postgres/` and `prisma/migrations/`. The RLS migration is `20261121160000_rls_full_policies`.
- **Backup/Drill:** `scripts/backup-drill.mjs` dumps the DB with `pg_dump -Fc`, restores to a fresh instance, verifies row count & checksum, and now (after fix) foreign‑key constraints.

## 3. Authentication & Authorization
- **Provider:** `next-auth` with JWT sessions.
- **Session:** `sessionVersion` bumped on password change / reset to invalidate all active sessions (SEC‑7).
- **MFA:** TOTP (RFC 6238) seeded with `AUTH_SECRET`; recovery codes stored bcrypt.
- **Role Model:** `User.isAdmin`, `OrganizationMember.role` (OWNER|ADMIN|MEMBER|AUDITOR), `EngagementMember.practiceRole` (PARTNER|MANAGER|REVIEWER|SENIOR|ASSISTANT|AUDITOR).
- **Guard:** `lib/auth/guard.ts` middleware checks:
  1. Valid next‑auth JWT.
  2. If `RLS_ENABLED=true`, injects `SET role = ledgerly_app;` per‑connection and validates that the user’s `organization_id` matches the request’s scope.
  3. Bypasses RLS only when `AUTH_REQUIRE_EMAIL_VERIFY=false` (admin only).
- **Email Verification:** `AUTH_REQUIRE_EMAIL_VERIFY=true` signs up users only after Mailpit (SMTP) verification.

## 4. Multi‑Tenant Architecture
- **Hierarchy:** `Organization` (firm) → `Engagement` (client silo) → `Project` (artifact container). Each `Engagement` has its own set of `Dataset`, `Invoice`, `WorkingPaper`, etc.
- **Isolation:** Enforced by RLS policies (see above) *and* by application‑level checks in `lib/server/portability.ts`, `partner-dashboard.ts`, `filing-reconciliation.ts` which wrap every DB call with `withOrganization` / `withTenantDb`.
- **Tenant Context:** A custom `withTenantDb` higher‑order component / server hook reads the JWT `organizationId` and sets the Prisma client’s `search_path` to the tenant‑specific schema (or adds `organization_id = $WHERE` clauses).
- **Data Ownership:** The owning user (`Workspace.user`) links to one `Workspace`; legacy single‑tenant mode is kept for backward compatibility but new deployments use the Organization‑Engagement model.

## 5. Accounting Data Flow
1. **Import** – User uploads CSV/Excel → `lib/engine/connectors/import-dataset.ts` parses rows, creates `Invoice`, `GstEntity`, etc.
2. **Validation** – `lib/engine/gst-2b-itc.ts` runs invoice‑by‑invoice against GSTR‑2B, marks eligibility for ITC.
3. **GST Return Generation** – `lib/server/gst-return-generator.ts` (new) aggregates invoices for the period and outputs GSTR‑1/3B JSON.
4. **Filing** – `app/api/books/[id]/gst-filing/route.ts` posts the JSON to the government sandbox or, in production, signs via DSC (see P3).
5. **Audit Trail** – Every change lands in `EngagementChangeLog` + `ErrorReport`; immutable, hash‑chained.
6. **Background Processing** – Worker (`npm run worker`) picks up `scheduled-report` jobs, runs filing‑canary, generates PDFs, and updates `ComplianceFilingRun` stage.

## 6. Financial Transaction Lifecycle
- **Creation** → **Import** → **Match** (bank‑match or manual) → **GST Classification** → **ITC Decision** → **GST Return JSON** → **DSC Signing** → **File** → **Audit Log** → **Archive**.

## 7. API Request Lifecycle
1. **Edge:** Next.js router → Middleware (auth + RLS).
2. **Validation:** Zod schemas (`lib/utils/zod-helpers.ts`).
3. **Business Logic:** Call to `lib/server/...` function.
4. **Database:** Prisma client with automatic RLS enforcement (via `setConfig({ raw: ... })` or `prisma.$executeRaw` if needed).
5. **Response:** JSON serialized; optional file download (PDF, CSV).
6. **Error Handling:** Central `error-boundary` in `middleware`; logged to `ErrorReport`.

## 8. Background Processing Architecture
- **Worker Process:** `tsx scripts/worker.mts` runs in a separate PM2/N process.
- **Job Queue:** Simple “claim‑complete” pattern: worker queries `ScheduledReport` where `stage = 'computed'` and `attempts < maxAttempts`, marks it `in_progress`, performs the work (GST PDF, bank‑match, DSC), then updates stage to `filed`/`acknowledged`.
- **Reliability:** Each attempt increments `attempts`; after `maxAttempts` the job is marked `failed` and an entry is added to `MailOutbox` for alert.

## 9. Deployment Architecture
- **Local Dev:** `docker-compose up -d` (services: `app`, `postgres`, `mailpit`, `worker` (privileged)).
- **Production (K8s) – WIP:** Helm chart under development (see T3). Chart injects:
  - `POSTGRES_HOST`, `MAIL_TRANSPORT`, `RLS_ENABLED`.
  - Resource limits (`memory: 2Gi`, `cpu: 1`).
  - Env‑var `NODE_OPTIONS=--max-old-space-size=3072`.
- **CI/CD:** GitHub Actions `ci.yml` (lint, test), `zap-scan.yml` (security scan). Deploy pipeline not yet fully wired (see T2).

## 10. Testing Architecture
- **Unit Tests:** `jest` with `@swc/jest` transformer; patterns `unit`, `components`, `api`.
- **Integration Tests:** `test:postgres` spins a temporary PostgreSQL container, runs Prisma schema, executes a subset of API routes.
- **E2E Tests:** `playwright` suite (`test:e2e`) covers login, GST filing, bank‑match, and tenancy audit.
- **Tenancy Audit:** `npm run tenancy:audit` (`tsx scripts/tenancy-audit.mts`) scans all `lib/server/*` for `withOrganization(` / `withTenantDb(`) wrappers and reports unwrapped files.
- **Coverage:** 336/339 suites pass (≈ 99 %); 4 272 tests pass (3 skipped). 

## 11. Identified Architectural Weaknesses
| Weakness | Impact | References |
|---|---|---|
| **Backup‑drill FK loss** (T5) | Restore may miss referential integrity → data‑corruption risk. | `scripts/backup-drill.mjs`, `data/backup-drill.json`. |
| **CSP unsafe‑inline** (T6) | Reduces security score; may be flagged by auditors. | `verify:csp` script. |
| **OOM under full test suite** (T1) | Developers can’t run full test locally; CI may also hit limits. | `NODE_OPTIONS` env, `scripts/check-memory.mjs`. |
| **No Helm chart / K8s deployment** (T2) | Teams wanting Kubernetes must rely on manual docker‑compose. | `charts/` not present. |
| **Missing pricing/GTM assets** (G1‑G3) | No self‑serve purchase path; sales‑led process only. | `app/pricing` not existent. |
| **RLS policy scope drift** | If new tables are added without a policy, they become globally readable. | `prisma/migrations-postgres/20261121160000_rls_full_policies/migration.sql`. |

---
*End of ARCHITECTURE.md*