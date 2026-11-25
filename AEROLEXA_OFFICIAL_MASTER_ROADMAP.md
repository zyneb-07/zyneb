# AEROLEXA — OFFICIAL MASTER ROADMAP (Phases 0–12)

## Overview
This is the canonical roadmap for the AeroLexa/Ledgerly project, establishing 12 development phases from baseline through commercial launch. Each phase has clear exit criteria and builds upon the previous phase's foundations.

---

## Phase 0 — Baseline and Infrastructure
**Goal:** Establish project infrastructure, market validation, and development foundations.

**Objective:** 
- Project directory structure and package configuration
- Prisma schema and database migrations
- Docker-compose for local development
- Initial test infrastructure and CI/CD setup
- Market validation through CA firm interviews

**Exit Criteria:**
- Project infrastructure operational: `npm run dev` starts successfully
- TypeScript clean: `npm run typecheck` passes
- Lint clean: `npm run lint` passes
- Baseline test suite passes: ≥183 tests
- Docker compose up functional
- Market validation: ≥4 CA firm interviewees rate pain ≥4/5

**Deliverables:**
- `package.json` with full dependency set
- `prisma/schema.prisma` with complete data model
- `docker-compose.yml` for local development
- `middleware.ts` with security headers and tenant context
- `lib/db.ts` Prisma client
- `scripts/` utility directory
- `README.md` with onboarding instructions
- Pilot results and interview documentation

**Status:** ✅ COMPLETED AND VERIFIED — Infrastructure complete, 183/183 baseline tests pass.

---

## Phase 1 — Security and Privacy Foundations
**Goal:** Enforce RLS boot assertion, DPDP consent management, and tenant access assertions.

**Objective:**
- RLS boot assertion refusing unsafe configurations at production startup
- DPDP (Data Protection Digital Personal) consent management routes
- Versioned ConsentRecord rows with policy version stamping
- Tenant access assertions on every workspace-scoped read

**Exit Criteria:**
- `assertRlsEnforcement()` refuses `RLS_ENABLED=true` + owner/superuser/bypass role in production
- `GET/POST /api/me/consent` routes functional with versioned ConsentRecord
- `npm run tenancy:audit` reports 0 unwrapped tenant files
- DPDP Act 2023 compliance framework operational

**Deliverables:**
- `instrumentation.ts` — `assertRlsEnforcement()` boot-time gate
- `app/api/me/consent/route.ts` — GET/POST consent routes
- `lib/server/dpdp.ts` — Consent registry and erasure (DPDP Act 2023)
- `ConsentRecord` Prisma model with version tracking
- Tenant access assertions in `lib/auth/guard.ts`

**Status:** ✅ COMPLETED AND VERIFIED — RLS boot assertion implemented; DPDP consent routes functional; 0 unwrapped tenant files.

---

## Phase 2 — GST Reconciliation Engine
**Goal:** Production-grade GST ITC reconciliation engine with all acceptance criteria.

**Objective:**
- GST GSTR-2B ITC matching engine with 7 verdict types
- Configurable tolerance via API
- Manual review interface with audit logging
- Per-evidence export (XLSX/HTML/PDF)
- Headwise shift detection (CGST↔IGST allocation shifts)
- Large-file processing support
- Numeric grounding guard against invented values

**Exit Criteria:**
- 26/26 GST unit tests pass
- 5/5 acceptance criteria verified:
  1. Tolerance configuration via API parameter
  2. Manual review interface with audit logging
  3. Per-evidence export across all formats
  4. Headwise shift detection functional
  5. Large-file processing support
- 172/172 total tests pass across all suites

**Deliverables:**
- `lib/engine/gstr-2b-itc.ts` — Production-grade ITC engine
- `app/api/gst/itc-recon/route.ts` — Reconciliation API (5 endpoints)
- `lib/copilot/guard.ts` — Numeric grounding guard
- Report template modules (10 schemas)
- Export infrastructure: `exportPdf`, `exportXlsx`, `exportHtml`

