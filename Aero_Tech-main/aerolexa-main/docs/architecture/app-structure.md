---
owner: platform-architecture
lastReviewed: 2026-12-23
status: current
evidence: app/, lib/, prisma/, scripts/, __tests__/
---

# App Structure — Ledgerly / Aerolexa

This is the folder map and placement rulebook for the whole app. The runtime
flow between these folders is in [control-flow.md](./control-flow.md).

## 1. Top-level layout

| Path | Role | Notes |
|---|---|---|
| `app/` | Next.js 15 App Router UI and API routes | Pages, layouts, route handlers. Keep route files thin. |
| `app/api/` | HTTP API | One `route.ts` per resource/action under the domain folder. |
| `app/(app)/` | Signed-in workspace UI | Grouped layout with the main app shell. |
| `app/portal/`, `app/client/` | Client-facing portal UI | Token/account-scoped access. |
| `components/` | Shared UI components | `components/ui/` primitives, charts, feature widgets. |
| `lib/server/` | Server orchestration and services | Auth-aware services, DB access, adapters, workers, jobs, mail, billing. |
| `lib/engine/` | Pure domain engines | Calculations, parsers, validators, connectors, state machines. No DB or request objects. |
| `lib/auth/` | Session, guards, password, MFA | Auth context and role checks. |
| `lib/compliance/` | Capability truth and compliance labels | Shared capability metadata. |
| `lib/features/` | Feature registry and gates | Plan/feature mapping and route coverage. |
| `lib/file/` | File parsing and storage helpers | CSV/XLSX parsing, upload handling. |
| `lib/` (other) | Shared client-safe modules | Brand, format, i18n, PWA, UI helpers, types, workflow constants. |
| `prisma/` | Schema and migrations | `schema.prisma`, SQLite and PostgreSQL migration folders. |
| `public/` | Static assets and service worker | `sw.js`, offline page, manifest. |
| `scripts/` | Tooling and workers | Worker entry, typecheck, feature registry, tenancy audit, governance. |
| `__tests__/` | Unit, component, API, and E2E tests | Mirror the module name where possible. |
| `docs/` | Architecture, runbooks, audits, feature registry | See [architecture/README.md](./README.md). |
| `mobile/` | Mobile companion assets | Separate from the Next.js app. |
| `src-tauri/` | Desktop shell | Tauri configuration. |
| `types/` | Global shared type declarations | Keep small. |
| `generated/` | Generated Prisma client | Do not edit by hand. |
| `data/` | Local runtime data | Gitignored. OCR language data lives in `data/tessdata/`. |

## 2. Dependency direction

```mermaid
flowchart TD
  UI[app pages + components] --> API[app/api route handlers]
  API --> SRV[lib/server services]
  API --> AUTH[lib/auth guards]
  SRV --> AUTH
  SRV --> ENG[lib/engine pure logic]
  SRV --> DB[Prisma + withTenantDb]
  ENG --> TYPES[shared types]
  UI --> CLIENT[client-safe lib modules]
  WRK[scripts/worker.mts] --> SRV
  WRK --> JOBS[lib/server job + document + mail workers]
```

Rules:

- `lib/engine/` must stay pure and provider-agnostic. It can import types and
  helpers, but not Prisma, Next request objects, or `process.env`.
- `lib/server/` is the only layer that should query Prisma for request-driven
  work. Prefer `withTenantDb(ctx, ...)`.
- Client components (`"use client"`) must not import `lib/server/`, Prisma,
  `node:*` modules, or server secrets.
- API routes should call a server service instead of duplicating business
  logic.
- Cross-tenant scheduler queries are allowed only in files marked with the
  tenancy global-operator marker and a reason.

## 3. `lib/` areas

| Folder / module | Purpose |
|---|---|
| `lib/server/` | Services for documents, OCR capture, books, GST notices, compliance, billing, portal, DSC, filing, scheduler, workers. |
| `lib/engine/` | Accounting, GST returns/filing, TDS, payroll, compliance calendar, connectors, filing gateways, OCR port, document jobs, analytics engines. |
| `lib/engine/ocr/` | OCR port and adapters: `provider-port.ts`, `adapters.ts` (local tesseract, PDF rendering, HTTP). |
| `lib/engine/filing/` | Gateway interface, reference/simulation/live gateways, IRP envelope, signing contracts. |
| `lib/engine/connectors/` | Bank statement, Tally, Zoho, GST, and other external data parsers/connectors. |
| `lib/engine/compliance-calendar.ts` | Pure statutory due-date generator and task state. |
| `lib/engine/gst-returns.ts`, `gst-filing.ts` | GSTR-1/3B/9 preparation and reconciliation. |
| `lib/auth/` | `guard.ts` (`getAuth`, `requireAuth`, `requirePageAuth`, `ApiError`), session helpers. |
| `lib/compliance/` | `capability.ts` for honest status/provider/reference labels. |
| `lib/features/` | Registry of feature IDs, route prefixes, plan gates. |
| `lib/server/api.ts` | `ok`, `fail`, `toErrorResponse`, `readJsonBody`. |
| `lib/server/app-route-adapter.ts` | Adapter for older Pages Router handlers used by App Router routes. |
| `lib/server/tenant-db.ts` | Tenant-scoped transactions and RLS GUCs; fail closed. |
| `lib/server/scheduler.ts` | Isolated scheduled sweeps. |
| `lib/server/mail-outbox.ts` | Durable outbound mail queue, worker, retries. |
| `lib/server/job-worker.ts` | Durable `JobQueue` worker. |
| `lib/server/document-worker.ts`, `document-jobs.ts` | Document processing queue, leases, retries, overview. |
| `lib/server/client-portal.ts` | Portal token resolution, snapshot, uploads, payments, approvals. |
| `lib/server/billing.ts` | Razorpay checkout, verification, webhooks, dunning, usage, GST invoice. |
| `lib/env.ts` | Validated server env. Add every new env variable here. |

