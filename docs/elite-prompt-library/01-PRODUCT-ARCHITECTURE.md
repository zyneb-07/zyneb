# Domain 1 — Product Architecture and Positioning

**Scope:** Ledgerly / Aerolexa at `Aero_Tech-main/aerolexa-main` (package name `Ledgerly`, v0.6.1).
**Verified baseline (2026-11-21):** 395 `app/api/**/route.ts` files, 80 `page.tsx` files, 147 Prisma models, 374 test files, 37 SQLite and 37 PostgreSQL migration directories, `npx tsc --noEmit` exit 0, `RLS_QUERY_LAYER_WIRED = true`.
**Documented but not re-verified here:** “234 stub/prototype markers” in `docs/MARKET_EXCELLENCE_BLUEPRINT.md`; page/model counts in older `PRODUCT_OVERVIEW.md`.
**Wedge:** audit-grade GST + DSC compliance for Indian CA firms. Every prompt below must serve that wedge or explicitly justify itself as supporting infrastructure.

Run the shared baseline in `00-MASTER-INDEX.md` §3 before every task. Do not treat a documented capability as implemented.

---

<a id="arch-01"></a>

### ARCH-01 — Build the machine-readable feature registry and implementation-truth audit

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **—** · External **none** · Wave **0**

**B. Context and repository investigation.** There is no `lib/features/` directory today (verified). Inventory every `app/**/page.tsx` (80 verified), every `app/api/**/route.ts` (395 verified), and every `lib/server/*.ts` and `lib/engine/**` module. Cross-check `docs/capability-scorecard.md`, `docs/MARKET_EXCELLENCE_BLUEPRINT.md`, `README.md`, and `SOLUTION_ROADMAP.md` against UI imports, API handlers and tests. Trace at least three claims end-to-end before designing the schema. Reuse `lib/server/modules.ts` for flag state; do not create a second flag system.

**C. Problem definition.** The scorecard, roadmap and marketing docs disagree about what is Live, Partial or Stub. Buyers cannot tell a certified filing from a simulation, and engineers cannot see ownership. Expected final behaviour: one registry that resolves every shipped surface to a status, evidence link and owner, and that CI can enforce.

**D. Implementation instructions.** Create `lib/features/registry.ts` with a typed entry: `id`, `name`, `domain`, `surface` (`page` | `api` | `engine` | `job` | `integration`), `path`, `status` (`live` | `beta` | `simulation` | `internal` | `stub` | `deprecated`), `evidence` (test path, route path, UI path), `owner`, `since`, `lastVerified`, `notes`. Add a Zod schema and a generated `docs/feature-registry.json`. Add `GET /api/features` behind normal auth and an internal read-only page. Do not change runtime behaviour in this prompt. Mark unknown status as `stub`, never as `live`. Add a CI script that fails when a route/page is unmapped or an evidence path does not exist.

**E. Testing strategy.** Unit: schema validation, duplicate IDs, missing evidence, invalid status. Integration: route/page enumeration against the registry; every claimed evidence path exists. API: unauthenticated denial, authenticated shape. Regression: existing route tests unaffected. Negative: a fabricated evidence path must fail.

**F. Acceptance criteria.**
- [ ] Every one of the 80 pages and 395 routes is either mapped or listed in an explicit `excluded` set with a reason.
- [ ] Registry validates against its schema and no entry claims `live` without a test, route and UI path.
- [ ] `docs/feature-registry.json` is generated deterministically and committed.
- [ ] CI fails on a new unmapped route or page.
- [ ] No application behaviour changes; typecheck and existing focused tests stay green.

**G. Evidence and reporting.** Report files inspected, registry coverage counts, excluded surfaces, commands run with exact results, doc claims contradicted by code, and remaining unmapped areas.

---

<a id="arch-02"></a>

### ARCH-02 — Eliminate feature sprawl and freeze non-wedge surface area

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **ARCH-01** · External **none** · Wave **1**

**B. Context and repository investigation.** Use the ARCH-01 registry to list surfaces outside the GST + DSC + audit-evidence wedge: analytics labs, 3D scenes, notebooks, model training, growth funnel, prompt library, marketplace. Inspect `lib/server/modules.ts`, feature flags in `prisma/schema.prisma` (`FeatureFlag`), and navigation in `components/layout/*`. Check which surfaces have no owner, no test, or only a stub. Do not delete code without an explicit product decision.

