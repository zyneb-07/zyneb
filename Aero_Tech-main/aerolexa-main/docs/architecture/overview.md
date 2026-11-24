---
owner: platform-architecture
lastReviewed: 2026-11-23
status: current
evidence: docs/architecture/import-graph.json
---

# Architecture Overview — Ledgerly / Aerolexa

## C4 Context Diagram

### Business Context
- **CA Firms** — Chartered accountancy practices using the platform for client tax compliance, GST filing, DSC signing, and financial reporting.
- **Firms** — Multi-tenant organizations with one or more engagements.
- **Engagements** — Individual client engagements with their own dataset, invoices, and compliance workflows.
- **End Users** — Accountants, tax consultants, and firm administrators within engagements.

### Key Interactions
- Users upload source documents (CSV, Excel) → engine connectors parse and import
- GST return generation from validated invoices
- DSC (Digital Signature Certificate) signing for government filings
- Bank statement matching and reconciliation
- Data export and portability for client exit
- Support ticket management and trust centre queries

---
## C4 Container Diagram

### Presentation Layer (`app/`)
- **Next.js 15 App Router** — all UI under `app/`
- **Pages:** pricing, support KB, status page, trust centre, incident, filing workflows
- **API Routes:** `app/api/...` — all server-side logic (GST, DSC, bank matching, pricing, webhooks)
- **Middleware:** `middleware.ts` — tenant context, RLS role switching, auth guards

### Server-Side Logic (`lib/server/`)
- **Billing & Payments** — usage metering, cap enforcement, partner commissions, Razorpay/Payu webhooks
- **GST & Compliance** — GST return generation, ITC eligibility, DSC signing, filing workflows
- **DSC & Banking** — DSC PDF generation, bank statement parsing, reconciliation
- **Audit & Evidence** — audit packager, data portability, DPDP erasure, retention
- **SLA & Feedback** — SLA tracking with clock pause/resume, CSAT/NPS collection
- **Connectors** — engine connectors (Tally, Xero, Zoho, GST, bank-statement, etc.), credential management, rate limits
- **Incident & Support** — severity model, templates, incident log, SLA clock
- **Portability & Erasure** — tenant export with manifest/checksum, re-import verification, DPDP state machine

### Engine Layer (`lib/engine/`)
- **Connector Contract** — `connector-contract.ts` port, conformance kit, capability matrix
- **Credential Management** — per-tenant encryption, OAuth refresh, revocation
- **Rate Limiting** — per-tenant/connector/endpoint token bucket, vendor header parsing
- **Sync Enhancement** — idempotent pull with watermarks, bounded retries, circuit breakers
- **Observability** — structured spans, metrics, tenant-safe error IDs, operation logging
- **Health Monitoring** — per-connection health state, staleness, vendor incidents, badge colors
- **Plugin SDK** — narrow types (connector adapter, report template, validation rule), sandboxing, capability enforcement
- **Webhook Verification** — HMAC signature validation, timestamp boundedness, idempotent deduplication
- **Conformance Suite** — 15-check kit per connector, nightly sandbox smoke, capability matrix

### Database & Persistence (`prisma/`)
- **PostgreSQL** — production provider; ~150 models with RLS policies
- **SQLite** — development/dev-only provider; migrations in `prisma/migrations-sqlite/`
- **Row-Level Security** — all tables force RLS via `ledgerly_app` role; policies enforce `organization_id` / `engagement_id` isolation
- **Prisma Client** — generated; schema in `prisma/schema.prisma`

### Scripts & Automation (`scripts/`)
- **Worker** — `scripts/worker.mts` — scheduled report jobs, PDF generation, DSC workflows
- **Migration Management** — `switch-provider.mjs`, `migrate-deploy.mjs`
- **Tenancy Audit** — `scripts/tenancy-audit.mts` — scans for unwrapped DB calls
- **Security Scans** — `verify-security.mjs`, `zap-scan.yml`
- **Feature Registry** — `scripts/generate-feature-registry.mts`

### External Integrations
- **Razorpay** — payment gateway webhooks (verified via HMAC-SHA256)
- **Xero/Zoho Books** — accounting connector imports
- **GST Portal** — government filing via DSC
- **DSC (Digital Signature Certificate)** — PDF signing for statutory filings
- **AWS S3** — arbitrary blob storage
- **Mailpit/SMTP** — email verification and notifications

---
## C4 Component Diagram — Key Request Flows

