# Ledgerly — End-to-End Drawback Analysis and Market Leadership Plan

**Status:** working document · **Baseline:** commit at 2026-11-21 · **Owner:** product + engineering leadership
**Scope:** every drawback found in the codebase and operating model, with the exact steps, gates and metrics required to become the best product in the Indian CA-firm / SMB accounting market.

> This file is deliberately blunt. A plan that lists only strengths cannot be executed. Every drawback below is tied to evidence in this repository (a file, a route, a test gate, or a measured number), and every remediation has an acceptance criterion that can fail.

---

## 1. Executive verdict

Ledgerly is **broad and unusually honest for its stage**, but it is **not yet best in market**. It is a very large prototype-to-product hybrid:

- 395 API route files, 570 TypeScript files under `lib/`, 147 Prisma models, 171 React components, 80 pages, 362 test files, 61 SQLite migration directories.
- Strong engineering hygiene in places: schema validates, `tsc --noEmit` is clean, tenancy audit is ratcheted, backup drill passes, bundle budget gate exists, DSC certificate validation, Form 16 Part B PDF, audit-trail PDF/CSV, payroll v1, firm roles, GST reconciliation dashboard, e-invoice internal references, mobile capture API.
- The **market gap is not feature count**. It is **trust, depth in the compliance last mile, time-to-value, and proof**. Competitors win on “my CA can file with it tomorrow”, not on 147 models.

**Positioning recommendation:** stop selling “everything for everyone”. Lead with one wedge where the product is genuinely differentiated:

> **“Audit-grade GST + DSC compliance for CA firms: reconcile, sign, file and export evidence — with every number traceable.”**

Data analytics, payroll, practice management and the 3D workspace remain valuable, but as **supporting surfaces**, not the headline.

**Overall readiness score (honest):**

| Dimension          | Score /10 | Why                                                                                            |
| ------------------ | --------- | ---------------------------------------------------------------------------------------------- |
| Feature breadth    | 9         | Extremely broad across CA, GST, analytics and payroll                                          |
| Compliance depth   | 5         | E-invoice IRP submission, DSC revocation, TDS returns and Form 16 Part A are incomplete        |
| Reliability & ops  | 6         | Good gates and runbooks; SLOs, observability and real-data DR proof are thin                   |
| Security & tenancy | 7         | RLS wiring now on, audit ratchet; no external pen test or certification                        |
| UX & time-to-value | 5         | Powerful but setup-heavy; 80 pages; onboarding not measured                                    |
| Market proof       | 2         | No named pilot firms, case studies, NPS or ARR evidence in-repo                                |
| Claim discipline   | 6         | Strong honesty culture, but 234 stub/prototype/TODO markers and aspirational docs create drift |

**Verdict:** a strong foundation that can win a focused segment within 2 quarters **if** the next 12 weeks are spent on compliance depth, reliability proof and onboarding — not on more modules.

---

## 2. Evidence base (how this was assessed)

| Evidence               | Result                                                                                                          |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| `npx tsc --noEmit`     | 0 errors (after the recent TypeScript/schema repairs)                                                           |
| `npx prisma validate`  | schema valid; 147 models; SQLite and PostgreSQL migration sets present                                          |
| Focused Jest runs      | 164/164 passing across 16 GST/organization/firm/mobile suites; 15/15 new medium/long-term tests                 |
| Full Jest run          | blocked without PostgreSQL at `localhost:55432`; integration suites not executed here                           |
| RLS status             | `lib/server/rls-status.ts`: `RLS_QUERY_LAYER_WIRED = true`; tenancy ratchet at zero unwrapped files             |
| Backup drill           | `docs/quality-baseline.md`: pg_dump → pg_restore PASS with checksums (2026-09-25 and 2026-11-21)                |
| Bundle gate            | first-load JS ≤ 300 kB enforced by `scripts/check-bundle-budgets.mjs`                                           |
| Scene performance      | local sandbox 2.0–2.3 fps against a 30 fps floor; depth tier 37/40 draw calls (3 calls headroom)                |
| Stub/prototype markers | 234 matches for placeholder/prototype/not implemented/TODO/FIXME/stub/simulat in `lib/server` + `lib/engine`    |
| E-invoicing            | internal SHA-256 reference only; `portalSubmitted: false`; no IRP submission adapter                            |
| OCR                    | text-layer PDFs only; scanned PDFs rejected with an actionable message; mobile capture requires device OCR text |
| Mobile                 | no React Native/Expo project in the repository; capture API exists                                              |
| Billing                | manual invoices + Razorpay rail, env-gated (`RAZORPAY_KEY_ID/SECRET`)                                           |
| Mail                   | durable outbox (`lib/server/mail-outbox.ts`); transport configuration must be verified per deployment           |
| Capability scorecard   | CA: Beginner 100%, Professional ~93%, Elite ~81%; Analytics: Beginner 100%, Professional ~96%, Elite ~88%       |

---

## 3. Market definition and buyer map

**Primary buyer:** partner / owner of a 3–30 person CA firm in India.
**Primary user:** article/accountant preparing GST and TDS work; partner reviewing and signing.
**Secondary:** SMB finance lead who wants books + compliance without a CA firm; analytics buyer is a different persona and should not dilute the compliance message.