**C. Problem definition.** 147 models and 395 routes create a support, security and certification burden that dilutes the compliance wedge. Expected behaviour: a documented keep/invest/hide/deprecate decision for every non-wedge surface, enforced by flags and navigation, with no broken links.

**D. Implementation instructions.** Produce `docs/product-surface-decisions.md` with a row per surface and a decision. Hide `stub` and unowned surfaces behind existing module flags defaulting OFF in the `core` profile; return the established `503 MODULE_DISABLED` remedy instead of a broken page. Remove navigation entries and dashboard widgets for hidden surfaces. Do not remove API routes that external customers may call; mark them deprecated with a sunset date. Add a “Freeze net-new modules for 90 days” policy to `docs/ARCHITECTURE.md`.

**E. Testing strategy.** Unit: flag gating helper. API: hidden route returns 503 with remedy; enabled profile still works. Component: navigation omits hidden entries. Regression: wedge routes remain reachable in `core`. Cross-profile matrix test (`core`, `pro`, `all`).

**F. Acceptance criteria.**
- [ ] Every non-wedge surface has a written decision and an owner.
- [ ] No navigation link points to a hidden or missing page in the `core` profile.
- [ ] Hidden APIs return the documented 503 envelope, not a 404 or stack trace.
- [ ] The compliance wedge remains fully reachable in `core`.
- [ ] No files are deleted in this task.

**G. Evidence and reporting.** Report surfaces hidden, flags used, navigation changes, profile matrix results, and surfaces intentionally left untouched.

---

<a id="arch-03"></a>

### ARCH-03 — Make the feature registry a contract: API, schema and CI gate

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **ARCH-01** · External **none** · Wave **1**

**B. Context and repository investigation.** Read the ARCH-01 registry and `lib/server/openapi-spec.ts`. Inspect how `/api/docs` publishes the OpenAPI document and how API keys/scopes are declared. Confirm whether any consumer reads capability metadata today.

**C. Problem definition.** A registry in a TypeScript file can drift. Expected behaviour: capability truth is queryable, versioned, documented in OpenAPI, and enforced on every pull request.

**D. Implementation instructions.** Add a JSON Schema (or Zod-to-JSON-Schema) for registry entries and publish it at `/api/features/schema`. Add `GET /api/features` with filters by domain/status and an ETag. Add a `capabilities` block to the public OpenAPI spec without exposing internal owner emails. Add `scripts/check-feature-registry.mjs` that validates schema, uniqueness, evidence existence, and status/evidence coherence; wire it into `npm run build` or CI. Add a compact Markdown generator for sales/support use. Preserve the current API shape of unrelated endpoints.

**E. Testing strategy.** Unit: schema and generator snapshots. API: filters, ETag, auth, 304 behaviour. Contract: OpenAPI document includes capabilities and validates. CI: deliberate broken entry fails the check. Security: no secrets or personal data in registry output.

**F. Acceptance criteria.**
- [ ] `/api/features` returns only registry-backed data and supports status/domain filters.
- [ ] The OpenAPI document validates and includes the capability contract.
- [ ] The CI gate fails on duplicate IDs, missing evidence, or `live` without tests.
- [ ] Generated Markdown is deterministic and contains no owner PII.
- [ ] No new TypeScript errors; focused API tests pass.

**G. Evidence and reporting.** Report endpoint examples, schema path, CI command output, and any consumer that needed updating.

---

<a id="arch-04"></a>

### ARCH-04 — Label every compliance surface Live, Beta, Simulation or Internal

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **ARCH-01, ARCH-03** · External **none** · Wave **1**

**B. Context and repository investigation.** Inspect GST reconciliation (`lib/server/gst-reconciliation-dashboard.ts`, `app/api/gst/reconciliation/route.ts`, `app/dashboard/gst-reconciliation/page.tsx`), e-invoicing (`lib/server/e-invoicing.ts`, `app/api/e-invoicing/**`), DSC (`lib/server/dsc-status.ts`, `app/api/dsc/**`), filing (`lib/engine/filing/*`, `lib/server/filing-*.ts`), and payroll/Form 16. Note existing honest warnings in `e-invoicing.ts` and `dsc-status.ts`; preserve them.