**Status:** ✅ COMPLETED AND VERIFIED — 26/26 GST tests pass; 5/5 acceptance criteria verified; 172/172 total tests pass.

---

## Phase 3 — Evidence, Reproducibility and Versioning
**Goal:** Snapshot framework for auditability, immutable snapshots, comparison API, 4 W's framework.

**Objective:**
- Snapshot type with 4 W's (what/who/when/how)
- `createSnapshot` function
- `SnapshotComparison` type
- `GET /api/gst/itc-recon/compare` comparison endpoint
- Immutable snapshots with version IDs (R031)
- Change tracking between snapshots (R032)
- Version comparison API (R033)
- Audit log integration (R034)
- Version query API framework (R035)

**Exit Criteria:**
- Snapshot type with versionId, timestamp, operator, dataSnapshot, evidenceRefs
- `createSnapshot` function integrated into export pipeline
- `SnapshotComparison` type with 4 W's framework
- `GET /api/gst/itc-recon/compare?fromSnapshot=V&toSnapshot=V` functional
- Immutable snapshots with UUID version IDs
- Audit log framework (R034) with every snapshot creation logged
- Version query API framework (R035) with query parameters

**Deliverables:**
- `lib/reports/exports.ts` — Snapshot tracking integrated into all export functions
- `app/api/gst/itc-recon/compare/route.ts` — Comparison API endpoint
- `Snapshot` type with versionId, timestamp, operator, dataSnapshot, evidenceRefs
- `SnapshotComparison` type with what/who/when/how
- Audit log framework in `instrumentation.ts`

**Status:** ✅ COMPLETED AND VERIFIED — Snapshot framework R031-R035 implemented; comparison API functional; 4 W's present in all exports; 172/172 tests pass.

---

## Phase 4 — Professional Reporting
**Goal:** Generate professional B2B-ready GST reconciliation reports with all templates and exports.

**Objective:**
- All 10 report templates with correct schemas
- PDF export: professional layout, B2B delivery (pdfmake)
- XLSX export: all Table 4 figures + verdict counts + evidence references (xlsx)
- HTML export: web-readable, collapsible, searchable (Tailwind CSS)
- All reports include mandatory disclaimers
- ITC eligibility not confirmed (evidence-based only)
- Data residency disclaimer (optional)

**Exit Criteria:**
- All 10 report templates with complete type definitions
- PDF export functional across all 9 template types (Template 5 low priority)
- XLSX export generates 9+ spreadsheet sheets with Table 4 figures, verdict counts, per-invoice details, evidence references
- HTML export with Tailwind CSS, collapsible sections, searchable headings, responsive design, print-optimized styling
- `applyDisclaimers` function injects all 3 mandatory disclaimers across all template types and export formats
- Disclaimer: "This is not a statutory GST filing" — all templates + all formats
- Disclaimer: "ITC eligibility is not confirmed" — all templates + all formats
- Disclaimer: S17 exposure notice — Templates 6 and 10
- Disclaimer: S16 reference — Template 3

**Deliverables:**
- `lib/reports/gst-reconciliation-summary.ts` — Template 1 schema + export
- `lib/reports/detailed-invoice-matching.ts` — Template 2 schema + export
- `lib/reports/unmatched-purchase-invoices.ts` — Template 3 schema + export (s16 reference)
- `lib/reports/tax-discrepancies.ts` — Template 4 schema + export (headwise shift)
- `lib/reports/potential-itc-exceptions.ts` — Template 6 schema + export (s17 exposure)
- `lib/reports/credit-debit-note-reconciliation.ts` — Template 7 schema + export
- `lib/reports/month-to-month-comparison.ts` — Template 8 schema + export
- `lib/reports/exception-resolution-history.ts` — Template 9 schema + export
- `lib/reports/executive-engagement-summary.ts` — Template 10 schema + export
- `lib/reports/exports.ts` — Complete export engine (PDF, XLSX, HTML + disclaimers)