| Buyer job                                                        | What they compare on                                 | Ledgerly today                                                                        |
| ---------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------- |
| “Reconcile 2A/2B and know my GST demand before the partner asks” | Accuracy, speed, audit trail                         | Dashboard + confidence + demand now exist; depth and evidence need work               |
| “File GSTR-1/3B without re-keying”                               | Portal integration, acknowledgements, error recovery | Live gateway and IRP transport exist but need certification and credentials           |
| “Sign with DSC and prove it later”                               | Certificate validity, revocation, timestamp, export  | Validation + signing + PDF export exist; revocation and structured evidence need work |
| “Run payroll and issue Form 16”                                  | Statutory completeness (PF/ESI/PT, 24Q, Part A/B)    | v1 calculation + Part B PDF; statutory returns incomplete                             |
| “Migrate off Tally without losing history”                       | Import fidelity, trial balance matching              | Importers exist; end-to-end migration proof is missing                                |
| “Mobile capture at a client’s office”                            | Photo → draft invoice in seconds                     | Capture API exists; RN app and on-device OCR not shipped                              |
| “Trust the vendor”                                               | Security posture, uptime, references, support        | Good internal gates; no external certification or references                          |

---

## 4. Drawback register (summary)

Severity: **P0** = blocks enterprise/regulated sale; **P1** = blocks mainstream adoption; **P2** = slows growth; **P3** = polish.

| ID  | Drawback                                                                          | Severity | Domain       |
| --- | --------------------------------------------------------------------------------- | -------- | ------------ |
| D01 | Feature sprawl vs depth; positioning diluted                                      | P0       | Product      |
| D02 | E-invoicing has no IRP submission adapter (internal reference only)               | P0       | Compliance   |
| D03 | Live GST filing requires credentials, sandbox certification and conformance proof | P0       | Compliance   |
| D04 | DSC revocation (CRL/OCSP) never checked; mock fallback can ship silently          | P0       | Compliance   |
| D05 | Signing evidence stored as JSON in `note`, not structured columns                 | P1       | Compliance   |
| D06 | Form 16 Part A and TDS returns (24Q/26Q/27Q) absent                               | P1       | Payroll/TDS  |
| D07 | Payroll statutory depth: PF/ESI challans, state PT, arrears, gratuity             | P1       | Payroll      |
| D08 | No OCR for scanned invoices/statements                                            | P1       | Ingestion    |
| D09 | No shipped React Native app; mobile capture depends on device OCR                 | P1       | Mobile       |
| D10 | Tally migration not proven end-to-end (import + reconciliation + rollback)        | P1       | Migration    |
| D11 | Multi-currency automation and cross-workspace consolidation incomplete            | P2       | Accounting   |
| D12 | Bank feed/auto-match coverage and reconciliation depth unproven                   | P2       | Accounting   |
| D13 | RLS runtime behaviour depends on deploying as a non-owner DB role                 | P0       | Security     |
| D14 | Tenancy audit is a ratchet, not a proof of every future route                     | P1       | Security     |
| D15 | No SLOs, alerting, tracing or capacity plan for production                        | P0       | Reliability  |
| D16 | DR drill is container-based; no restore rehearsal on production-shaped data       | P1       | Reliability  |
| D17 | Full test suite requires PostgreSQL; CI/local parity is fragile                   | P1       | Quality      |
| D18 | No enforced coverage threshold or published coverage number                       | P1       | Quality      |
| D19 | E2E/device-lab coverage is thin relative to 395 routes                            | P2       | Quality      |
| D20 | Performance measured in a sandbox (2 fps); real-device proof outstanding          | P1       | Performance  |
| D21 | Accessibility claims not backed by a current WCAG 2.2 AA audit                    | P1       | UX           |
| D22 | Time-to-first-value not measured; onboarding is setup-heavy                       | P0       | UX           |
| D23 | Self-host setup requires Postgres, worker, storage, mail and env curation         | P1       | Ops/UX       |
| D24 | Pricing/packaging not validated with buyers; plan limits are hand-set             | P1       | Commercial   |
| D25 | Billing rails are env-gated; no dunning/retry evidence                            | P2       | Commercial   |
| D26 | Email deliverability (SPF/DKIM/DMARC, bounce handling) unproven                   | P2       | Ops          |
| D27 | No support SLA, status page or incident communications process                    | P1       | Trust        |
| D28 | Documentation truth drift: aspirational docs vs shipped state                     | P1       | Trust        |
| D29 | AI features carry cost/latency/data-residency exposure                            | P2       | AI           |
| D30 | Connector credentials and rate-limit behaviour not verified per provider          | P2       | Integrations |
| D31 | Dual migration sets (SQLite/PostgreSQL) can drift                                 | P1       | Engineering  |
| D32 | 147 models and many modules increase cognitive load and regression surface        | P2       | Engineering  |
| D33 | Marketplace/plugin ecosystem is a model and a page, not an ecosystem              | P3       | Ecosystem    |
| D34 | Channel partner operations are code-shaped, not program-shaped                    | P2       | Commercial   |
| D35 | No SOC 2 / ISO 27001 / DPDP audit evidence package                                | P0       | Legal/Trust  |
| D36 | Incident response exists in docs; no exercised tabletop or postmortems            | P1       | Trust        |
| D37 | Backup verification covers DB restore; object storage and key recovery untested   | P1       | Reliability  |
| D38 | State-wise professional tax and local statutory variation incomplete              | P2       | Payroll      |
| D39 | No third-party penetration test or continuous dependency review evidence          | P0       | Security     |
| D40 | Portability/exit: export exists, but full tenant takeout is not rehearsed         | P2       | Trust        |

---

## 5. Detailed drawback analysis and remediation

Each entry: **evidence → impact → root cause → steps → acceptance → effort**. Effort is engineer-weeks (EW) for a competent pair.

### 5.1 Product and positioning

#### D01 — Feature sprawl vs depth

