# Ledgerly — Elite Prompt Library

**A 200-prompt execution library for turning Ledgerly into an audit-grade GST + DSC compliance platform for Indian CA firms.**

| Field | Value |
|---|---|
| Repository | `Aero_Tech-main/aerolexa-main` (package name `Ledgerly`, v0.6.1) |
| Library location | `docs/elite-prompt-library/` at the repository root |
| Assessment date | 2026-11-21 |
| Domains | 20 |
| Prompts | 200 (exactly 10 per domain) |
| Completion status | **All 200 prompts: Not started.** This exercise produced the plan, not the implementation. |
| Wedge | Audit-grade GST reconciliation, DSC signing, filing and evidence export for CA firms |

---

## 1. What this library is — and is not

This is an **execution library**, not a status report. Each prompt is a self-contained engineering brief with identity, repository investigation, problem definition, implementation instructions, testing strategy, acceptance criteria and evidence reporting.

It is **not**:

- a claim that any prompt has been implemented;
- a substitute for GSTN/IRP/DSC credentials or statutory certification;
- permission to mark a simulated result as production-ready;
- a mandate to execute all 200 prompts in order.

The repository is a broad prototype-to-product hybrid. The plan deliberately prioritises **compliance depth, trust and proof** over adding more surface area. `docs/MARKET_EXCELLENCE_BLUEPRINT.md` is the product plan of record; this library turns its findings and the repository’s real code into executable engineering tasks.

---

## 2. Evidence baseline

### 2.1 Verified directly in the repository (2026-11-21)

| Fact | Evidence |
|---|---|
| TypeScript baseline is clean | `npx tsc --noEmit` exit **0** (2 lines of npm notice; no diagnostics) |
| API surface | **395** `app/api/**/route.ts` files |
| Page surface | **80** `app/**/page.tsx` files |
| Prisma models | **147** `model` declarations in `prisma/schema.prisma` |
| Test files | **374** files under `__tests__` |
| Migration sets | **37** SQLite and **37** PostgreSQL migration directories |
| RLS query layer | `lib/server/rls-status.ts` has `RLS_QUERY_LAYER_WIRED = true` |
| RLS deployment caveat | `docs/rls-default-on.md`: policies bind only with `RLS_ENABLED=true` and a non-owner runtime role |
| E-invoicing | `lib/server/e-invoicing.ts` produces `internal-sha256-reference`, `portalSubmitted: false`, `ackNumber: null`; no IRP submission adapter |
| IRP transport | `lib/engine/filing/irp.ts` contains `GstnIrpGateway` and `ItdEfilingGateway`; the e-invoice service does not call them |
| DSC revocation | `lib/server/dsc-status.ts` reports `revocationChecked: false` and warns CRL/OCSP is not checked |
| DSC provider selection | `lib/server/signoff-workflow.ts` `getSigningProvider()` falls back to `MockSigningProvider` when signing env vars are absent |
| Form 16 | `lib/server/form16-pdf.ts` generates **Part B only** |
| TDS returns | `lib/engine/tds-returns.ts` prepares 24Q/26Q/27Q shape, reached through `app/api/ca/compute/route.ts`; no dedicated filing workflow |
| Mobile app | No `mobile/` project; capture API exists at `app/api/mobile/invoice-capture/route.ts` |
| OCR | No bundled OCR engine; `mobile-capture.ts` requires device OCR text; scanned PDFs are refused |
| Observability | No OpenTelemetry dependency found in `package.json` or `lib/` |
| Coverage gate | `jest.config.cjs` has no `coverageThreshold` |
| Feature registry | No `lib/features/` directory |
| Support/status modules | No support-ticket or status-page module found by name; `Feedback` model exists |
| Deployment assets | `Dockerfile`, `docker-compose.yml`, `charts/ledgerly`, `values-staging.yaml` |
| Billing rail | `lib/server/billing.ts` supports `manual` and `razorpay` (HMAC verification, idempotent webhook model) |

### 2.2 Documented in the repository but not independently re-proven here

| Claim | Source | Status in this library |
|---|---|---|
| 234 stub/prototype markers | `docs/MARKET_EXCELLENCE_BLUEPRINT.md` | Treated as a claim; GOV-02 re-counts it |
| 570 `lib/` files | `docs/MARKET_EXCELLENCE_BLUEPRINT.md` | Not re-counted |
| CA scorecard ~81–93% complete | `docs/capability-scorecard.md` | Used as context only; prompts require re-verification |
| Backup drill PASS | `docs/quality-baseline.md` | Database-only evidence; REL-07 extends it to objects/keys |
| 3D sandbox 2.0–2.3 fps vs 30 floor | `docs/quality-baseline.md` | Treated as a measured local result, not device certification |
| Pilot firms / ARR | None in repo | **Zero evidenced.** No prompt may claim market proof |

### 2.3 Baseline commands

Run from `Aero_Tech-main/aerolexa-main` unless a prompt says otherwise.

```bash
npx tsc --noEmit                  # must be 0 before and after; record baseline
npm run lint
npm run tenancy:audit             # informational; --strict is the gate
npm run tenancy:audit -- --strict
npx prisma validate
npm run test                      # unit + components
npm run test:api                  # requires PostgreSQL
npm run test:postgres             # disposable Postgres 16
npm run preflight:prod            # production prerequisites
```

If the baseline is not clean, record the exact errors and distinguish pre-existing from newly introduced. Never “fix” the baseline by weakening a test or adding a suppression.

---

## 3. Global execution rules

These apply to every prompt. They are not repeated in full in each file.

1. **Inspect before implementing.** Read the real files and trace the execution path. Documentation is a lead, not proof.
2. **Never fabricate a portal result.** No GSTN, IRP, DSC, EPFO/ESIC or bank acknowledgement may be invented, replayed as live, or labelled as issued when it was simulated.
3. **Distinguish `reference`, `simulation`, `sandbox` and `production`** in code, API responses, UI and evidence.
4. **Fail closed in production** for statutory signing, filing and tenant isolation. A missing credential must block the action, not silently downgrade it.
5. **Never weaken tenant isolation** or bypass authorization to make a test pass.
6. **Never expose secrets** in logs, errors, API responses, fixtures or the repository.
7. **Use idempotency** for every financial or statutory operation; assume retries and duplicate delivery.
8. **Use integer paise** or `Decimal` for money; never binary floats.
9. **Migrations require both providers.** Any schema change needs SQLite and PostgreSQL migrations, a backfill plan and a rollback path.
10. **No destructive change without a backup/rollback strategy.**
11. **Preserve existing APIs** unless a justified, versioned change is approved. Add fields compatibly.
12. **Reuse existing services**; do not create a second reconciliation, signing, filing or tenancy path.
13. **No new dependency without justification.** Check whether the capability already exists.
14. **Do not disable, skip or weaken tests** to obtain a green build. Fix the cause.
15. **Do not change unrelated files.**
16. **Do not claim a test passed unless it was executed.** Report exact commands and results.
17. **Do not claim production certification** without external evidence (sandbox acknowledgements, pen-test report, auditor letter).
18. **Human review is required** wherever financial or statutory uncertainty warrants it; build the review path, not an automatic guess.
19. **Preserve the distinction between internal references and statutory identifiers** in every API and UI surface.
20. **Report limitations honestly.** “Not verified” is an acceptable result; an invented success is not.

### 3.1 TypeScript and test baseline protection