**C. Problem definition.** Simulated and internal outputs can look identical to certified ones in the UI. Expected behaviour: every compliance result carries a machine-readable status and a visible label explaining what was and was not transmitted.

**D. Implementation instructions.** Add a shared `CapabilityBadge` component and a response envelope field `meta.capability = { status, provider, referenceKind, simulated, reason }`. Apply it to GST filing, e-invoice, DSC sign-off, audit export, Form 16 and payroll results. For simulated results, render a non-dismissible banner with the remedy. Add API middleware/helper so a handler cannot return a compliance payload without `referenceKind`/`simulated`. Do not rename existing fields; add fields compatibly.

**E. Testing strategy.** Unit: envelope helper rejects missing status. Component: badge renders correct text for each status; accessible name. API: each compliance route includes `meta.capability`. Negative: a simulated filing must never render “GSTN-issued”. Snapshot regression for labels.

**F. Acceptance criteria.**
- [ ] No compliance UI path can display a simulated result without a visible label and reason.
- [ ] Every compliance API response includes `meta.capability`.
- [ ] Labels distinguish `internal-sha256-reference` from a GSTN-issued IRN.
- [ ] Existing response fields remain backward compatible.
- [ ] Accessibility: label text meets contrast and is announced to screen readers.

**G. Evidence and reporting.** Report routes/components changed, label matrix, test results, and any place where status could not be determined.

---

<a id="arch-05"></a>

### ARCH-05 — Define bounded contexts and enforce module boundaries

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **ARCH-01** · External **none** · Wave **2**

**B. Context and repository investigation.** Map `lib/server` (170+ files), `lib/engine`, `lib/auth`, `lib/collab`, `lib/scene`, `app/api`, and `components`. Identify cross-imports between accounting, analytics and UI. Inspect `eslint.config`/`.eslintrc.json` and `tsconfig.json` path aliases. Use dependency-cruiser or `eslint-plugin-import` only if already available or justified.

**C. Problem definition.** 570 `lib/` files and 147 models have no declared ownership boundaries; a change in analytics can affect compliance and vice versa. Expected behaviour: a documented context map with enforceable import rules and named owners.

**D. Implementation instructions.** Write `docs/architecture/context-map.md` defining contexts: Identity & Access, Tenancy, Books & Ledger, GST, Filing & IRP, DSC & Evidence, Payroll & TDS, Analytics, Billing, Integrations, Operations. For each: owned models, services, routes, allowed dependencies, owner. Add lint restrictions for forbidden directions (engine must not import server/UI; UI must not import Prisma). Do not attempt a mass file move. Add an ADR recording the decision.

**E. Testing strategy.** Lint: a deliberate forbidden import fails. Unit: context map covers all `lib/server` modules. CI: boundary check runs on changed files. Regression: existing imports either pass or are listed in a time-boxed exception file.

**F. Acceptance criteria.**
- [ ] Every `lib/server` module belongs to exactly one context.
- [ ] Forbidden-direction imports fail lint/CI.
- [ ] Exceptions are enumerated with owner and expiry.
- [ ] No runtime behaviour change.
- [ ] Context map lists the top 20 modules and their owners.

**G. Evidence and reporting.** Report context assignments, exception count, lint/CI output, and modules that could not be classified.

---

<a id="arch-06"></a>

### ARCH-06 — Consolidate duplicate GST reconciliation paths behind one service

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **ARCH-05** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `lib/server/gst-reconciliation-dashboard.ts`, `app/api/gst/reconciliation/route.ts`, `app/dashboard/gst-reconciliation/page.tsx`, `app/(app)/gst-recon`, `app/coa/reconciliation-dashboard`, `lib/engine/ca-gst-reconciliation.ts`, `lib/engine/gstr-2b-itc.ts`, `lib/engine/reconciliation-engine.ts`, and `__tests__/unit/gst-reconciliation-dashboard.test.ts` / `ca-gst-reconciliation.test.ts`. Determine whether the paths compute different semantics or duplicate the same matching logic.

**C. Problem definition.** Multiple reconciliation implementations produce different match counts and confidence scores for the same period, which destroys audit trust. Expected behaviour: one canonical reconciliation result type and one service, with thin adapters for each UI/API consumer.