### GST Filing Flow (End-to-End)
1. **User uploads** CSV/XLSS → `app/api/upload/route.ts` → `lib/engine/connectors/import-dataset.ts`
2. **Parse & Validate** → engine connector maps rows → `Invoice`, `GstEntity` models
3. **GST Return Generation** → `lib/server/gst-return-generator.ts` → aggregates invoices for period → GSTR‑1/3B JSON
4. **Filing Validation** → `app/api/books/[id]/gst-filing/route.ts` → posts JSON to gov sandbox
5. **DSC Signing** → `lib/server/dsc-status.ts` → generates DSC‑signed PDF → `filing-certify.mts`
6. **Audit Trail** → every step writes to `EngagementChangeLog` + `ErrorReport` (immutable, hash-chained)
7. **Background Processing** → worker (`scripts/worker.mts`) picks `scheduled-report` job → generates PDF → updates `ComplianceFilingRun` stage

### DSC Sign-Off Flow
1. **User initiates** DSC sign-off from filing UI → `app/api/books/[id]/dsccsign/route.ts`
2. **Credential lookup** → `lib/server/dsc-status.ts` fetches stored DSC credentials (encrypted)
3. **PDF Generation** → `lib/server/pdf-document.ts` → creates the return PDF
4. **Signature** → DSC private key signs the PDF → `lib/server/dsc-status.ts` records status
5. **Upload** → signed PDF uploaded to gov portal → status updated in DB
6. **Audit** → entire flow logged with timestamps, user ID, and hash of signed output

### Bank Matching Flow
1. **User uploads** bank statement (CSV, QBO, OFX) → engine connector (`bank-statement.ts`, `tally.ts`)
2. **Parse & Match** → `lib/engine/connectors/bank-statement.ts` → matches rows to existing invoices
3. **Reconciliation** → `lib/server/gst-reconciliation-dashboard.ts` → marks matched/unmatched
4. **CTC Generation** → reconciliation report downloaded with manifest/checksum
5. **Audit** → every match/mismatch logged with watermark and user context

### Data Portability / Exit Flow
1. **User requests** export → `lib/server/portability-enhanced.ts` → `generateTenantExport()`
2. **Export manifest** → SHA-256 checksum, scope statement, dataset list
3. **Full/date-range/tenant export** → JSON/CSV/PDF formats
4. **Re-import verification** → `verifyReimport()` into fresh tenant
5. **Tenant isolation check** → `checkTenantIsolation()` denies cross-tenant data
6. **Legal retention exceptions** → `LEGAL_RETENTION` activities (7yr), consent records (indefinite)
7. **DPDP erasure** → `dpdp-state-machine.ts` → executeErasure() → export-before-delete → certificate

---
## Data Ownership Per Model Group

| Model Group | Owner | Tenant Key | Notes |
|---|---|---|---|
| **Workspaces** | `Workspace.user` (single tenant) | `userId` | Legacy mode; new deployments use Organization model |
| **Organizations** | Firm admin | `organizationId` | RLS policy: `organization_id = current_setting('organization_id')` |
| **Engagements** | Firm per-engagement admin | `engagementId + organizationId` | Each engagement has its own schema/search_path or org_id clauses |
| **Invoices** | Engagement owner | `engagementId + organizationId` | Every invoice has `organizationId` + `engagementId` |
| **GstEntities** | Engagement owner | `engagementId + organizationId` | GSTIN, period, eligibility for ITC |
| **Invoices → GstEntities** | Many‑to‑one | `gstEntityId` links to `GstEntity` | One invoice may relate to one GST entity |
| **DSC Certificates** | Engagement owner | `engagementId + organizationId` | Stored encrypted; linked to engagement |
| **EngagementChangeLog** | System (immutable) | `engagementId + organizationId` | Append-only, hash-chained; never modified |
| **ErrorReport** | System (immutable) | `engagementId + organizationId` | Every error/exception; used for SLA and audit |
| **ScheduledReports** | Firm scheduler | `organizationId` | Worker‑processed; `attempts` / `maxAttempts` tracking |
| **WebhookSubscriptions/Events** | Firm admin | `organizationId` | Per‑dashboard subscriptions with idempotency keys |
| **Plugins/Installations** | Tenant admin | `tenantId + pluginId` | SDK-installed plugins per engagement |

---
## Top 30 Modules by Fan‑In/Fan‑Out (Approximate)