Before a task: run `npx tsc --noEmit`, record the result, and run the focused tests for the touched area. After a task: rerun the same checks. If a pre-existing failure exists, document it and do not attribute it to the task. Do not introduce `any`, `@ts-ignore` or broad suppressions to hide defects; `unknown` plus validation at boundaries is the preferred pattern.

### 3.2 Evidence standard for “done”

A prompt is complete only when:

- the implementation exists and is reachable by a user or caller;
- the required tests exist and were executed;
- acceptance criteria are checked one by one;
- the evidence report lists files, migrations, commands and results;
- remaining limitations and external dependencies are explicit.

A merged mock is not completion for a prompt that requires external certification.

---

## 4. Domain map

| # | Domain | File | Prompts | P0 | P1 | P2 | P3 |
|---|---|---|---:|---:|---:|---:|---:|
| 1 | Product Architecture and Positioning | [01-PRODUCT-ARCHITECTURE.md](01-PRODUCT-ARCHITECTURE.md) | 10 | 5 | 3 | 2 | 0 |
| 2 | GST Compliance and Filing | [02-GST-COMPLIANCE.md](02-GST-COMPLIANCE.md) | 10 | 6 | 4 | 0 | 0 |
| 3 | E-Invoicing and IRP | [03-EINVOICING-IRP.md](03-EINVOICING-IRP.md) | 10 | 7 | 3 | 0 | 0 |
| 4 | DSC and Digital Signatures | [04-DSC-SIGNING.md](04-DSC-SIGNING.md) | 10 | 6 | 4 | 0 | 0 |
| 5 | Payroll, TDS and Tax | [05-PAYROLL-TDS.md](05-PAYROLL-TDS.md) | 10 | 0 | 7 | 3 | 0 |
| 6 | Accounting and Financial Management | [06-ACCOUNTING.md](06-ACCOUNTING.md) | 10 | 1 | 5 | 4 | 0 |
| 7 | Tally Migration and Data Import | [07-TALLY-MIGRATION.md](07-TALLY-MIGRATION.md) | 10 | 3 | 7 | 0 | 0 |
| 8 | Document Ingestion, OCR and AI | [08-OCR-AND-AI.md](08-OCR-AND-AI.md) | 10 | 1 | 7 | 2 | 0 |
| 9 | Mobile Application | [09-MOBILE.md](09-MOBILE.md) | 10 | 0 | 7 | 3 | 0 |
| 10 | Security and Multi-Tenancy | [10-SECURITY-TENANCY.md](10-SECURITY-TENANCY.md) | 10 | 6 | 4 | 0 | 0 |
| 11 | Reliability and Infrastructure | [11-RELIABILITY-INFRASTRUCTURE.md](11-RELIABILITY-INFRASTRUCTURE.md) | 10 | 3 | 6 | 1 | 0 |
| 12 | Testing and Quality Engineering | [12-TESTING-QA.md](12-TESTING-QA.md) | 10 | 4 | 4 | 2 | 0 |
| 13 | Performance and Frontend Engineering | [13-PERFORMANCE-FRONTEND.md](13-PERFORMANCE-FRONTEND.md) | 10 | 0 | 0 | 10 | 0 |
| 14 | UX, Accessibility and Onboarding | [14-UX-ACCESSIBILITY.md](14-UX-ACCESSIBILITY.md) | 10 | 1 | 6 | 3 | 0 |
| 15 | DevOps and Deployment | [15-DEVOPS-DEPLOYMENT.md](15-DEVOPS-DEPLOYMENT.md) | 10 | 3 | 6 | 1 | 0 |
| 16 | Commercial and Billing | [16-COMMERCIAL-BILLING.md](16-COMMERCIAL-BILLING.md) | 10 | 1 | 6 | 3 | 0 |
| 17 | Customer Support and Trust | [17-SUPPORT-TRUST.md](17-SUPPORT-TRUST.md) | 10 | 0 | 6 | 4 | 0 |
| 18 | Integrations and Connector Ecosystem | [18-INTEGRATIONS-ECOSYSTEM.md](18-INTEGRATIONS-ECOSYSTEM.md) | 10 | 1 | 3 | 4 | 2 |
| 19 | Engineering Governance and Maintainability | [19-ENGINEERING-GOVERNANCE.md](19-ENGINEERING-GOVERNANCE.md) | 10 | 1 | 7 | 2 | 0 |
| 20 | Legal, Privacy and Enterprise Readiness | [20-LEGAL-ENTERPRISE.md](20-LEGAL-ENTERPRISE.md) | 10 | 1 | 7 | 2 | 0 |

## 5. Priority model

| Priority | Meaning | Rule of thumb |
|---|---|---|
| **P0** | Critical compliance, security or production blocker | Blocks a regulated sale, a pilot, or safe operation. Must be fixed or explicitly risk-accepted before go-live. |
| **P1** | Core adoption blocker | Blocks mainstream CA-firm use or the wedge’s credibility. |
| **P2** | Performance, scalability or commercial improvement | Valuable after the wedge is trustworthy. |
| **P3** | Long-term ecosystem and polish | Only after P0/P1 are stable. |

**P0 count: 50. P1: 102. P2: 46. P3: 2.**

The P0 count is large because the repository is broad and several “implemented” surfaces are internal-only or mock-backed. Do not interpret “P0” as “do all 50 at once”. Use §7 and `21-EXECUTION-SEQUENCE.md` to sequence them.

---

## 6. Complete prompt index