**D. Implementation instructions.** Define a canonical `GstReconciliationResult` (period, books total, 2A/2B total, matched/unmatched, ITC eligible/ineligible, confidence, evidence rows). Implement a single service that composes existing engines; keep existing routes as adapters returning a compatible shape plus the canonical block. Add a parity test that runs both old and new paths on the same fixture and compares totals to the paisa. Add deprecation notes to duplicate entry points. Do not delete the old engine until parity is proven.

**E. Testing strategy.** Unit: matching rules, tolerance, rounding, missing GSTIN, credit notes. Integration: old vs new parity on 3 fixtures. API: both endpoints return canonical totals. Authorization: book/tenant access. Negative: malformed 2B row, duplicate invoice, period mismatch. Regression: existing dashboard tests.

**F. Acceptance criteria.**
- [ ] One service owns match computation; UI/API contain no duplicate matching logic.
- [ ] Old and new paths agree exactly on all fixtures.
- [ ] Canonical result includes evidence rows for every match.
- [ ] Cross-tenant and cross-book access is denied.
- [ ] Existing endpoints remain backward compatible for one release.

**G. Evidence and reporting.** Report duplicate paths found, parity results, deprecations, and any semantic difference that required a product decision.

---

<a id="arch-07"></a>

### ARCH-07 — Clean API and service boundaries; version the public contract

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **ARCH-05** · External **none** · Wave **2**

**B. Context and repository investigation.** Sample 20 routes across auth, books, GST, filing, billing, connectors and audit. Check whether routes contain business logic, Prisma calls, authorization and response shaping. Inspect `lib/auth/guard.ts`, `lib/server/api.ts`, `lib/server/openapi-spec.ts`, `/api/public/*`, and `app/api/docs`.

**C. Problem definition.** Route handlers that mix transport, authorization and accounting logic are hard to test and easy to bypass. Expected behaviour: thin routes, service-layer authorization, consistent error envelopes, and versioned public APIs.

**D. Implementation instructions.** Define the route contract: parse/validate with Zod, call one service, map `ApiError` to the standard envelope, never access Prisma directly from a route (except a documented bootstrap allowlist). Extract business logic from the 10 highest-risk routes first. Add `/api/public/v1/*` aliases for public endpoints while preserving existing paths. Document pagination, idempotency and error codes. Do not change response fields in place; add versioned fields.

**E. Testing strategy.** Unit: service functions. API: auth, validation, error envelope, pagination. Contract: OpenAPI response validation. Authorization: each route rejects wrong role/tenant. Regression: existing clients using current paths still pass. Negative: unknown fields, oversized payloads, malformed IDs.

**F. Acceptance criteria.**
- [ ] The 10 migrated routes contain no accounting logic and no direct Prisma calls.
- [ ] All errors use the shared envelope with stable codes.
- [ ] Public v1 aliases work and existing paths remain functional.
- [ ] Route-level authorization tests pass for every migrated route.
- [ ] No new TypeScript errors.

**G. Evidence and reporting.** Report routes migrated, logic moved, contract changes, and routes deferred with reasons.

---

<a id="arch-08"></a>

### ARCH-08 — Establish feature lifecycle, deprecation and flag-expiry framework

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **ARCH-01, ARCH-03** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `prisma/schema.prisma` `FeatureFlag`, `lib/server/modules.ts`, environment flags in `.env.example` and `lib/env.ts`, and any `deprecated` comments. Count flags and identify those with no owner or expiry. Check whether `Sunset`/`Deprecation` headers are used anywhere.

**C. Problem definition.** Flags accumulate without expiry, deprecated routes linger, and customers get no migration notice. Expected behaviour: every flag and deprecated surface has an owner, expiry, replacement and observable usage.

**D. Implementation instructions.** Add flag metadata (`owner`, `createdAt`, `expiresAt`, `replacement`, `description`) and a CI check for expired flags. Add `Deprecation` and `Sunset` headers to deprecated API responses. Publish a deprecation policy and migration guide template. Add usage telemetry for deprecated routes (count only, no PII). Do not remove flags in this task.

**E. Testing strategy.** Unit: expiry calculation and header formatting. API: deprecated route includes headers. CI: an expired flag fails the check. Regression: active flags behave unchanged. Negative: unknown flag name is rejected at boot.