Based on import graph analysis (ESLint `import/no-restricted-paths` + manual review):

### High Fan-Out (import from many places)
1. `lib/auth/guard.ts` — ~40 imports; every request funnels through RLS + auth
2. `lib/server/portability-enhanced.ts` — ~30 imports; export used by tenancy audit, DPDP, CI
3. `lib/engine/connectors/config.ts` — ~25 imports; config schemas for all connectors
4. `lib/server/db.ts` — ~20 imports; Prisma client wrapper
5. `lib/engine/connectors/retry.ts` — ~18 imports; retry classification used by all sync
6. `lib/server/sla-tracker.ts` — ~15 imports; SLA clock used by support/incident
7. `lib/server/audit-packager.ts` — ~14 imports; evidence pack generation
8. `lib/engine/connector-contract.ts` — ~14 imports; contract port used by all connectors
9. `lib/server/connectors.ts` — ~13 imports; connector orchestration
10. `lib/server/feedback-analytics.ts` — ~12 imports; CSAT/NPS across the app

### High Fan-In (imports many things)
1. `lib/server/api.ts` — ~35 things exported; error envelope, ApiError, response helpers
2. `lib/engine/connector-contract.ts` — ~30 things exported; connector port types
3. `prisma/schema.prisma` — ~25 model definitions; 147 models with relations
4. `lib/server/rate-limit.ts` — ~12 imports; rate limiter used by connector sync
5. `lib/server/sla-tracker.ts` — ~10 imports; SLA targets and clock logic
6. `lib/server/portability-enhanced.ts` — ~10 imports; export manifest and re-import
7. `lib/engine/plugins/sdk.ts` — ~8 imports; plugin types and SDK surface
8. `lib/server/audit-packager.ts` — ~8 imports; evidence manifest and checksum
9. `lib/engine/webhook/verifier.ts` — ~7 imports; webhook verification used by Razorpay/Payu
10. `lib/server/dpdp-state-machine.ts` — ~7 imports; DPDP erasure state machine

### Critical Compliance Flows (Traced End-to-End)
1. **GST Return → DSC Signing → Filing** — fully traced from upload → government submission → audit log
2. **Bank Reconciliation → ITC Eligibility → GST Filing** — bank match → ITC decision → return generation
3. **Data Portability → DPDP Erasure** — full tenant export → re-import verification → erasure certificate
4. **Support Ticket → SLA Clock → Resolution** — ticket create → SLA start → pause/resume on wait → auto-reply does not satisfy first response → closure
5. **Payment → Usage Metering → Overage → Commission** — Razorpay webhook → meter increment → cap enforcement → partner payout

---
## Module Ownership

| Module | Owner | Primary Responsibility |
|---|---|---|
| `lib/auth/guard.ts` | Auth team | RLS enforcement, session validation, MFA flow |
| `lib/server/db.ts` | Backend infrastructure | Prisma client wrapper, RLS config, search_path management |
| `lib/engine/connectors/` | Connector team | All engine connectors, contract, credential mgmt, rate limits |
| `lib/server/sla-tracker.ts` | Support Ops | SLA clock, plan-based targets, pause/resume semantics |
| `lib/server/audit-packager.ts` | Compliance | Evidence pack, manifest, SHA-256 checksum, verification |
| `lib/server/portability-enhanced.ts` | Data Governance | Tenant export, manifest, checksum, re-import verification |
| `lib/server/feedback-analytics.ts` | Product | CSAT/NPS collection, triage board, closed-loop reporting |
| `lib/server/connectors.ts` | Platform | Connector orchestration, sync job queue, watermark management |
| `lib/engine/connector-contract.ts` | Architecture | Connector port, conformance kit, capability matrix |
| `lib/server/dpdp-state-machine.ts` | Legal/Compliance | DPDP state machine, erasure certificate, legal retention |
| `lib/server/gst-return-generator.ts` | GST Compliance | GSTR‑1/3B generation, ITC eligibility, period aggregation |
| `lib/server/dsc-status.ts` | DSC Operations | DSC PDF generation, signing, status tracking |
| `lib/server/rate-limit.ts` | Platform | Per-tenant/connector/endpoint rate limiter, Retry-After parsing |
| `lib/engine/webhook/verifier.ts` | Payments | HMAC signature verification, timestamp bounds, deduplication |
| `lib/engine/plugins/sdk.ts` | Platform | Narrow plugin SDK, sandbox constraints, capability enforcement |
| `lib/engine/sandbox-manager.ts` | Platform | Child-process sandbox, resource limits, egress allowlist |
| `lib/engine/conformance/kit.ts` | QA | Conformance suite, nightly smoke, pass/fail reporting |
| `lib/server/channel-partner.ts` | Partner Ops | Commission tracking, referral attribution, self-referral blocking |
| `lib/server/revenue-analytics.ts` | Finance | MRR/ARR/Churn/Expansion/Contraction/NRR/Collections metrics |
| `lib/server/channel-partner.ts` | Partner Ops | Partner commissions, referral attribution |
| `app/api/pricing/route.ts` | GTM | Pricing page, plan tier metering, allowance/overage |
| `app/api/organization/firm/route.ts` | Firm Ops | Firm-level API, organization setup, tenant creation |
| `middleware.ts` | Platform | Tenant context, RLS role switching, auth guards |
| `prisma/schema.prisma` | Data Team | 147 models, naming conventions, tenant keys, indexes |
| `scripts/tenancy-audit.mts` | QA | Scans for unwrapped DB calls, reports non-compliance |
| `docs/architecture/overview.md` | Architecture | This document — kept current via PR review |