- **Evidence:** 395 routes, 147 models, 80 pages, 234 stub/prototype markers. Capability scorecard itself distinguishes FULL/PARTIAL/STUB; elite tiers are ~81–88% not 100%.
- **Impact:** buyers cannot tell what is production-ready; sales demos show breadth, pilots discover gaps; engineering splits across too many surfaces.
- **Root cause:** incremental “phase” build-out without a single commercial wedge or deprecation policy.
- **Steps:**
  1. Declare the wedge: audit-grade GST + DSC compliance for CA firms. Everything else is “supporting”.
  2. Add a machine-readable feature registry (`lib/features/registry.ts`) with `status`, `surface`, `evidence`, `owner`.
  3. Mark every UI surface with a badge: **Live**, **Beta**, **Simulation**, **Internal**.
  4. Freeze net-new surface area for 90 days; only deepen the wedge.
  5. Deprecate or hide surfaces that are STUB and not on the roadmap.
- **Acceptance:** every shipped page/endpoint resolves to a registry entry with status and evidence; no page says “coming soon” without a badge; sales deck generated from the registry.
- **Effort:** 2 EW + 1 product week.

#### D22 — Time-to-first-value not measured

- **Evidence:** setup requires Postgres, migrations, seed, worker flags, storage, mail; onboarding flows exist but no funnel instrumentation in the repo; README quick-start assumes Docker.
- **Impact:** trials stall before the “wow” moment; support load rises; conversion falls.
- **Root cause:** optimised for self-host completeness, not for a 10-minute first outcome.
- **Steps:**
  1. Define the activation event: **first reconciled GST period** (not signup).
  2. Ship a guided path: create firm → sample book with 20 invoices → import or capture → run reconciliation → export audit PDF. Target 10 minutes.
  3. Add a demo workspace with labelled synthetic data (already a pattern in the repo) and one-click reset.
  4. Instrument funnel events (`signup`, `book_created`, `first_import`, `first_reconciliation`, `first_export`) with timestamps.
  5. Remove mandatory setup steps from the first-run path (defer mail/worker configuration).
- **Acceptance:** ≥60% of new trials reach first reconciliation within 24h; median setup <10 min; funnel dashboard exists.
- **Effort:** 3 EW + design.

### 5.2 Compliance last mile (the real moat)

#### D02 — E-invoicing has no IRP submission adapter

- **Evidence:** `lib/server/e-invoicing.ts` labels every reference `internal-sha256-reference`, `portalSubmitted: false`, `ackNumber: null`. `docs/gstn-irp-sandbox-onboarding.md` describes sandbox credentials and a real handshake, but the e-invoice service does not call it.
- **Impact:** the product cannot honestly claim “GSTN e-invoice generated”; enterprise buyers will test exactly this.
- **Root cause:** the IRP client work was deferred to protect the “no fake success” rule.
- **Steps:**
  1. Implement `lib/server/e-invoicing-irp.ts` using the existing bounded HTTP transport in `lib/engine/filing/irp.ts` (retries, timeouts, error taxonomy).
  2. Sandbox onboarding: obtain NIC sandbox credentials; configure `FILING_IRP_*` / `EINVOICE_*`; add a `npm run einvoice:conformance` script.
  3. Persist the portal response: `irn`, `ackNumber`, `ackDate`, `signedQr`, `referenceKind: "gstn-issued"`, raw response hash.
  4. Add a feature flag `EINVOICE_MODE=internal|sandbox|production`; default `internal` until conformance passes.
  5. Contract tests with recorded sandbox fixtures (request/response), plus a negative test for auth failure and duplicate IRN.
  6. UI: show “GSTN-issued” only when `referenceKind === "gstn-issued"`; otherwise show “Internal reference”.
- **Acceptance:** sandbox conformance script passes 20/20 fixtures; a sandbox invoice returns a 64-char IRN and ack number; production switch is a config change, not a code change.
- **Effort:** 5–6 EW.

#### D03 — Live filing certification gap

- **Evidence:** filing gateway supports `reference` / `simulation` / `live`; live mode requires `FILING_*` credentials; docs exist (`filing-go-live-runbook.md`, `filing-certification.md`) but no evidence in-repo of a certified live return.
- **Impact:** the core promise (“file from Ledgerly”) is unproven in production; pilots will demand a supervised filing.
- **Steps:**
  1. Run the documented conformance suite against the GSTN sandbox for GSTR-1 and GSTR-3B.
  2. Record acknowledgement IDs, response envelopes and error paths as certification artefacts under `docs/certification/`.
  3. Add a canary filing per release (`npm run filing:canary`) and a kill switch that forces simulation.
  4. Build operator tooling: filing status board, retry, manual acknowledgement reconciliation, rejection reason mapping.
  5. Publish a “supported filings” matrix with evidence links.
- **Acceptance:** one sandbox GSTR-1 and one GSTR-3B filed end-to-end with stored acknowledgements; canary job green for 30 consecutive days; runbook exercised by someone who is not the author.
- **Effort:** 4 EW + compliance/ops time.

#### D04 — DSC revocation and silent mock fallback

- **Evidence:** `lib/server/dsc-status.ts` sets `revocationChecked: false` and warns; the sign-off provider falls back to a mock when `FILING_SIGNING_*` is absent.
- **Impact:** a revoked certificate could sign; a mock signature could be mistaken for a real one in a demo or pilot.
- **Root cause:** no CRL/OCSP client and no hard production gate on provider mode.
- **Steps:**
  1. Add CRL/OCSP retrieval with caching and timeout; report `revocationChecked: true` with source and timestamp.
  2. Fail closed in production: if `NODE_ENV=production` and signing provider is mock, block sign-off and show the missing env vars.
  3. Add certificate chain validation, key-usage enforcement (already present) and expiry grace policy.
  4. Store the revocation check result and certificate fingerprint with every sign-off.
  5. Add tests for revoked, unknown and unreachable CRL/OCSP states.
- **Acceptance:** revoked cert is rejected in a test; production cannot use mock; every sign-off row carries fingerprint + revocation result.
- **Effort:** 3 EW.