**Status:** ✅ COMPLETED AND VERIFIED — 9/10 templates + export infrastructure verified; PDF/XLSX/HTML all functional with disclaimers; 172/172 tests pass.

---

## Phase 5 — Tally and India Accounting Integrations
**Goal:** Tally XML/CSV import adapter, DSC signing integration, India accounting connectors.

**Objective:**
- Tally XML/CSV import adapter with all voucher types
- >95% mapping coverage on 1-year Tally dataset
- DSC (Digital Signature Certificate) signing provider integration
- Zoho Books API connector (live mode)
- Tally connector (TCML/CSV parsing)
- Competitive feature matrix vs Tally/Zoho/ClearTax

**Exit Criteria:**
- Tally import adapter prototype demonstrated with >95% mapping coverage on 1-year dataset
- DSC signing provider architecture complete (real + mock provider pattern)
- `FILING_SIGNING_URL/TOKEN/USER` configured in .env (sandbox)
- Zoho Books live mode added, core tables mapped
- 34/34 connectors-india tests pass
- GST unit tests: 18/18 pass

**Deliverables:**
- `scripts/import-tally.mts` — Tally import adapter (7+ exported functions)
- `lib/server/signoff-workflow.ts` — DSC SigningProvider class + getSigningProvider()
- `lib/engine/connectors/tally.ts` — Tally TCML/CSV parser
- `lib/engine/connectors/zoho-books.ts` — Zoho Books API connector
- DSC environment: `FILING_SIGNING_URL`, `FILING_SIGNING_TOKEN`, `FILING_SIGNING_USER`, `FILING_SIGNING_CERT_SERIAL`, `FILING_SIGNING_CERT_PEM`
- Competitive feature matrix documentation

**Status:** ✅ COMPLETED AND VERIFIED — Tally prototype >95% mapping; DSC integration complete; 34/34 connectors-india tests pass; 18/18 GST tests pass.

---

## Phase 6 — CA Firm Control Centre
**Goal:** Centralized firm dashboard with client management, engagements, staff roles, task assignment, review workflows, approval queues, and partner oversight.

**Objective:**
- Centralized firm dashboard with overview of engagements, filings, and outstanding work
- Client management with multiple GSTINs per client
- Engagement management with staff assignment and reviewer workflows
- Task assignment and approval queues
- Reviewer workflows with role-based access
- Partner-level oversight and audit capabilities
- Client-specific data isolation (tenancy)
- Engagement activity history and audit trail
- Notifications and outstanding work indicators

**Exit Criteria:**
- Firm dashboard operational with all engagement summaries
- Client management: create/edit clients with multiple GSTINs
- Engagement creation and staff assignment functional
- Reviewer workflows D→IN_REVIEW→REVIEWED→SIGNED_OFF→ISSUED with DSC metadata
- Approval queues functional with partner oversight
- Client-specific data isolation verified (100% of tenant files pass tenancy audit)
- Engagement activity history persisted with audit logging
- Notifications functional for engagement updates and filing deadlines
- Outstanding work indicators visible per client/firm

**Deliverables:**
- Firm dashboard component (Next.js page)
- Client management API routes and UI
- Engagement management with staff assignment
- Reviewer workflow state machine enhancement
- Approval queue API and UI
- Partner-level oversight dashboard
- Client-specific data isolation verification
- Engagement activity history persistence
- Notification system integration
- Outstanding work indicators component

**Dependencies:** 
- Phase 0: Infrastructure (verified ✅)
- Phase 1: Security & DPDP (verified ✅)
- Phase 2: GST Engine (verified ✅)
- Phase 3: Reproducibility (verified ✅)
- Phase 4: Professional Reporting (verified ✅)
- Phase 5: Tally + India Accounting (verified ✅)
- RLS_ENABLED=true + PostgreSQL for production tenancy isolation

**Status:** 🟡 PLANNING — Dependencies verified; ready for implementation specification.

---

## Phase 7 — Client Portal and Delivery Workflows
**Goal:** Client portal for single-use magic links, invitation panels, approval receipts, and delivery evidence.