**F. Acceptance criteria.**
- [ ] Every flag has an owner and expiry date.
- [ ] Expired flags fail CI.
- [ ] Deprecated APIs emit `Deprecation`/`Sunset` headers and are documented.
- [ ] Usage counts are visible without collecting personal data.
- [ ] No flag is removed without a migration note.

**G. Evidence and reporting.** Report flag inventory, expired/ownerless count, headers added, and policy location.

---

<a id="arch-09"></a>

### ARCH-09 — Adopt a compliance-first evidence envelope across GST, IRP, DSC and filing

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **ARCH-04** · External **none** · Wave **2**

**B. Context and repository investigation.** Trace a GST filing from UI to gateway (`lib/engine/filing/gateway.ts`, `irp.ts`, `simulator.ts`, `proof.ts`), an e-invoice from `lib/server/e-invoicing.ts`, and a sign-off from `lib/server/signoff-workflow.ts` / `audit-chain.ts`. Inspect persisted models for `proofDigest`, `referenceKind`, `ackNumber`, `signatureHash`, `fingerprint`. Identify every compliance result that lacks actor, timestamp, provider, environment or evidence hash.

**C. Problem definition.** Evidence is scattered across `note` JSON, ad-hoc fields and logs. An auditor cannot answer “who produced this, with which provider, in which environment, and can I verify it later?” Expected behaviour: one evidence envelope persisted for every regulated action.

**D. Implementation instructions.** Define `ComplianceEvidence` with `action`, `provider`, `environment` (`reference|simulation|sandbox|production`), `referenceKind`, `actorId`, `orgId`, `bookId`, `occurredAt`, `payloadHash`, `responseHash`, `previousHash`, `artifacts[]`, `verification`. Persist as structured columns or a child table with a migration for both SQLite and PostgreSQL. Add a service that writes the envelope inside the same transaction as the regulated action. Update audit export to read it. Never write new evidence into free-text `note`.

**E. Testing strategy.** Unit: envelope construction and hash chain. Integration: transaction rollback leaves no orphan evidence. API: audit export includes structured evidence. Authorization: cross-tenant evidence is inaccessible. Negative: simulated action cannot claim `production`. Migration: parity between SQLite and PostgreSQL.

**F. Acceptance criteria.**
- [ ] GST filing, e-invoice, DSC sign-off and audit export all write the envelope.
- [ ] Each envelope includes actor, org, provider, environment, hashes and timestamp.
- [ ] Audit export reads structured evidence, not parsed `note` JSON.
- [ ] Cross-tenant access is denied.
- [ ] Both migration sets apply cleanly and tests pass.

**G. Evidence and reporting.** Report schema changes, backfill approach, actions covered, routes updated, migration commands and results, and evidence gaps that remain.

---

<a id="arch-10"></a>

### ARCH-10 — Institute architecture governance: ADRs, ownership and fitness functions

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **ARCH-05, ARCH-09** · External **none** · Wave **3**

**B. Context and repository investigation.** Review existing docs (`docs/ARCHITECTURE.md`, `docs/hex-gap-analysis.md`, `docs/audit/roadmap.md`) and CI workflows. Identify decisions that exist only in chat or commit history. Check whether any architecture tests exist beyond lint.

**C. Problem definition.** With 147 models and one human contributor, decisions are undocumented and key-person risk is high. Expected behaviour: decisions, owners and invariants are recorded and automatically checked.

**D. Implementation instructions.** Create `docs/adr/` with a template and backfill ADRs for tenancy, RLS, filing modes, evidence, money representation and migrations. Publish an ownership map for the top 20 modules. Add fitness-function tests: no money in floats, no route-level Prisma in migrated routes, no engine→server imports, no unlabelled simulation. Add a quarterly review checklist. Do not restructure code.

**E. Testing strategy.** Unit: fitness functions fail on a seeded violation. CI: governance checks run. Documentation: links resolve. Regression: no runtime change.

**F. Acceptance criteria.**
- [ ] At least six ADRs exist with status and date.
- [ ] Top 20 modules have a named owner.
- [ ] At least four fitness functions run in CI.
- [ ] A seeded violation is caught.
- [ ] No production code behaviour changes.

**G. Evidence and reporting.** Report ADRs added, owners assigned, fitness functions and their failure demonstrations, and decisions still unresolved.