#### D05 — Signing evidence is JSON in a text column

- **Evidence:** `lib/server/signoff-workflow.ts` writes metadata as `JSON.stringify({...})` into `EngagementDeliverableSignOff.note`; audit export parses it back.
- **Impact:** weak queryability, no schema guarantees, difficult to certify, fragile for auditors.
- **Steps:**
  1. Add columns (or a child table): `signatureHash`, `certSerial`, `vendor`, `signedAt`, `referenceKind`, `revocationStatus`, `fingerprint`.
  2. Backfill existing rows by parsing `note`.
  3. Keep `note` for human notes only.
  4. Update audit export, sign-off workflow and tests to read structured fields.
  5. Add a migration contract test covering both SQLite and PostgreSQL sets.
- **Acceptance:** audit export reads structured fields; legacy rows backfilled; no new metadata written to `note`.
- **Effort:** 2 EW.

#### D06 — Form 16 Part A and TDS returns absent

- **Evidence:** `lib/server/form16-pdf.ts` generates Part B; payroll produces monthly TDS; no 24Q/26Q generator or Part A (challan/paid details).
- **Impact:** payroll cannot be sold as statutory-complete; firms still need another tool for quarterly returns.
- **Steps:**
  1. Extend the Form 16 model with Part A: employer TAN, employee PAN, quarterly TDS, challan serial, deposit dates, section 192 details.
  2. Generate 24Q (salary) and 26Q (non-salary) FVU-compatible text/CSV; validate against the official schema.
  3. Add challan reconciliation: book TDS payable vs challans paid.
  4. Add correction/revised return flows with versioning.
  5. Golden-file tests using anonymised samples.
- **Acceptance:** a full FY generates Part A + Part B + 24Q that passes schema validation; challan mismatch report exists.
- **Effort:** 6 EW.

#### D07 / D38 — Payroll statutory depth

- **Evidence:** payroll v1 covers gross-to-net, EPF/ESI percentages, professional tax flat amount, TDS slabs; no ECR/challan files, no state-wise PT slabs, no arrears/gratuity/bonus.
- **Impact:** mid-market firms cannot replace payroll; statutory filings remain manual.
- **Steps:**
  1. Add configurable state PT rules with effective-date versioning.
  2. Generate EPF ECR and ESI contribution files; add challan tracking.
  3. Support arrears, hold pay, full-and-final settlement, gratuity and bonus.
  4. Add payslip PDF and employee self-service.
  5. Add regression tests per state and per FY rule change.
- **Acceptance:** three pilot firms run one payroll cycle end-to-end; ECR/ESI files accepted by the portal sandbox; PT matches state rules for 5 states.
- **Effort:** 8 EW.

### 5.3 Ingestion, migration and mobile

#### D08 — No OCR

- **Evidence:** `lib/file/parse.ts` refuses scanned PDFs with a clear message; `lib/server/mobile-capture.ts` requires device OCR text; no OCR engine or vendor integration exists.
- **Impact:** the most common client artefact (a phone photo or scanned bill) cannot enter the system automatically.
- **Steps:**
  1. Ship on-device OCR in the mobile app (ML Kit / Vision) and post text to `/api/mobile/invoice-capture` (already built).
  2. For web uploads, add an opt-in server OCR path behind a vendor abstraction with explicit consent and data-retention policy.
  3. Add confidence thresholds and a review queue; never auto-post low-confidence drafts.
  4. Measure extraction accuracy on a labelled set of 200 invoices; target ≥95% on amount and GSTIN.
- **Acceptance:** 200-invoice benchmark meets accuracy target; scanned PDF upload produces a draft or a clear review task; no silent third-party data transfer.
- **Effort:** 4 EW + vendor evaluation.

#### D09 — No shipped React Native app

- **Evidence:** no `mobile/` project; only a capture API and a PWA manifest.
- **Impact:** the “photo at client site” workflow is a promise, not a product; field adoption suffers.
- **Steps:**
  1. Create `mobile/` Expo app: auth, invoice capture (camera + on-device OCR), draft review, sync status.
  2. Reuse the existing API contract; add device token auth.
  3. Offline queue with idempotency keys; conflict handling on sync.
  4. EAS builds, TestFlight/Internal track, crash reporting.
  5. Instrument capture-to-draft time and failure reasons.
- **Acceptance:** 20 internal users complete 100 captures; median capture→draft <30s; offline queue survives airplane mode; crash-free sessions >99%.
- **Effort:** 6 EW.

#### D10 — Tally migration not proven

- **Evidence:** connectors/importers exist; docs list Tally migration as a drawback (DRAWBACK_TRACKER P7); no end-to-end fixture with a real Tally export and trial-balance reconciliation.
- **Impact:** switching cost stays high; the strongest competitive wedge against Tally is unused.
- **Steps:**
  1. Build a migration wizard: upload Tally XML → map ledgers → preview → import → reconcile trial balance → sign-off.
  2. Add a rollback path (staging workspace, atomic commit).
  3. Publish a migration playbook and a 30-minute demo.
  4. Certify with 3 pilot firms’ anonymised data.
- **Acceptance:** trial balance matches to the paisa on 3 migrations; rollback tested; migration NPS ≥40.
- **Effort:** 5 EW.

### 5.4 Security, tenancy and trust

#### D13 / D14 — RLS deployment and future-proofing

- **Evidence:** `RLS_QUERY_LAYER_WIRED = true`; tenancy audit reports zero unwrapped files; runtime must connect as a non-owner role for policies to apply.
- **Impact:** a deployment using the owner role silently bypasses RLS; one new direct Prisma call can reopen a leak.
- **Steps:**
  1. Add a startup assertion: if `RLS_ENABLED=true` and the DB role is the table owner/superuser, refuse to boot in production.
  2. Keep `tenancy:audit --strict` in CI and fail on any increase.
  3. Add cross-tenant integration tests: user A cannot read user B’s book/invoice/engagement via every top-10 route.
  4. Publish a tenancy threat model and a “global operator” list.