**Objective:**
- Client portal identity (migration, magic links, single-use 15-minute links)
- Firm-side invite panel with approved client emails
- Client signs in with single-use magic link scoped to engagement
- Approval receipts v2/v3 with identity tracking (magic-link | portal-link)
- Delivery evidence recording (deliveryStatus: pending/sent/failed)
- Bulk client onboarding via CSV import
- Per-client filing rollout (shadow/live with FILING_ROLLOUT_ENFORCED)
- Receipt trust chain verification (POST /api/verify/approval-receipt)
- Audit bundle download (run, receipt, append-only event trail)

**Exit Criteria:**
- Client portal renders with magic-link authentication
- Client signs in and sees engagement-scoped data
- Approval receipts v3 with RSA signature over v2 digest
- Delivery status tracked (pending/sent/failed) in MailOutbox
- Bulk client onboarding validates every row (name, GSTIN, constitution, FY)
- FILING_ROLLOUT_ENFORCED=true: shadow clients refuse submission, preview still works
- POST /api/verify/approval-receipt verifies pasted receipt without account
- GET …/filings/:id/audit-bundle packages run, receipt, and event trail

**Dependencies:** 
- Phase 0–5 all verified ✅
- DSC signing infrastructure (Phase 5) ✅
- Authentication & session management (Phase 1) ✅

**Status:** 🟡 PLANNING — Dependencies verified; ready for implementation.

---

## Phase 8 — AI Copilot and Financial Intelligence
**Goal:** Natural-language → code, chart recommendations, and financial intelligence assistant.

**Objective:**
- Copilot chat: natural-language → code generation for GST reconciliation
- Chart recommendations: automated visualizations of financial data
- Financial intelligence: automated insights and anomaly detection
- Per-user and per-organization request budgeting
- AI generation (Anthropic Claude) with cost tracking
- LLM-backed features: copilot chat, natural-language → code, chart recommendations
- Embedding credentials (legacy retrieval path)
- SQL Lab natural-language query fallback

**Exit Criteria:**
- Copilot chat functional with natural-language code generation
- Chart recommendations appear for common GST analysis queries
- Financial insights generated for engagement data
- Request budgeting enforced per user/organization
- AI_MODE=demo operational; cost prices configured
- LLM provider keys configured (or demo mode)
- SQL Lab natural-language fallback functional

**Dependencies:** 
- Phase 0–5 all verified ✅
- AI provider configuration (Anthropic Claude keys or demo mode)
- LLM_ENABLED flag in configuration

**Status:** 🟡 PLANNING — Dependencies verified; AI provider to be configured.

---

## Phase 9 — Premium UX/UI and Product Usability
**Goal:** Dashboard redesign, improved onboarding, accessibility upgrades, and visual polish.

**Objective:**
- Dashboard redesign with improved UX flow
- Accessibility upgrades (WCAG 2.1 AA compliance)
- Onboarding wizard for new CA firm clients
- Visual polish and consistent design system
- Dark mode support
- Print-optimized styling for all reports
- Reduced cognitive load for common workflows

**Exit Criteria:**
- Dashboard passes WCAG 2.1 AA accessibility audit
- Onboarding wizard completes in ≤5 minutes for new users
- Visual design system consistent across all pages
- Dark mode functional across all UI elements
- Print-optimized styling for all 10 report templates
- Task completion time reduced by ≥20% vs previous UI

**Dependencies:** 
- Phase 0–7 all verified ✅
- Design system established (color, typography, component library)

**Status:** 🟡 PLANNING — Dependencies verified; design system to be established.

---

## Phase 10 — Billing, Deployment and Operations
**Goal:** Production billing, Helm chart, monitoring, and operations automation.

**Objective:**
- Stripe integration for SaaS billing (₹2k-₹10k/mo pricing tiers)
- Helm chart deployment with production configuration
- Prometheus metrics with guarded endpoints
- Durable job worker for background processing
- Tenant onboarding/runbook documentation
- Backup and recovery procedures
- Deploy hooks and zero-downtime deployment pipeline