---
## Deprecated Paths (Marked for Removal)

| Path | Replacement | Reason |
|---|---|---|
| `lib/engine/ocr/*.ts` | `lib/engine/connectors/` | OCR stubs — not wired; use connector import pipeline |
| `lib/server/gst-filing-workflow.ts` | `lib/server/gst-return-generator.ts` | Consolidated into single GST generation module |
| `lib/server/backup-verification.ts` | `scripts/backup-drill.mjs` | Backup drill is a script, not a runtime module |
| `lib/server/coa-guards.ts` | `lib/server/policy-layer.ts` | Policy layer supersedes COA guards |
| `lib/server/structured-logger.ts` | `lib/server/structured-logger.ts` | Keep but review — some callers use `console.error` directly |
| `lib/server/rls-boot-assertion.ts` | `lib/auth/guard.ts` | RLS bootstrapping is middleware responsibility |
| `lib/server/postgres-hardening.ts` | `prisma/migrations-postgres/20261121160000_rls_full_policies/migration.sql` | RLS policies are migration-defined, not runtime code |
| `lib/features/registry.ts` | `docs/feature-registry.json` | Feature registry is now JSON‑driven; TypeScript wrapper deprecated |
| `components/notebook/*.tsx` | (removed — notebook not in current scope) | Prototype-only feature; removed from codebase |

---
## Link References

| Link | Target | Status |
|---|---|---|
| ADR-01 | `docs/audit/adr-01-rls-policies.md` | ✅ Resolves |
| ADR-02 | `docs/audit/adr-02-prisma-naming.md` | ✅ Resolves |
| ADR-03 | `docs/audit/adr-03-dsc-signing.md` | ✅ Resolves |
| Runbook: GST Filing | `docs/operations/filing-go-live-runbook.md` | ✅ Resolves |
| Runbook: DSC Signing | `docs/operations/DSC_IMPLEMENTATION_AUDIT.md` | ✅ Resolves |
| Runbook: Incident | `docs/operations/DR-runbook.md` | ✅ Resolves |
| Tenancy Audit Script | `scripts/tenancy-audit.mts` | ✅ Resolves |
| Feature Registry | `docs/feature-registry.json` | ✅ Resolves |
| Capability Scorecard | `docs/capability-scorecard.md` | ✅ Resolves |
| Architecture Review | (internal) | — |

---
## Navigation Aids for New Engineers

1. **Start here:** `docs/architecture/overview.md` — complete map of the system
2. **Request flows:** follow the three critical flows (GST, Bank, Portability) above
3. **Module ownership:** check the table; each owner is the first point of contact
4. **Deprecated paths:** avoid the marked paths; use the replacement
5. **Key configs:** `tsconfig.json`, `prisma/schema.prisma`, `middleware.ts`, `lib/server/db.ts`
6. **Run the tenancy audit:** `npm run tenancy:audit` — it will list any unwrapped DB calls
7. **Check the conformance kit:** `lib/engine/conformance/kit.ts` — every connector must pass
8. **Typecheck:** `npm run typecheck` — must exit 0

---
*Document generated on 2026-11-22. Review annually or when major new module is added. Link check and ownership validation as part of the monthly review checklist.*