- **Acceptance:** production boot check exists; 10 cross-tenant tests pass; audit ratchet cannot regress.
- **Effort:** 2 EW.

#### D35 / D39 — Certification and external testing

- **Evidence:** no SOC 2 / ISO 27001 artefacts; no third-party pen-test report in the repo; dependency audit script exists but no continuous process evidence.
- **Impact:** enterprise and lender-adjacent buyers require vendor security review; deals stall.
- **Steps:**
  1. Commission a scoped penetration test (web app + API + auth) and fix all highs.
  2. Build a security evidence pack: architecture, data flow, encryption, access control, backup, incident response, subprocessors.
  3. Start SOC 2 Type I readiness (policies, access reviews, change management, vendor management).
  4. Add Dependabot/renovate + weekly `npm audit` triage with SLAs.
  5. Publish a trust page with current status.
- **Acceptance:** pen-test highs closed; evidence pack reviewed by an external advisor; SOC 2 gap assessment complete.
- **Effort:** 6 EW + external cost.

#### D15 / D16 / D37 — Reliability proof

- **Evidence:** health endpoint, backup drill and DR runbook exist; no SLOs, alerting, tracing, error budget or production restore rehearsal on production-shaped data; object storage/key recovery untested.
- **Impact:** uptime and data-loss risk are unknown; enterprise buyers require evidence.
- **Steps:**
  1. Define SLOs: 99.9% API availability, p95 <300ms for reads, <1s for writes, RPO ≤15 min, RTO ≤1h.
  2. Instrument OpenTelemetry traces, structured logs, RED/USE metrics; alert on SLO burn.
  3. Run a quarterly restore rehearsal from production-shaped backup, including object storage and encryption keys.
  4. Add synthetic checks per critical journey (login, upload, reconcile, export, file).
  5. Publish a status page and incident template.
- **Acceptance:** dashboards + alerts live; one successful full restore rehearsal; status page public; postmortem template used once.
- **Effort:** 4 EW.

### 5.5 Quality engineering

#### D17 / D18 — Test suite and coverage

- **Evidence:** 362 test files; full Jest run requires PostgreSQL; no `coverageThreshold` found in Jest config; targeted suites pass (164/164 in the audited run).
- **Impact:** coverage is unknown; regressions in untouched modules escape; CI signal is weaker than it looks.
- **Steps:**
  1. Add a Postgres service to CI and run the full suite on every PR (sharded if needed).
  2. Enable coverage with ratcheting thresholds: lines ≥75% now, 80% in 2 quarters, 85% for `lib/engine` and `lib/server`.
  3. Add per-domain smoke tests for every API route (contract: auth, validation, happy path, tenant isolation).
  4. Track flaky tests and quarantine with an owner and expiry.
  5. Publish coverage on the quality baseline page.
- **Acceptance:** CI runs the full suite with Postgres; coverage published and ratcheted; zero unowned flaky tests.
- **Effort:** 3 EW.

#### D19 / D31 — E2E, dual migrations

- **Evidence:** Playwright exists; device-lab is opt-in; 395 routes vs a small e2e set; SQLite and PostgreSQL migration directories are maintained separately.
- **Impact:** route-level breakage and migration drift reach production.
- **Steps:**
  1. Add critical-journey e2e: signup → firm → book → invoice → reconcile → export → file simulation.
  2. Add a migration parity test that applies both sets to fresh databases and compares the resulting schema.
  3. Run the parity test in CI on every migration change.
- **Acceptance:** 8 critical journeys green; schema parity test gates merges.
- **Effort:** 3 EW.

### 5.6 UX, performance and accessibility

#### D20 — Performance proof on real hardware

- **Evidence:** scene fps measured 2.0–2.3 in the sandbox against a 30 floor; draw calls at 37/40; bundle ≤300 kB gate passes.
- **Impact:** the 3D experience may be a liability on low-end devices; first impressions suffer.
- **Steps:**
  1. Run the device-lab matrix on real mid-range Android and iOS devices; record fps/heap/draw calls.
  2. Enforce automatic flat-tier fallback on low-end devices and reduced motion.
  3. Keep the 3D surface off the compliance workflows entirely.
  4. Add a Lighthouse gate at ≥90 performance on compliance pages, ≥95 accessibility.
- **Acceptance:** published device matrix; no compliance page loads 3D code; Lighthouse gates met on three representative pages.
- **Effort:** 2 EW.

#### D21 — Accessibility audit

- **Evidence:** design-system docs claim WCAG AA; no current audit report or axe test gate found.
- **Impact:** public-sector and large-firm procurement increasingly require accessibility conformance.
- **Steps:**
  1. Add `axe-core` checks to component/e2e tests for top 15 pages.
  2. Commission a manual WCAG 2.2 AA audit; fix all critical/serious issues.
  3. Publish an accessibility statement and a feedback channel.
- **Acceptance:** zero critical/serious axe violations on top pages; audit report published.
- **Effort:** 2 EW.

### 5.7 Commercial and go-to-market

#### D24 — Pricing and packaging not validated

- **Evidence:** plan prices are hard-coded (₹2k/₹5k/₹10k) in `app/pricing/page.tsx` and the billing copy; no willingness-to-pay research or usage data is recorded in the repo.
- **Impact:** leave money on the table or price out the wedge; partner margins unclear.
- **Steps:**
  1. Interview 15 firms across 3 segments on filing volume, seats and willingness to pay.
  2. Repackage around outcomes: **Compliance** (filing + DSC + audit), **Practice** (payroll, timesheets, portal), **Analytics** add-on.
  3. Add per-client and per-filing pricing options; annual discount; partner margin 20–30%.
  4. Instrument plan conversion, expansion and churn.