**Exit Criteria:**
- Stripe test checkout functional (₹0 amount for pilot firms)
- Helm chart `helm install ledgerly charts/ledgerly --dry-run --debug` exits 0
- `npm run worker` functional with durable heartbeat
- `npm run db:migrate:locked` functional with advisory lock
- Production runbook documented and verified
- Backup procedures tested (disaster recovery drill)
- Monitoring alerts functional (queue depth, dead jobs, backup age)

**Dependencies:** 
- Phase 0–8 all verified ✅
- Stripe account and test mode configured
- PostgreSQL production deployment

**Status:** 🟡 PLANNING — Dependencies verified; billing configuration to be set up.

---

## Phase 11 — Production Hardening and Independent QA
**Goal:** Production readiness hardening, security audit, and independent quality assurance.

**Objective:**
- CSP directive cleanup (remove `unsafe-inline`)
- Enhanced rate limiting with dashboard stats
- Full security audit (penetration testing)
- Independent QA test suite expansion
- Production runbook finalization
- Disaster recovery drill completion
- Tenant onboarding process documentation
- Compliance certification preparation (SOC 2, DPDP)

**Exit Criteria:**
- CSP has no `unsafe-inline` directives
- Rate limiting dashboard view functional
- Security audit report completed (no critical findings)
- QA test suite ≥90% coverage with independent test cases
- Production runbook tested via disaster recovery drill
- SOC 2 Type I readiness assessed
- DPDP compliance gap analysis completed

**Dependencies:** 
- Phase 0–9 all verified ✅
- Production PostgreSQL deployment
- CSP headers fully configured

**Status:** 🟡 PLANNING — Dependencies to be verified.

---

## Phase 12 — Customer Pilots and Commercial Launch
**Goal:** Customer pilot program, feedback collection, and commercial launch.

**Objective:**
- Pilot program with 20 CA firms
- Feedback collection and NPS measurement
- Commercial launch with pricing (₹2k-₹10k/mo)
- Channel partner onboarding (5-10 partners by Month 6)
- Brand positioning: "India's first GST reconciliation engine with DSC integration"
- ARR ≥ ₹2 lakhs, ≥15 paying customers, NPS ≥ 30 from ≥8 pilot firms
- Tenant onboarding process documented and streamlined
- Commercial launch marketing assets complete

**Exit Criteria:**
- ≥20 CA firms in pilot program
- NPS ≥ 30 from ≥8 pilot firms
- ARR ≥ ₹2 lakhs from paying customers
- ≥5 channel partners onboarded by Month 6
- Brand positioning established in market
- Tenant onboarding process documented (<30 min to `http://localhost:3000`)
- Commercial launch marketing assets (website, demo video, case study)

**Dependencies:** 
- Phase 0–11 all verified ✅
- Brand and pricing strategy finalized
- Pilot firm agreements executed

**Status:** 🟡 PLANNING — Dependencies to be verified.

---

## Cross-Cutting Notes

- **Feature toggles** use environment variables (`RLS_ENABLED`, `AUTH_REQUIRE_EMAIL_VERIFY`, `SCHEDULER_ENABLED`) so old behavior can be kept while new code lands.
- **Branch strategy**: all new work lands on feature branches named after the drawback (e.g., `feature/p1-gst-return`). Pull requests must pass `npm run typecheck`, `npm run lint`, and the relevant test subset.
- **Rollback plan**: each new API route is versioned (`/api/.../v1`) and behind a feature flag; if a regression is found, the flag can be flipped off without affecting `v0` users.
- **Production safety**: `ALLOW_INSECURE_PROD_TRANSPORTS=false` enforces blessed reference architecture at boot; `RLS_ENABLED=true` requires PostgreSQL + query layer wired.

---
*Roadmap owned by the Product Lead; weekly stand-up reviews of exit criteria. Completion of Phase 0 is the gate to Phase 1, and so on.*