## 4. `app/api/` naming

Use a domain folder first, then the resource or action:

```text
app/api/<domain>/<resource>/route.ts
app/api/<domain>/<resource>/[id]/route.ts
app/api/<domain>/<resource>/<action>/route.ts
```

Examples already in the app:

- `app/api/coa/accounts/route.ts`, `app/api/coa/accounts/[id]/route.ts`
- `app/api/gst/notices/sync/route.ts`
- `app/api/tax/form-16/route.ts`
- `app/api/mobile/invoice-capture/route.ts`
- `app/api/dsc/sign/route.ts`, `app/api/dsc/validate/route.ts`
- `app/api/billing/checkout/route.ts`, `app/api/billing/webhook/route.ts`

## 5. Where new code goes

| Change | Place |
|---|---|
| Pure calculation or rule | `lib/engine/<domain>.ts` + unit test |
| Server workflow / DB access | `lib/server/<feature>.ts` |
| HTTP endpoint | `app/api/<domain>/.../route.ts` |
| Background sweep | `lib/server/<feature>.ts` called from `scheduler.ts` inside `try/catch` |
| Queue worker | `lib/server/<feature>-worker.ts` started from `scripts/worker.mts` |
| External integration | Adapter in `lib/server/` or `lib/engine/` with env vars in `lib/env.ts` |
| Capability label | `lib/compliance/capability.ts` |
| Shared enum/constants | `lib/<name>-constants.ts` (client-safe) |
| Schema change | `prisma/schema.prisma` + migrations in both provider folders |
| Feature registry entry | `lib/features/registry.ts` then `npm run features:generate` |
| Env docs | `.env.example` and `lib/env.ts` |
| Test | `__tests__/unit/<module>.test.ts` (or matching components/api/e2e folder) |

## 6. New feature recipe

1. Write the pure domain logic in `lib/engine/` with focused tests.
2. Add the server service in `lib/server/`. Use `withTenantDb` for tenant data.
   Check organization/engagement roles. Use `ApiError(status, code, message)`.
3. Add the route in `app/api/`. Validate input with Zod. Call `requireAuth` or
   the token resolver. Return `ok()` / `toErrorResponse()`.
4. Add capability metadata if the output makes compliance claims. Mark mock or
   simulated results honestly.
5. Add env variables to `lib/env.ts` and `.env.example` with defaults.
6. Add or update the feature entry in `lib/features/registry.ts`, then run
   `npm run features:generate`.
7. Update docs when the flow, env, or limitation changes:
   `docs/architecture/control-flow.md`, `docs/section-9-gaps.md`, or the
   relevant runbook.
8. Run the smallest useful checks:
   - focused `npx jest --runInBand --coverage=false --testPathPatterns='...'`
   - `npm run typecheck`
   - `npm run tenancy:audit` for new server files
   - `npm run features:check` for registry changes
   - `npm run gov:boundaries` for layer import boundaries
     (`scripts/boundary-check.mjs` enforces engine/server/UI rules)
   - `npm run gov:architecture -- --check` for import graph changes

## 7. Structure guardrails

- Every server file that queries Prisma directly is either wrapped in
  `withTenantDb`/`withTenant` or carries the tenancy global-operator marker.
- Env access goes through `serverEnv()`. Do not read `process.env` in feature
  code.
- No new route should be added without a feature prefix mapping; run
  `npm run features:generate` and check for `0 unmapped`.
- Do not add a new top-level implementation folder. Reuse `app/`, `lib/server/`,
  `lib/engine/`, `components/`, `scripts/`, and `__tests__/`.
- Keep one job per file. A route file should not grow domain calculations.

## 8. Related docs

- [Architecture overview (C4)](./overview.md)
- [Control flow](./control-flow.md)
- [Production reference](./production-reference.md)
- [Import graph](./import-graph.md)
- [Architecture index](./README.md)