- **Acceptance:** pricing tested with 15 firms; 3 plans with clear limits; conversion and churn dashboards live.
- **Effort:** 2 EW + GTM time.

#### D25 / D26 / D27 — Billing, email, support

- **Evidence:** Razorpay is env-gated; manual invoices supported; mail is an outbox; no support SLA or status page.
- **Steps:**
  1. Implement dunning: retries, grace period, downgrade, receipts.
  2. Configure SPF/DKIM/DMARC; monitor bounces/complaints; add unsubscribe and preference centre.
  3. Publish support tiers (email 24h, priority 4h, dedicated Slack) and a status page.
  4. Add in-app help, changelog and a knowledge base.
- **Acceptance:** failed payment recovery workflow tested; deliverability >98%; first-response SLA met for 30 days.
- **Effort:** 3 EW.

#### D28 — Documentation truth drift

- **Evidence:** roadmap/docs claim phases complete while scorecard marks items PARTIAL/STUB; 234 stub markers.
- **Impact:** internal misalignment and external overclaiming; support and sales repeat wrong claims.
- **Steps:**
  1. Single source of truth: feature registry drives README, pricing page and sales deck.
  2. Add a “last verified” date and evidence link to every capability claim.
  3. Review docs monthly; delete aspirational claims that are not gated by a test or a runbook.
  4. Put status badges on marketing pages.
- **Acceptance:** every public claim links to evidence or is removed; monthly doc review in the calendar.
- **Effort:** 1 EW ongoing.

### 5.8 Engineering scale and ecosystem

#### D32 — Model and module complexity

- **Evidence:** 147 Prisma models, 570 lib files, 395 routes.
- **Impact:** onboarding new engineers is slow; change amplification; harder to certify.
- **Steps:**
  1. Publish an architecture map with bounded contexts and ownership.
  2. Enforce module boundaries (lint rules) for `lib/engine` vs `lib/server` vs UI.
  3. Consolidate duplicate concepts (e.g., multiple reconciliation paths) behind one service API.
  4. Add ADRs for major decisions.
- **Acceptance:** ownership map for top 20 modules; boundary lint active; duplicate-path inventory closed.
- **Effort:** 3 EW.

#### D33 / D34 — Marketplace and partner program

- **Evidence:** `MarketplacePlugin` model, channel-partner code, partnership docs; no live plugin SDK, review process or partner portal.
- **Impact:** ecosystem flywheel absent; distribution depends on direct sales.
- **Steps:**
  1. Define a narrow plugin contract (connectors, report templates, validation rules) with sandbox and review.
  2. Launch a partner portal: deal registration, margins, co-marketing assets, certification.
  3. Recruit 5 Tally consultants and 3 regional CA networks as design partners.
- **Acceptance:** 3 plugins live; 5 signed partners; partner-sourced pipeline tracked.
- **Effort:** 6 EW.

### 5.9 Legal and portability

#### D40 — Tenant exit rehearsal

- **Evidence:** export features exist (CSV/PDF/JSON); portability module exists; no full “take my firm elsewhere” rehearsal.
- **Impact:** buyers fear lock-in; DPDP/erasure requests become ad hoc.
- **Steps:**
  1. One-click full tenant export: books, invoices, vouchers, documents, audit trail, signatures.
  2. Document format and verification checksum.
  3. Test erasure and export on a production-shaped tenant.
- **Acceptance:** export completes with checksum; restore into a fresh tenant verified; documented in the privacy policy.
- **Effort:** 2 EW.

---

## 6. Competitive benchmark (honest)

| Capability            | Tally               | Zoho Books | QuickBooks | ClearTax/Winman | Ledgerly today      | Target          |
| --------------------- | ------------------- | ---------- | ---------- | --------------- | ------------------- | --------------- |
| Indian GST depth      | High                | Medium     | Low        | High            | Medium-high         | High            |
| Portal filing         | High (offline tool) | Low        | Low        | High            | Medium (live gated) | High            |
| DSC signing/evidence  | Low                 | Low        | Low        | Medium          | Medium              | **High (moat)** |
| Reconciliation UX     | Medium              | Medium     | Medium     | High            | Medium              | **High**        |
| Audit trail/export    | Low                 | Medium     | Medium     | Medium          | Medium-high         | **High**        |
| Payroll statutory     | High                | Medium     | Low        | Medium          | Low-medium          | High            |
| Migration from Tally  | —                   | Low        | Low        | Medium          | Low                 | **High**        |
| Analytics/BI          | Low                 | Medium     | Medium     | Low             | **High**            | High            |
| Mobile capture        | Low                 | Medium     | High       | Low             | Low                 | High            |
| Self-serve onboarding | Low                 | High       | High       | Medium          | Low                 | High            |
| Trust/certifications  | High                | High       | High       | High            | Low                 | High            |

**Where to win:** DSC-signed, evidence-backed GST reconciliation and filing for CA firms, with Tally migration and audit exports. **Where not to fight:** generic BI (Power BI), global accounting (QuickBooks), or payroll volume (greytHR/RazorpayX).

---

## 7. Definition of “best in market” (measurable)