### Product Architecture and Positioning

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [ARCH-01](01-PRODUCT-ARCHITECTURE.md#arch-01) | Build the machine-readable feature registry and implementation-truth audit | P0 | L | — | 0 | Not started |
| [ARCH-02](01-PRODUCT-ARCHITECTURE.md#arch-02) | Eliminate feature sprawl and freeze non-wedge surface area | P0 | M | ARCH-01 | 1 | Not started |
| [ARCH-03](01-PRODUCT-ARCHITECTURE.md#arch-03) | Make the feature registry a contract: API, schema and CI gate | P0 | M | ARCH-01 | 1 | Not started |
| [ARCH-04](01-PRODUCT-ARCHITECTURE.md#arch-04) | Label every compliance surface Live, Beta, Simulation or Internal | P0 | M | ARCH-01, ARCH-03 | 1 | Not started |
| [ARCH-05](01-PRODUCT-ARCHITECTURE.md#arch-05) | Define bounded contexts and enforce module boundaries | P1 | L | ARCH-01 | 2 | Not started |
| [ARCH-06](01-PRODUCT-ARCHITECTURE.md#arch-06) | Consolidate duplicate GST reconciliation paths behind one service | P1 | L | ARCH-05 | 2 | Not started |
| [ARCH-07](01-PRODUCT-ARCHITECTURE.md#arch-07) | Clean API and service boundaries; version the public contract | P1 | L | ARCH-05 | 2 | Not started |
| [ARCH-08](01-PRODUCT-ARCHITECTURE.md#arch-08) | Establish feature lifecycle, deprecation and flag-expiry framework | P2 | M | ARCH-01, ARCH-03 | 3 | Not started |
| [ARCH-09](01-PRODUCT-ARCHITECTURE.md#arch-09) | Adopt a compliance-first evidence envelope across GST, IRP, DSC and filing | P0 | L | ARCH-04 | 2 | Not started |
| [ARCH-10](01-PRODUCT-ARCHITECTURE.md#arch-10) | Institute architecture governance: ADRs, ownership and fitness functions | P2 | M | ARCH-05, ARCH-09 | 3 | Not started |

### GST Compliance and Filing

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [GST-01](02-GST-COMPLIANCE.md#gst-01) | Deepen the GSTR-2A/2B vs books reconciliation engine | P0 | XL | — | 1 | Not started |
| [GST-02](02-GST-COMPLIANCE.md#gst-02) | Complete the GSTR-1 prepare→validate→approve→file→acknowledge workflow | P0 | XL | GST-01, GST-04 | 2 | Not started |
| [GST-03](02-GST-COMPLIANCE.md#gst-03) | Complete the GSTR-3B workflow with liability, ITC and offset logic | P0 | XL | GST-01, GST-02 | 2 | Not started |
| [GST-04](02-GST-COMPLIANCE.md#gst-04) | Harden the GSTN gateway integration and credential lifecycle | P0 | L | — | 1 | Not started |
| [GST-05](02-GST-COMPLIANCE.md#gst-05) | Build the filing conformance and certification harness | P0 | L | GST-02, GST-03, GST-04 | 2 | Not started |
| [GST-06](02-GST-COMPLIANCE.md#gst-06) | Implement acknowledgement, ARN and proof-bundle management | P0 | M | GST-02, ARCH-09 | 2 | Not started |
| [GST-07](02-GST-COMPLIANCE.md#gst-07) | Add filing retry, recovery and duplicate-prevention controls | P1 | L | GST-04, GST-06 | 3 | Not started |
| [GST-08](02-GST-COMPLIANCE.md#gst-08) | Detect and explain GST discrepancies across 2A/2B, books, GSTR-1 and 3B | P1 | L | GST-01, GST-03 | 3 | Not started |
| [GST-09](02-GST-COMPLIANCE.md#gst-09) | Generate an auditor-ready GST evidence pack | P1 | M | GST-06, GST-08, ARCH-09 | 3 | Not started |
| [GST-10](02-GST-COMPLIANCE.md#gst-10) | Build the GST compliance monitoring dashboard | P1 | M | GST-02, GST-03, GST-08 | 3 | Not started |

### E-Invoicing and IRP

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [EINV-01](03-EINVOICING-IRP.md#einv-01) | Implement the real IRP submission adapter behind an explicit mode switch | P0 | XL | GST-04 | 1 | Not started |
| [EINV-02](03-EINVOICING-IRP.md#einv-02) | Build IRP sandbox onboarding and credential lifecycle management | P0 | M | EINV-01 | 2 | Not started |
| [EINV-03](03-EINVOICING-IRP.md#einv-03) | Generate and validate IRN responses with portal-grade field checks | P0 | L | EINV-01 | 2 | Not started |
| [EINV-04](03-EINVOICING-IRP.md#einv-04) | Verify the IRP signed QR code rather than trusting a string | P0 | M | EINV-03 | 2 | Not started |
| [EINV-05](03-EINVOICING-IRP.md#einv-05) | Enforce invoice idempotency and duplicate-IRN prevention | P0 | M | EINV-01, EINV-03 | 2 | Not started |
| [EINV-06](03-EINVOICING-IRP.md#einv-06) | Implement cancellation, credit-note linkage and amendment handling | P1 | L | EINV-03, EINV-05 | 3 | Not started |
| [EINV-07](03-EINVOICING-IRP.md#einv-07) | Classify IRP errors and apply safe retry policies | P1 | M | EINV-01, EINV-05 | 3 | Not started |
| [EINV-08](03-EINVOICING-IRP.md#einv-08) | Prove production readiness with conformance, canary and kill switch | P0 | L | EINV-01…07 | 3 | Not started |
| [EINV-09](03-EINVOICING-IRP.md#einv-09) | Persist an auditable e-invoice evidence record | P1 | M | ARCH-09, EINV-03, EINV-04 | 3 | Not started |
| [EINV-10](03-EINVOICING-IRP.md#einv-10) | Make e-invoice status unambiguous in API and UI | P0 | M | ARCH-04, EINV-01 | 2 | Not started |

### DSC and Digital Signatures

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [DSC-01](04-DSC-SIGNING.md#dsc-01) | Formalise the DSC provider abstraction and remove provider-specific logic from workflows | P0 | L | ARCH-04 | 1 | Not started |
| [DSC-02](04-DSC-SIGNING.md#dsc-02) | Validate the full certificate chain and statutory key usage | P0 | M | DSC-01 | 2 | Not started |
| [DSC-03](04-DSC-SIGNING.md#dsc-03) | Implement CRL revocation checking with caching and fail-closed behaviour | P0 | M | DSC-02 | 2 | Not started |
| [DSC-04](04-DSC-SIGNING.md#dsc-04) | Add OCSP checking as the preferred revocation mechanism with CRL fallback | P0 | M | DSC-03 | 2 | Not started |
| [DSC-05](04-DSC-SIGNING.md#dsc-05) | Prohibit mock signing in production and make simulation impossible to mistake | P0 | S | — | 0 | Not started |
| [DSC-06](04-DSC-SIGNING.md#dsc-06) | Monitor certificate expiry and drive a renewal workflow | P1 | M | DSC-02 | 3 | Not started |
| [DSC-07](04-DSC-SIGNING.md#dsc-07) | Migrate signing evidence from free-text JSON to structured, queryable records | P0 | M | ARCH-09, DSC-01 | 2 | Not started |
| [DSC-08](04-DSC-SIGNING.md#dsc-08) | Verify signatures independently, including PDF integrity | P1 | L | DSC-01, DSC-02 | 3 | Not started |
| [DSC-09](04-DSC-SIGNING.md#dsc-09) | Add trusted timestamping and fingerprint lifecycle management | P1 | M | DSC-08 | 3 | Not started |
| [DSC-10](04-DSC-SIGNING.md#dsc-10) | Build DSC audit export and independent verification | P1 | M | DSC-07, DSC-08, ARCH-09 | 3 | Not started |

### Payroll, TDS and Tax

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [PAY-01](05-PAYROLL-TDS.md#pay-01) | Harden the payroll calculation engine with versioned statutory rules | P1 | L | — | 2 | Not started |
| [PAY-02](05-PAYROLL-TDS.md#pay-02) | Implement Form 16 Part A with quarterly TDS and challan evidence | P1 | L | PAY-01, PAY-04 | 3 | Not started |
| [PAY-03](05-PAYROLL-TDS.md#pay-03) | Complete Form 16 Part B: exemptions, Chapter VI-A and rebate | P1 | L | PAY-01 | 3 | Not started |
| [PAY-04](05-PAYROLL-TDS.md#pay-04) | Build a dedicated Form 24Q return workflow with FVU-compatible output | P1 | L | PAY-01, PAY-02 | 3 | Not started |
| [PAY-05](05-PAYROLL-TDS.md#pay-05) | Build the Form 26Q return workflow for non-salary TDS | P1 | L | PAY-04 | 3 | Not started |
| [PAY-06](05-PAYROLL-TDS.md#pay-06) | Build the Form 27Q workflow for payments to non-residents | P2 | L | PAY-05 | 4 | Not started |
| [PAY-07](05-PAYROLL-TDS.md#pay-07) | Implement EPF and ESI statutory files, challans and reconciliation | P1 | L | PAY-01 | 3 | Not started |
| [PAY-08](05-PAYROLL-TDS.md#pay-08) | Model state-wise professional tax with effective dates | P2 | M | PAY-01 | 4 | Not started |
| [PAY-09](05-PAYROLL-TDS.md#pay-09) | Support arrears, bonus, gratuity and full-and-final settlement | P2 | L | PAY-01 | 4 | Not started |
| [PAY-10](05-PAYROLL-TDS.md#pay-10) | Reconcile payroll, TDS, challans and statutory returns end to end | P1 | M | PAY-01…07 | 4 | Not started |

### Accounting and Financial Management

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [ACC-01](06-ACCOUNTING.md#acc-01) | Build multi-currency accounting with revaluation and realised/unrealised FX | P1 | XL | ACC-02 | 3 | Not started |
| [ACC-02](06-ACCOUNTING.md#acc-02) | Integrate an exchange-rate provider with caching, fallback and audit | P2 | M | — | 3 | Not started |
| [ACC-03](06-ACCOUNTING.md#acc-03) | Implement bank feed ingestion with consent and statement provenance | P2 | L | ACC-04 | 4 | Not started |
| [ACC-04](06-ACCOUNTING.md#acc-04) | Build explainable automatic bank reconciliation | P2 | L | ACC-03 | 4 | Not started |
| [ACC-05](06-ACCOUNTING.md#acc-05) | Enforce ledger integrity invariants at the database and service layer | P0 | L | — | 1 | Not started |
| [ACC-06](06-ACCOUNTING.md#acc-06) | Validate trial balance and map it to financial statements | P1 | M | ACC-05 | 2 | Not started |
| [ACC-07](06-ACCOUNTING.md#acc-07) | Generate Schedule III financial statements with notes and comparatives | P1 | XL | ACC-06 | 3 | Not started |
| [ACC-08](06-ACCOUNTING.md#acc-08) | Implement multi-entity consolidation with eliminations | P2 | XL | ACC-07 | 4 | Not started |
| [ACC-09](06-ACCOUNTING.md#acc-09) | Enforce accounting period controls and closing entries | P1 | M | ACC-05 | 2 | Not started |
| [ACC-10](06-ACCOUNTING.md#acc-10) | Produce a financial audit evidence pack with source traceability | P1 | M | ACC-05, ACC-07, ARCH-09 | 3 | Not started |

### Tally Migration and Data Import

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [TAL-01](07-TALLY-MIGRATION.md#tal-01) | Harden the Tally XML parser against real-world exports | P0 | L | — | 1 | Not started |
| [TAL-02](07-TALLY-MIGRATION.md#tal-02) | Make ledger mapping deterministic, reviewable and reversible | P1 | M | TAL-01 | 2 | Not started |
| [TAL-03](07-TALLY-MIGRATION.md#tal-03) | Map every Tally voucher type and tax ledger correctly | P1 | L | TAL-01, TAL-02 | 2 | Not started |
| [TAL-04](07-TALLY-MIGRATION.md#tal-04) | Support multi-year historical migration with incremental re-import | P1 | L | TAL-03 | 3 | Not started |
| [TAL-05](07-TALLY-MIGRATION.md#tal-05) | Validate opening balances before any voucher import | P1 | M | TAL-02 | 2 | Not started |
| [TAL-06](07-TALLY-MIGRATION.md#tal-06) | Prove trial-balance reconciliation from source to destination | P1 | M | TAL-03, TAL-05 | 3 | Not started |
| [TAL-07](07-TALLY-MIGRATION.md#tal-07) | Build a migration preview and dry-run workspace | P1 | M | TAL-01…06 | 3 | Not started |
| [TAL-08](07-TALLY-MIGRATION.md#tal-08) | Make migration atomic with a tested rollback path | P0 | L | TAL-01 | 1 | Not started |
| [TAL-09](07-TALLY-MIGRATION.md#tal-09) | Build actionable migration error reporting and resume | P1 | M | TAL-01, TAL-08 | 3 | Not started |
| [TAL-10](07-TALLY-MIGRATION.md#tal-10) | Certify end-to-end Tally migration on real firm data | P0 | L | TAL-01…09 | 4 | Not started |

### Document Ingestion, OCR and AI

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [OCR-01](08-OCR-AND-AI.md#ocr-01) | Add an opt-in server OCR pipeline behind a vendor-neutral adapter | P1 | L | OCR-09 | 3 | Not started |
| [OCR-02](08-OCR-AND-AI.md#ocr-02) | Extract invoice header fields from images with measurable accuracy | P1 | L | OCR-01 | 3 | Not started |
| [OCR-03](08-OCR-AND-AI.md#ocr-03) | Validate GSTIN structurally and against the portal where permitted | P1 | M | OCR-02 | 3 | Not started |
| [OCR-04](08-OCR-AND-AI.md#ocr-04) | Identify vendors and reconcile them to master data | P2 | M | OCR-02 | 4 | Not started |
| [OCR-05](08-OCR-AND-AI.md#ocr-05) | Extract line items and allocate tax correctly | P1 | L | OCR-02 | 3 | Not started |
| [OCR-06](08-OCR-AND-AI.md#ocr-06) | Calibrate confidence scoring and thresholds per field | P1 | M | OCR-02, OCR-03 | 3 | Not started |
| [OCR-07](08-OCR-AND-AI.md#ocr-07) | Build the human review queue for low-confidence drafts | P1 | M | OCR-06 | 3 | Not started |
| [OCR-08](08-OCR-AND-AI.md#ocr-08) | Detect duplicate documents and duplicate invoices | P2 | M | OCR-02 | 4 | Not started |
| [OCR-09](08-OCR-AND-AI.md#ocr-09) | Make AI/OCR data processing private, consented and documented | P0 | M | — | 1 | Not started |
| [OCR-10](08-OCR-AND-AI.md#ocr-10) | Benchmark OCR and extraction accuracy on a labelled corpus | P1 | M | OCR-02, OCR-05, OCR-06 | 4 | Not started |

### Mobile Application

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [MOB-01](09-MOBILE.md#mob-01) | Create the Expo application architecture and shared contract | P1 | L | — | 3 | Not started |
| [MOB-02](09-MOBILE.md#mob-02) | Implement authentication and secure mobile sessions | P1 | L | MOB-01 | 3 | Not started |
| [MOB-03](09-MOBILE.md#mob-03) | Build camera-based invoice capture with quality guidance | P1 | L | MOB-01 | 3 | Not started |
| [MOB-04](09-MOBILE.md#mob-04) | Run OCR on-device and submit only extracted text by default | P1 | L | MOB-03 | 3 | Not started |
| [MOB-05](09-MOBILE.md#mob-05) | Build an offline-first capture queue with idempotent submission | P1 | L | MOB-04 | 3 | Not started |
| [MOB-06](09-MOBILE.md#mob-06) | Implement reliable background synchronization | P1 | M | MOB-05 | 4 | Not started |
| [MOB-07](09-MOBILE.md#mob-07) | Resolve sync conflicts without losing data | P2 | M | MOB-05, MOB-06 | 4 | Not started |
| [MOB-08](09-MOBILE.md#mob-08) | Harden device security and data-at-rest protection | P1 | M | MOB-02, MOB-05 | 4 | Not started |
| [MOB-09](09-MOBILE.md#mob-09) | Add privacy-respecting crash reporting and product analytics | P2 | M | MOB-01 | 4 | Not started |
| [MOB-10](09-MOBILE.md#mob-10) | Automate mobile release, signing and staged rollout | P2 | M | MOB-01…09 | 4 | Not started |

### Security and Multi-Tenancy

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [SEC-01](10-SECURITY-TENANCY.md#sec-01) | Prove database-level RLS enforcement with a non-owner role | P0 | L | — | 0 | Not started |
| [SEC-02](10-SECURITY-TENANCY.md#sec-02) | Validate the non-owner database role continuously | P0 | M | SEC-01 | 1 | Not started |
| [SEC-03](10-SECURITY-TENANCY.md#sec-03) | Build a cross-tenant isolation test matrix for the top routes | P0 | L | SEC-01 | 2 | Not started |
| [SEC-04](10-SECURITY-TENANCY.md#sec-04) | Consolidate authorization into a testable policy layer | P1 | L | SEC-03 | 2 | Not started |
| [SEC-05](10-SECURITY-TENANCY.md#sec-05) | Define and enforce the organization/firm permission matrix | P1 | M | SEC-04 | 3 | Not started |
| [SEC-06](10-SECURITY-TENANCY.md#sec-06) | Conduct and remediate an API security audit | P0 | L | SEC-03, SEC-04 | 2 | Not started |
| [SEC-07](10-SECURITY-TENANCY.md#sec-07) | Centralise secrets management and eliminate secret sprawl | P0 | M | — | 1 | Not started |
| [SEC-08](10-SECURITY-TENANCY.md#sec-08) | Define encryption and key-management standards | P1 | L | SEC-07 | 3 | Not started |
| [SEC-09](10-SECURITY-TENANCY.md#sec-09) | Monitor security events and wire actionable alerts | P1 | M | SEC-04, SEC-06 | 3 | Not started |
| [SEC-10](10-SECURITY-TENANCY.md#sec-10) | Run a third-party penetration test and close all highs | P0 | L | SEC-03, SEC-06 | 4 | Not started |

### Reliability and Infrastructure

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [REL-01](11-RELIABILITY-INFRASTRUCTURE.md#rel-01) | Define SLOs, SLIs and error budgets for the compliance journeys | P1 | M | REL-03 | 1 | Not started |
| [REL-02](11-RELIABILITY-INFRASTRUCTURE.md#rel-02) | Instrument the application with OpenTelemetry traces | P1 | L | — | 1 | Not started |
| [REL-03](11-RELIABILITY-INFRASTRUCTURE.md#rel-03) | Standardise structured logging with correlation and redaction | P1 | M | — | 1 | Not started |
| [REL-04](11-RELIABILITY-INFRASTRUCTURE.md#rel-04) | Build RED/USE metrics and operational dashboards | P1 | M | REL-02, REL-03 | 2 | Not started |
| [REL-05](11-RELIABILITY-INFRASTRUCTURE.md#rel-05) | Implement alerting, on-call routing and error-budget policy | P1 | M | REL-01, REL-04 | 2 | Not started |
| [REL-06](11-RELIABILITY-INFRASTRUCTURE.md#rel-06) | Harden PostgreSQL for production workloads | P0 | L | — | 1 | Not started |
| [REL-07](11-RELIABILITY-INFRASTRUCTURE.md#rel-07) | Verify backups including object storage and encryption keys | P0 | M | REL-06 | 2 | Not started |
| [REL-08](11-RELIABILITY-INFRASTRUCTURE.md#rel-08) | Exercise disaster recovery end to end | P0 | L | REL-07 | 3 | Not started |
| [REL-09](11-RELIABILITY-INFRASTRUCTURE.md#rel-09) | Make object storage durable and recoverable | P1 | M | REL-07 | 3 | Not started |
| [REL-10](11-RELIABILITY-INFRASTRUCTURE.md#rel-10) | Plan capacity and prove it with load tests | P2 | M | REL-04, REL-06 | 4 | Not started |

### Testing and Quality Engineering

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [QA-01](12-TESTING-QA.md#qa-01) | Run the full suite against real PostgreSQL in CI | P0 | L | — | 0 | Not started |
| [QA-02](12-TESTING-QA.md#qa-02) | Introduce a coverage ratchet with meaningful scopes | P1 | M | QA-01 | 1 | Not started |
| [QA-03](12-TESTING-QA.md#qa-03) | Add API contract tests for the compliance surface | P1 | L | QA-01 | 2 | Not started |
| [QA-04](12-TESTING-QA.md#qa-04) | Build an integration harness for DB, storage, queue and portal stubs | P1 | L | QA-01 | 2 | Not started |
| [QA-05](12-TESTING-QA.md#qa-05) | Automate the eight critical end-to-end journeys | P0 | L | QA-04 | 2 | Not started |
| [QA-06](12-TESTING-QA.md#qa-06) | Build a cross-tenant regression suite as a release gate | P0 | M | SEC-03, QA-04 | 2 | Not started |
| [QA-07](12-TESTING-QA.md#qa-07) | Prove SQLite/PostgreSQL migration parity | P0 | M | QA-01 | 0 | Not started |
| [QA-08](12-TESTING-QA.md#qa-08) | Manage test flakiness with quarantine and ownership | P2 | M | QA-01, QA-05 | 4 | Not started |
| [QA-09](12-TESTING-QA.md#qa-09) | Add performance regression tests for compliance paths | P2 | M | QA-04, REL-10 | 4 | Not started |
| [QA-10](12-TESTING-QA.md#qa-10) | Define release quality gates with evidence | P1 | M | QA-01…09, SEC-03 | 3 | Not started |

### Performance and Frontend Engineering

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [PERF-01](13-PERFORMANCE-FRONTEND.md#perf-01) | Establish Core Web Vitals baselines and budgets for compliance pages | P2 | M | — | 3 | Not started |
| [PERF-02](13-PERFORMANCE-FRONTEND.md#perf-02) | Reduce first-load JavaScript without breaking features | P2 | L | PERF-01 | 3 | Not started |
| [PERF-03](13-PERFORMANCE-FRONTEND.md#perf-03) | Fix unnecessary React re-renders in data-heavy screens | P2 | M | PERF-06 | 4 | Not started |
| [PERF-04](13-PERFORMANCE-FRONTEND.md#perf-04) | Reduce API latency for the top compliance endpoints | P2 | M | REL-04, PERF-05 | 4 | Not started |
| [PERF-05](13-PERFORMANCE-FRONTEND.md#perf-05) | Optimize database queries and eliminate N+1 patterns | P2 | L | REL-06 | 3 | Not started |
| [PERF-06](13-PERFORMANCE-FRONTEND.md#perf-06) | Make dashboards scale to large books and many widgets | P2 | L | PERF-03, PERF-05 | 4 | Not started |
| [PERF-07](13-PERFORMANCE-FRONTEND.md#perf-07) | Contain the 3D workspace and keep it off compliance paths | P2 | M | PERF-02 | 3 | Not started |
| [PERF-08](13-PERFORMANCE-FRONTEND.md#perf-08) | Design a low-end device and low-bandwidth fallback | P2 | M | PERF-07 | 4 | Not started |
| [PERF-09](13-PERFORMANCE-FRONTEND.md#perf-09) | Control memory and resource usage in server and browser | P2 | M | PERF-04, PERF-06 | 4 | Not started |
| [PERF-10](13-PERFORMANCE-FRONTEND.md#perf-10) | Make performance regression gates part of every release | P2 | M | PERF-01, QA-09 | 4 | Not started |

### UX, Accessibility and Onboarding

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [UX-01](14-UX-ACCESSIBILITY.md#ux-01) | Deliver a measured ten-minute onboarding to first reconciliation | P1 | L | UX-03, UX-04 | 2 | Not started |
| [UX-02](14-UX-ACCESSIBILITY.md#ux-02) | Build guided firm setup with sensible Indian defaults | P1 | M | UX-01 | 3 | Not started |
| [UX-03](14-UX-ACCESSIBILITY.md#ux-03) | Ship a labelled demo workspace with one-click reset | P1 | M | — | 2 | Not started |
| [UX-04](14-UX-ACCESSIBILITY.md#ux-04) | Make the GST first-value journey the product’s front door | P0 | L | UX-01, GST-01, ARCH-04 | 2 | Not started |
| [UX-05](14-UX-ACCESSIBILITY.md#ux-05) | Simplify dashboard information architecture and navigation | P2 | M | ARCH-02, ARCH-04 | 3 | Not started |
| [UX-06](14-UX-ACCESSIBILITY.md#ux-06) | Remediate WCAG 2.2 AA on the compliance journeys | P1 | L | — | 3 | Not started |
| [UX-07](14-UX-ACCESSIBILITY.md#ux-07) | Guarantee keyboard navigation for every critical workflow | P1 | M | UX-06 | 3 | Not started |
| [UX-08](14-UX-ACCESSIBILITY.md#ux-08) | Ensure screen-reader compatibility for tables, charts and status changes | P1 | M | UX-06 | 3 | Not started |
| [UX-09](14-UX-ACCESSIBILITY.md#ux-09) | Make the compliance workspace responsive from 320 px to desktop | P2 | M | UX-05 | 4 | Not started |
| [UX-10](14-UX-ACCESSIBILITY.md#ux-10) | Instrument activation and UX analytics without collecting client data | P2 | M | UX-01, UX-04 | 4 | Not started |

### DevOps and Deployment

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [OPS-01](15-DEVOPS-DEPLOYMENT.md#ops-01) | Define and document a single blessed production architecture | P1 | L | OPS-05 | 1 | Not started |
| [OPS-02](15-DEVOPS-DEPLOYMENT.md#ops-02) | Harden the container image and supply chain | P1 | M | OPS-01 | 2 | Not started |
| [OPS-03](15-DEVOPS-DEPLOYMENT.md#ops-03) | Harden the Helm chart for production | P2 | M | OPS-01 | 3 | Not started |
| [OPS-04](15-DEVOPS-DEPLOYMENT.md#ops-04) | Repair and strengthen CI/CD consistency | P1 | M | QA-01 | 1 | Not started |
| [OPS-05](15-DEVOPS-DEPLOYMENT.md#ops-05) | Enforce environment validation at boot | P0 | M | — | 0 | Not started |
| [OPS-06](15-DEVOPS-DEPLOYMENT.md#ops-06) | Automate database migrations with lock, backup and rollback | P0 | L | REL-06, OPS-05 | 1 | Not started |
| [OPS-07](15-DEVOPS-DEPLOYMENT.md#ops-07) | Make workers and background jobs reliable | P1 | L | REL-05 | 2 | Not started |
| [OPS-08](15-DEVOPS-DEPLOYMENT.md#ops-08) | Validate secrets and configuration in deployment | P0 | M | OPS-05, SEC-07 | 1 | Not started |
| [OPS-09](15-DEVOPS-DEPLOYMENT.md#ops-09) | Define release, rollback and roll-forward strategy | P1 | M | OPS-04, OPS-06 | 2 | Not started |
| [OPS-10](15-DEVOPS-DEPLOYMENT.md#ops-10) | Automate production preflight and go-live evidence | P1 | M | OPS-05, OPS-08, REL-07 | 2 | Not started |

### Commercial and Billing

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [BIL-01](16-COMMERCIAL-BILLING.md#bil-01) | Make pricing and packaging configuration-driven | P1 | M | ARCH-03 | 2 | Not started |
| [BIL-02](16-COMMERCIAL-BILLING.md#bil-02) | Harden subscription lifecycle and plan changes | P1 | L | BIL-01 | 2 | Not started |
| [BIL-03](16-COMMERCIAL-BILLING.md#bil-03) | Harden Razorpay checkout and webhook processing | P0 | M | — | 1 | Not started |
| [BIL-04](16-COMMERCIAL-BILLING.md#bil-04) | Implement dunning, retries and graceful downgrade | P1 | M | BIL-03 | 3 | Not started |
| [BIL-05](16-COMMERCIAL-BILLING.md#bil-05) | Generate GST-compliant subscription invoices and receipts | P1 | M | BIL-01, BIL-03 | 3 | Not started |
| [BIL-06](16-COMMERCIAL-BILLING.md#bil-06) | Enforce plan limits and entitlements server-side | P1 | L | BIL-01, BIL-02 | 2 | Not started |
| [BIL-07](16-COMMERCIAL-BILLING.md#bil-07) | Support usage-based billing for filings and clients | P2 | L | BIL-06 | 4 | Not started |
| [BIL-08](16-COMMERCIAL-BILLING.md#bil-08) | Implement partner commissions and payouts | P2 | M | BIL-03 | 4 | Not started |
| [BIL-09](16-COMMERCIAL-BILLING.md#bil-09) | Build revenue analytics: MRR, churn, expansion and collections | P2 | M | BIL-02, BIL-05 | 4 | Not started |
| [BIL-10](16-COMMERCIAL-BILLING.md#bil-10) | Test the full subscription lifecycle end to end | P1 | M | BIL-02…07 | 4 | Not started |

### Customer Support and Trust

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [SUP-01](17-SUPPORT-TRUST.md#sup-01) | Implement support ticket management with tenant context | P2 | L | SEC-04 | 4 | Not started |
| [SUP-02](17-SUPPORT-TRUST.md#sup-02) | Publish a searchable knowledge base for the compliance workflows | P2 | M | SUP-01 | 4 | Not started |
| [SUP-03](17-SUPPORT-TRUST.md#sup-03) | Build incident communication and postmortem discipline | P1 | M | REL-05, SUP-04 | 3 | Not started |
| [SUP-04](17-SUPPORT-TRUST.md#sup-04) | Launch a public status page with component health | P1 | M | REL-04, SUP-03 | 3 | Not started |
| [SUP-05](17-SUPPORT-TRUST.md#sup-05) | Track support SLAs and first-response performance | P2 | M | SUP-01 | 4 | Not started |
| [SUP-06](17-SUPPORT-TRUST.md#sup-06) | Collect customer feedback and close the loop | P2 | M | SUP-01 | 4 | Not started |
| [SUP-07](17-SUPPORT-TRUST.md#sup-07) | Package audit evidence for customers and auditors | P1 | M | ARCH-09, GST-09, DSC-10 | 3 | Not started |
| [SUP-08](17-SUPPORT-TRUST.md#sup-08) | Implement customer data portability and exit | P1 | L | SUP-09 | 3 | Not started |
| [SUP-09](17-SUPPORT-TRUST.md#sup-09) | Implement tenant export, deletion and DPDP erasure | P1 | L | SEC-01, LGL-05 | 3 | Not started |
| [SUP-10](17-SUPPORT-TRUST.md#sup-10) | Build the trust centre and enterprise procurement pack | P1 | M | SEC-10, LGL-07, LGL-08 | 4 | Not started |

### Integrations and Connector Ecosystem

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [INT-01](18-INTEGRATIONS-ECOSYSTEM.md#int-01) | Formalise the integration architecture and connector contract | P2 | L | ARCH-05 | 3 | Not started |
| [INT-02](18-INTEGRATIONS-ECOSYSTEM.md#int-02) | Manage connector credential lifecycle and tenant isolation | P1 | M | SEC-07 | 2 | Not started |
| [INT-03](18-INTEGRATIONS-ECOSYSTEM.md#int-03) | Enforce per-connector rate limits and quotas | P1 | M | INT-01 | 3 | Not started |
| [INT-04](18-INTEGRATIONS-ECOSYSTEM.md#int-04) | Add retries, idempotency and circuit breakers to sync | P1 | M | INT-01, INT-03 | 3 | Not started |
| [INT-05](18-INTEGRATIONS-ECOSYSTEM.md#int-05) | Verify inbound webhooks and prevent replay | P0 | M | — | 1 | Not started |
| [INT-06](18-INTEGRATIONS-ECOSYSTEM.md#int-06) | Instrument connector runs for observability | P2 | M | REL-02, INT-04 | 4 | Not started |
| [INT-07](18-INTEGRATIONS-ECOSYSTEM.md#int-07) | Build integration health monitoring and customer-visible status | P2 | M | INT-06 | 4 | Not started |
| [INT-08](18-INTEGRATIONS-ECOSYSTEM.md#int-08) | Design a narrow, versioned plugin SDK | P3 | L | INT-01, INT-09 | 4 | Not started |
| [INT-09](18-INTEGRATIONS-ECOSYSTEM.md#int-09) | Sandbox plugins and enforce permissions | P3 | L | INT-08, SEC-04 | 4 | Not started |
| [INT-10](18-INTEGRATIONS-ECOSYSTEM.md#int-10) | Certify connectors with a conformance and regression suite | P2 | M | INT-01…05 | 4 | Not started |

### Engineering Governance and Maintainability

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [GOV-01](19-ENGINEERING-GOVERNANCE.md#gov-01) | Map the codebase architecture and ownership | P1 | L | ARCH-01, ARCH-05 | 2 | Not started |
| [GOV-02](19-ENGINEERING-GOVERNANCE.md#gov-02) | Build and burn down a technical-debt inventory | P1 | M | GOV-01 | 2 | Not started |
| [GOV-03](19-ENGINEERING-GOVERNANCE.md#gov-03) | Ratchet TypeScript strictness and remove unsafe escapes | P1 | L | — | 2 | Not started |
| [GOV-04](19-ENGINEERING-GOVERNANCE.md#gov-04) | Improve Prisma schema quality and model governance | P1 | L | — | 2 | Not started |
| [GOV-05](19-ENGINEERING-GOVERNANCE.md#gov-05) | Audit dialect-specific behaviour across SQLite and PostgreSQL | P0 | L | QA-07, GOV-04 | 2 | Not started |
| [GOV-06](19-ENGINEERING-GOVERNANCE.md#gov-06) | Govern dependencies, licenses and supply chain | P1 | M | — | 2 | Not started |
| [GOV-07](19-ENGINEERING-GOVERNANCE.md#gov-07) | Enforce module boundaries in CI with an exception budget | P1 | M | ARCH-05 | 3 | Not started |
| [GOV-08](19-ENGINEERING-GOVERNANCE.md#gov-08) | Standardise error handling and API failure semantics | P1 | L | ARCH-07 | 2 | Not started |
| [GOV-09](19-ENGINEERING-GOVERNANCE.md#gov-09) | Build engineering documentation that stays true | P2 | M | GOV-01 | 3 | Not started |
| [GOV-10](19-ENGINEERING-GOVERNANCE.md#gov-10) | Automate technical-debt tracking and trend reporting | P2 | M | GOV-02, GOV-03, GOV-07 | 4 | Not started |

### Legal, Privacy and Enterprise Readiness

| ID | Task | Pri | CX | Depends on | Wave | Status |
|---|---|---|---|---|---:|---|
| [LGL-01](20-LEGAL-ENTERPRISE.md#lgl-01) | Perform a DPDP Act 2023 compliance gap assessment | P0 | L | LGL-02 | 1 | Not started |
| [LGL-02](20-LEGAL-ENTERPRISE.md#lgl-02) | Build the data inventory and classification register | P1 | M | — | 1 | Not started |
| [LGL-03](20-LEGAL-ENTERPRISE.md#lgl-03) | Implement and enforce data retention and disposal | P1 | M | LGL-02 | 2 | Not started |
| [LGL-04](20-LEGAL-ENTERPRISE.md#lgl-04) | Make consent management specific, revocable and auditable | P1 | M | LGL-01 | 2 | Not started |
| [LGL-05](20-LEGAL-ENTERPRISE.md#lgl-05) | Implement data-subject request workflows end to end | P1 | L | LGL-02, LGL-04 | 3 | Not started |
| [LGL-06](20-LEGAL-ENTERPRISE.md#lgl-06) | Maintain a subprocessor and third-party inventory | P1 | M | LGL-02 | 2 | Not started |
| [LGL-07](20-LEGAL-ENTERPRISE.md#lgl-07) | Assemble a verifiable security evidence package | P1 | M | SEC-09, REL-07, LGL-06 | 3 | Not started |
| [LGL-08](20-LEGAL-ENTERPRISE.md#lgl-08) | Start SOC 2 Type I readiness with real control ownership | P1 | XL | LGL-07, SEC-09, REL-01 | 4 | Not started |
| [LGL-09](20-LEGAL-ENTERPRISE.md#lgl-09) | Assess ISO 27001 readiness and align with SOC 2 | P2 | L | LGL-08 | 4 | Not started |
| [LGL-10](20-LEGAL-ENTERPRISE.md#lgl-10) | Prepare for enterprise procurement and vendor due diligence | P2 | M | LGL-06, LGL-07, SUP-10 | 4 | Not started |

## 7. P0 shortlist

The first P0 tranche is chosen to establish **truth, tenant safety and a non-fabricated compliance baseline** before deepening features.

### 7.1 Launch-blocking tranche (must precede any pilot)

| Order | Prompt | Why now |
|---|---|---|
| 1 | **ARCH-01** | Without a feature registry, every other claim is unverifiable. |
| 2 | **ARCH-03** | Makes the registry enforceable in CI and queryable. |
| 3 | **ARCH-04** | Removes the risk of showing a simulation as a statutory result. |
| 4 | **SEC-01** | Proves RLS binds with a non-owner role. |
| 5 | **SEC-02** | Prevents a deployment from silently using the owner role. |
| 6 | **OPS-05** | Fails fast on missing/contradictory configuration. |
| 7 | **QA-01** | Runs the real suite on PostgreSQL, not a skipped subset. |
| 8 | **QA-07** | Proves SQLite/PostgreSQL migration parity. |
| 9 | **DSC-05** | Prohibits mock statutory signing in production. |
| 10 | **GST-04** | Ensures the filing gateway fails closed and classifies errors. |
| 11 | **EINV-01** | Adds the real IRP adapter behind an explicit mode switch. |
| 12 | **ACC-05** | Enforces ledger integrity invariants. |

### 7.2 Compliance-depth tranche (pilot-ready)

**GST-01, GST-02, GST-03, GST-05, GST-06, EINV-02, EINV-03, EINV-04, EINV-05, EINV-08, EINV-10, DSC-01, DSC-02, DSC-03, DSC-04, DSC-07, TAL-01, TAL-08, TAL-10, OCR-09, SEC-03, SEC-06, SEC-07, SEC-10, REL-06, REL-07, REL-08, QA-05, QA-06, UX-04, OPS-06, OPS-08, BIL-03, INT-05, GOV-05, LGL-01, ARCH-02, ARCH-09.**

### 7.3 What must not be called complete from local mocks

- Any GSTN/IRP filing or IRN generation (needs sandbox acknowledgements).
- DSC signing or verification against a real certificate chain (needs a provider and CA material).
- CRL/OCSP revocation (needs live CA endpoints).
- EPFO/ESIC/RPU/FVU acceptance (needs official validators/portals).
- SOC 2 / ISO 27001 (needs an accredited audit).
- Pen-test remediation (needs a third-party report and retest).
- Bank feed / OCR / AI vendor integrations (need contracts and consent).

---

## 8. Execution waves at a glance

The full dependency graph, parallel tracks, gates and credential list are in `21-EXECUTION-SEQUENCE.md`.

| Wave | Theme | Representative prompts |
|---|---|---|
| **0** | Truth and safety | ARCH-01, SEC-01, DSC-05, OPS-05, QA-01, QA-07 |
| **1** | Non-negotiable controls | GST-04, EINV-01, DSC-01, ACC-05, TAL-08, SEC-02, SEC-07, REL-06 |
| **2** | Compliance workflow depth | GST-02/03/05/06, EINV-02/03/04/05/10, DSC-02/03/04/07, TAL-02/03/05, SEC-03/04/06, ARCH-06/07/09 |
| **3** | Evidence, operations and adoption | Filing certification, audit packs, payroll returns, observability, onboarding, migration wizard |
| **4** | Ecosystem, commercial and certification | Mobile, plugins, usage billing, SOC 2 readiness, enterprise procurement |

Waves are dependency-based, not calendar-based. A wave can start only when its prerequisites’ **acceptance criteria** are met, not merely when their code is merged.

---

## 9. External dependencies and credentials

| Dependency | Needed by | What it unlocks | Without it |
|---|---|---|---|
| GSTN/NIC sandbox + GSP/ASP credentials | GST-02…06, EINV-01…08, OPS-10 | Live/sandbox filing and IRN evidence | Offline conformance only; no certification |
| IRP public key / signed-QR material | EINV-04 | QR verification | Mark QR `unverified`; never show verified |
| DSC provider (eMudhra/NCrypted or equivalent) + test certificate | DSC-01…10, GST-04 | Real signing, verification, revocation | Mock only; production must fail closed |
| CA CRL/OCSP endpoints | DSC-03, DSC-04 | Revocation proof | Fail closed in production |
| RFC 3161 TSA | DSC-09 | Trusted timestamps | Record timestamp unavailable |
| EPFO/ESIC portals, NSDL RPU/FVU | PAY-04…07 | Statutory payroll acceptance | Prepared-not-filed only |
| Exchange-rate API | ACC-02 | Automatic FX rates | Manual rates with audit |
| OCR/AI vendor + DPA | OCR-01…10 | Scanned-document ingestion | Device OCR text only; scanned PDFs refused |
| Bank feed aggregator | ACC-03 | Live bank data | CSV import only |
| Razorpay production keys | BIL-03…05, BIL-10 | Payments, invoices, refunds | Manual rail only |
| Email/SMS provider | SUP-03, SUP-05 | Incident/support notices | Outbox only; deliverability unproven |
| KMS/secret manager | SEC-07, SEC-08, REL-07 | Envelope encryption, key recovery | Env secrets; key recovery unproven |
| Pen-test vendor | SEC-10 | Independent assurance | No enterprise-grade security evidence |
| SOC 2 / ISO auditors | LGL-08, LGL-09 | Certifications | Readiness only; never claim certified |
| 3 anonymised Tally datasets + firm sign-off | TAL-10 | Migration certification | Parser tests only; wedge unproven |
| 200 anonymised invoices | OCR-10 | Accuracy benchmark | No defensible OCR claim |
| 5–10 design-partner firms | UX-01, UX-04, TAL-10, LGL-10 | Real-world validation, NPS, pricing | Internal assumptions only |

---

## 10. Quality-control verification

The library is checked mechanically after generation:

| Check | Result |
|---|---|
| Domain files present | **20 / 20** |
| Prompts per domain | **10 / 10 in every file** |
| Total prompts | **200** |
| Duplicate prompt IDs | **0** |
| Every prompt has sections A–G | **200 / 200** |
| Every prompt has priority/complexity/dependencies/external/wave | **200 / 200** |
| Master index rows | **200** |
| Acceptance tracker rows | **200** |
| Completion marked without evidence | **0** |

Commands and exact output are recorded in §12.

---

## 11. Completion status and maintenance

All prompts are **Not started**. Update status only in `22-ACCEPTANCE-TRACKER.md` and mirror it in §6 when a prompt’s acceptance criteria are actually met and the evidence report exists.

Allowed status values:

- `Not started`
- `In progress`
- `Blocked — external` (credentials/approval)
- `Blocked — dependency`
- `Implemented — tests pending`
- `Complete — verified`
- `Risk accepted` (requires an owner, rationale and review date)

Rules:

1. A prompt cannot move to `Complete — verified` from a mock-only test when its acceptance criteria require external evidence.
2. A status change must include the evidence report location and the verification date.
3. The monthly review re-checks §2.1 facts; if the repository changes, update the baseline before relying on it.
4. If a claim in this library becomes false, change the library — not the claim.

---

## 12. Verification record

```text
$ cd docs/elite-prompt-library
$ # per-file prompt and section counts
01..20: prompts=10 A=10 B=10 C=10 D=10 E=10 F=10 G=10
TOTAL 200 DOMAINS 20
P0 50 P1 102 P2 46 P3 2
DUP_IDS 0
```

```text
$ cd Aero_Tech-main/aerolexa-main
$ set -o pipefail; npx tsc --noEmit > /tmp/ledgerly-tsc.log 2>&1; echo $?
0
```

**Not run / not proven in this exercise:** full Jest suite, Playwright, live filing, IRP sandbox, DSC provider, pen test, SOC 2, real Tally migration, OCR benchmark, production deployment. The prompt library does not claim any of these.

---

## 13. Files in this library

| File | Contents |
|---|---|
| `00-MASTER-INDEX.md` | This file: baseline, rules, all 200 IDs, P0 shortlist, dependencies |
| `01-PRODUCT-ARCHITECTURE.md` | ARCH-01…10 |
| `02-GST-COMPLIANCE.md` | GST-01…10 |
| `03-EINVOICING-IRP.md` | EINV-01…10 |
| `04-DSC-SIGNING.md` | DSC-01…10 |
| `05-PAYROLL-TDS.md` | PAY-01…10 |
| `06-ACCOUNTING.md` | ACC-01…10 |
| `07-TALLY-MIGRATION.md` | TAL-01…10 |
| `08-OCR-AND-AI.md` | OCR-01…10 |
| `09-MOBILE.md` | MOB-01…10 |
| `10-SECURITY-TENANCY.md` | SEC-01…10 |
| `11-RELIABILITY-INFRASTRUCTURE.md` | REL-01…10 |
| `12-TESTING-QA.md` | QA-01…10 |
| `13-PERFORMANCE-FRONTEND.md` | PERF-01…10 |
| `14-UX-ACCESSIBILITY.md` | UX-01…10 |
| `15-DEVOPS-DEPLOYMENT.md` | OPS-01…10 |
| `16-COMMERCIAL-BILLING.md` | BIL-01…10 |
| `17-SUPPORT-TRUST.md` | SUP-01…10 |
| `18-INTEGRATIONS-ECOSYSTEM.md` | INT-01…10 |
| `19-ENGINEERING-GOVERNANCE.md` | GOV-01…10 |
| `20-LEGAL-ENTERPRISE.md` | LGL-01…10 |
| `21-EXECUTION-SEQUENCE.md` | Dependency graph, waves, parallel tracks, gates, credentials |
| `22-ACCEPTANCE-TRACKER.md` | 200-row status and evidence tracker |