| KPI                                   | Baseline today    | 90-day target         | 12-month target    |
| ------------------------------------- | ----------------- | --------------------- | ------------------ |
| Pilot firms actively filing           | 0 evidenced       | 10                    | 40                 |
| Paying firms                          | 0 evidenced       | 5                     | 40                 |
| ARR                                   | ₹0 evidenced      | ₹3–5 lakh             | ₹1.5–2 crore       |
| Time to first reconciliation          | not measured      | <24h for 60%          | <1h for 70%        |
| GST reconciliation accuracy vs manual | not measured      | ≥95%                  | ≥98%               |
| Filing success (sandbox→production)   | unproven          | 100% sandbox          | 99.5% production   |
| E-invoice IRN success                 | 0 (internal only) | sandbox 100%          | production 99.5%   |
| Sign-off evidence completeness        | partial           | 100% structured       | 100% + timestamp   |
| Uptime                                | unknown           | 99.5%                 | 99.9%              |
| p95 API latency (reads)               | unknown           | <400ms                | <300ms             |
| Support first response                | unknown           | <8h                   | <4h priority       |
| NPS                                   | unknown           | ≥20                   | ≥30                |
| Churn (monthly)                       | unknown           | <5%                   | <3%                |
| Test coverage (lines)                 | unknown           | ≥70%                  | ≥85% engine/server |
| Security                              | no external test  | pen-test highs closed | SOC 2 Type I       |

---

## 8. Step-by-step execution plan

### Phase 0 — Truth and focus (Week 1)

1. Publish this document and the feature registry; badge every surface.
2. Freeze new modules for 90 days.
3. Pick 5 design-partner firms; sign pilot agreements with success criteria.
4. Establish weekly metric review (activation, reconciliation, filing, NPS).
5. Remove or label every fabricated/simulated output in UI copy.

**Exit gate:** registry live; pilot LOIs signed; no unlabelled simulation.

### Phase 1 — Compliance moat (Weeks 1–6)

1. E-invoice IRP sandbox adapter + conformance (D02).
2. DSC revocation + production fail-closed (D04).
3. Structured signing evidence migration (D05).
4. Live filing certification for GSTR-1/3B (D03).
5. Form 16 Part A + 24Q/26Q (D06).

**Exit gate:** sandbox IRN + ack stored; revoked cert rejected; one sandbox filing certified; Form 16 complete; audit export reads structured evidence.

### Phase 2 — Reliability and security proof (Weeks 3–8, parallel)

1. SLOs, tracing, alerts, status page (D15).
2. Full restore rehearsal incl. object storage (D16/D37).
3. RLS production assertion + cross-tenant tests (D13).
4. Pen test + fix highs (D39).
5. CI with Postgres, coverage ratchet, migration parity (D17/D18/D31).

**Exit gate:** SLO dashboards live; restore proven; pen-test highs closed; coverage published.

### Phase 3 — Time-to-value and mobile (Weeks 5–10)

1. 10-minute guided onboarding + demo workspace (D22).
2. On-device OCR + review queue (D08).
3. Expo capture app beta (D09).
4. Accessibility audit + fixes (D21).
5. Real-device performance matrix (D20).

**Exit gate:** 60% of trials activate in 24h; 20 mobile users; zero critical a11y issues.

### Phase 4 — Migration and ecosystem (Weeks 8–14)

1. Tally migration wizard + 3 certified migrations (D10).
2. Bank feed/auto-match depth and coverage report (D12).
3. Plugin contract + 3 plugins; partner portal (D33/D34).
4. Full tenant export rehearsal (D40).

**Exit gate:** trial balance parity on 3 migrations; 3 plugins; 5 partners.

### Phase 5 — Commercial engine (Weeks 10–16)

1. Pricing research and repackaging (D24).
2. Dunning, receipts, deliverability (D25/D26).
3. Support tiers + knowledge base (D27).
4. Case studies, ROI calculator, migration offer, referral program.
5. Sales playbook and demo script tied to the wedge.

**Exit gate:** 5 paying firms; 3 case studies; support SLA met for 30 days.

### Phase 6 — Scale and certification (Month 5–12)

1. SOC 2 Type I readiness → audit.
2. Payroll statutory completion (D07/D38) if pilot demand confirms.
3. Multi-currency/consolidation (D11) only for enterprise deals that pay for it.
4. Quarterly DR and security exercises; annual pen test.
5. Publish public roadmap and changelog.

**Exit gate:** ARR target, NPS ≥30, churn <3%, SOC 2 Type I.

---

## 9. 30 / 60 / 90-day checklist

### First 30 days

- [ ] Feature registry + status badges shipped.
- [ ] 5 pilot firms signed with written success metrics.
- [ ] IRP sandbox credentials obtained; adapter spike merged behind a flag.
- [ ] DSC revocation client + production fail-closed.
- [ ] Structured signing metadata migration.
- [ ] SLO definitions + OpenTelemetry wiring started.
- [ ] CI Postgres job + coverage measurement.
- [ ] Claim audit: remove/label unproven marketing claims.

### Days 31–60

- [ ] Sandbox e-invoice conformance green; ack stored.
- [ ] Sandbox GSTR-1 and GSTR-3B filed with stored acknowledgements.
- [ ] Form 16 Part A and 24Q generator with golden files.
- [ ] 10-minute onboarding path + demo workspace.
- [ ] Full restore rehearsal completed.
- [ ] Pen test scoped and booked; highs triaged.
- [ ] Mobile capture beta with on-device OCR.

### Days 61–90

- [ ] 10 pilot firms reconciled at least one period.
- [ ] 5 paying firms; first case study drafted.
- [ ] DSC-signed audit export accepted by an external auditor.
- [ ] Tally migration certified on 3 firms.
- [ ] SLO dashboards + status page public.
- [ ] Coverage ≥70% with ratchet.
- [ ] Pricing v2 live with partner margins.

---

## 10. Risk register

| Risk                                                     | Likelihood | Impact   | Mitigation                                                         |
| -------------------------------------------------------- | ---------- | -------- | ------------------------------------------------------------------ |
| GSTN/IRP API changes or sandbox access delays            | High       | High     | Adapter abstraction, recorded fixtures, canary, manual fallback    |
| Pilot firms demand payroll depth before compliance value | Medium     | High     | Qualify pilots on GST wedge; payroll roadmap gated on paid demand  |
| Security incident during scale-up                        | Low        | Critical | Pen test, RLS assertion, least-privilege DB roles, incident drills |
| Overclaiming in sales damages trust                      | Medium     | High     | Registry-driven claims, badges, legal review of marketing          |
| Key-person dependency                                    | High       | High     | ADRs, ownership map, pairing, runbooks exercised by non-authors    |
| Performance regressions from 3D/analytics                | Medium     | Medium   | Budget gates, flat-tier default, separate routes                   |
| Pricing too low for support cost                         | Medium     | High     | Usage-based filing packs, support tiers, margin analysis           |
| Migration fidelity failures                              | Medium     | High     | Trial-balance reconciliation gate, rollback, design partners       |
| Postgres-only features break SQLite users                | Medium     | Medium   | Parity tests, documented support matrix                            |
| Regulatory change (GST rates, e-invoice threshold)       | High       | Medium   | Config-driven rules, statute registry, quarterly review            |

---

## 11. Governance and release gates

**Every release must pass:**

1. `tsc --noEmit`, lint, unit + component tests, full API suite against Postgres.
2. Migration parity (SQLite vs PostgreSQL) and tenancy audit `--strict`.
3. Bundle budget and Lighthouse gates on compliance pages.
4. No new unlabelled simulation; every compliance output carries `referenceKind`/evidence.
5. Security review for new auth/data paths; dependency audit triage.
6. Changelog + docs update; feature registry status refreshed.

**Operating cadence:**

- Weekly: product metrics, pilot feedback, incident review, roadmap re-prioritisation.
- Monthly: capability scorecard update, doc truth review, security patch review, pricing experiment readout.
- Quarterly: DR rehearsal, access review, roadmap council with pilot firms, competitive teardown.

---

## 12. What to stop doing

1. **Stop adding modules** until the compliance wedge is certified and 10 firms are filing.
2. **Stop claiming simulated outcomes** as product capabilities anywhere in sales or UI.
3. **Stop measuring activity** (routes, models, pages) as progress; measure activation, accuracy, filing success and revenue.
4. **Stop supporting every deployment shape equally**; bless one production path (Postgres + worker + S3-compatible storage) and make it excellent.
5. **Stop celebrating breadth in demos**; demo one end-to-end audit-grade journey instead.

---

## 13. Appendices

### A. Critical file map for the remediation work

| Concern            | File(s)                                                                                                                          |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| E-invoice IRP      | `lib/server/e-invoicing.ts`, `lib/engine/filing/irp.ts`, `docs/gstn-irp-sandbox-onboarding.md`                                   |
| Filing live mode   | `lib/engine/filing/gateway.ts`, `lib/engine/filing/simulator.ts`, `scripts/filing-conformance.mts`                               |
| DSC                | `lib/engine/filing/crypto.ts`, `lib/server/dsc-status.ts`, `lib/server/signoff-workflow.ts`                                      |
| Audit export       | `lib/server/audit-trail-export.ts`, `app/api/reports/audit-trail/route.ts`                                                       |
| Form 16 / payroll  | `lib/server/form16-pdf.ts`, `lib/server/payroll-calculator.ts`, `app/api/tax/form-16/route.ts`                                   |
| GST reconciliation | `lib/server/gst-reconciliation-dashboard.ts`, `app/api/gst/reconciliation/route.ts`, `app/dashboard/gst-reconciliation/page.tsx` |
| Firm roles         | `lib/server/firm-collaboration.ts`, `app/api/organization/firm/route.ts`                                                         |
| Mobile capture     | `lib/server/mobile-capture.ts`, `app/api/mobile/invoice-capture/route.ts`                                                        |
| Tenancy/RLS        | `lib/server/rls-status.ts`, `lib/server/tenant-db.ts`, `scripts/tenancy-audit.mts`                                               |
| Quality gates      | `jest.config.cjs`, `scripts/check-bundle-budgets.mjs`, `.github/workflows/ci.yml`                                                |
| Ops                | `Dockerfile`, `charts/ledgerly/`, `docs/DR-runbook.md`, `docs/deploy-postgres.md`                                                |

### B. Commands referenced in this plan

```bash
npm run typecheck
npm run lint
npm run test            # unit + components
npm run test:api        # API suites (needs Postgres)
npm run tenancy:audit -- --strict
npm run preflight:prod
npm run filing:conformance
npm run filing:canary
npm run pilot:readiness -- --json
npm run drill:backup
npm run build           # includes bundle budget gate
```

### C. Claim policy (one page, enforce everywhere)

1. A capability may be called **Live** only with: engine + API + UI + tests + one production-shaped runbook execution.
2. **Beta** requires engine + API + UI + tests, with a named owner and a feedback loop.
3. **Simulation** must be labelled in the UI and API response, with the reason.
4. Every public number (accuracy, speed, savings) must cite the measurement date and method.
5. No screenshot, demo or sales deck may show a simulated portal success as real.

### D. Glossary

- **IRN** — Invoice Reference Number issued by the GSTN IRP after signing.
- **IRP** — Invoice Registration Portal.
- **DSC** — Digital Signature Certificate.
- **EVC** — Electronic Verification Code.
- **RLS** — Row-Level Security.
- **SLO/RPO/RTO** — service-level objective / recovery point objective / recovery time objective.
- **DPDP** — Digital Personal Data Protection Act, 2023.

---

_This document is the plan of record. Update it monthly; if a claim here becomes false, the plan — not the claim — is what changes._
