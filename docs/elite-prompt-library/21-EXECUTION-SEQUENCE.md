# Execution Sequence — Dependency Graph, Waves and Gates

**Rule:** a prompt is a dependency only when its **acceptance criteria** are met, not when its code is merged. A wave is a planning boundary, not a calendar promise.

**Current status:** all 200 prompts are `Not started`. This file defines the order in which they should be started, not work already done.

---

## 1. Sequencing principles

1. **Truth before depth.** Establish what is real (ARCH-01/03/04) before deepening a capability.
2. **Safety before features.** Tenant isolation, configuration validation and test infrastructure precede compliance workflows.
3. **One canonical path.** Consolidate duplicate reconciliation/signing/filing logic before adding providers or portals.
4. **Evidence by construction.** Every regulated action writes structured evidence; do not bolt it on afterwards.
5. **Fail closed.** Production must refuse mocks, owner-role RLS and incomplete credentials.
6. **External evidence is a gate, not a task.** Sandbox acknowledgements, pen-test reports and auditor letters cannot be produced by code alone.
7. **Do not parallelize shared invariants.** Two teams must not independently redefine money, tenancy, filing state or evidence.

---

## 2. Domain-level dependency graph

```text
                         ┌──────────────────────────────┐
                         │ ARCH-01/03/04  Feature truth │
                         └──────────────┬───────────────┘
                                        │
        ┌───────────────────────────────┼────────────────────────────────┐
        │                               │                                │
┌───────▼────────┐            ┌─────────▼─────────┐            ┌─────────▼─────────┐
│ SEC-01/02/03   │            │ OPS-05/06/08      │            │ QA-01/07          │
│ RLS & tenancy  │            │ config/migrations │            │ Postgres & parity │
└───────┬────────┘            └─────────┬─────────┘            └─────────┬─────────┘
        │                               │                                │
        └───────────────┬───────────────┴────────────────┬───────────────┘
                        │                                │
              ┌─────────▼─────────┐            ┌─────────▼─────────┐
              │ DSC-01…07         │            │ GST-01…06         │
              │ signing/evidence  │◄───────────┤ reconcile/file    │
              └─────────┬─────────┘            └─────────┬─────────┘
                        │                                │
              ┌─────────▼─────────┐            ┌─────────▼─────────┐
              │ EINV-01…10        │            │ TAL-01…10         │
              │ IRP/QR/evidence   │            │ migration         │
              └─────────┬─────────┘            └─────────┬─────────┘
                        └───────────────┬────────────────┘
                                        │
              ┌─────────────────────────┼─────────────────────────┐
              │                         │                         │
    ┌─────────▼─────────┐     ┌─────────▼─────────┐     ┌─────────▼─────────┐
    │ PAY / ACC / OCR    │     │ REL / QA / PERF   │     │ UX / BIL / SUP    │
    │ statutory depth    │     │ proof & scale     │     │ adoption/commercial│
    └────────────────────┴─────┴───────────────────┴─────┴───────────────────┘
```

### 2.1 Critical chains (must be sequential)

| Chain | Order | Why sequential |
|---|---|---|
| Tenant safety | `SEC-01 → SEC-02 → SEC-03 → QA-06` | Policy enforcement must be proven before the regression matrix can be trusted. |
| DSC evidence | `DSC-01 → DSC-02 → DSC-03/04 → DSC-07 → DSC-08 → DSC-10` | Provider abstraction → chain → revocation → structured evidence → independent verification → export. |
| E-invoice | `GST-04 → EINV-01 → EINV-03 → EINV-04/05 → EINV-06 → EINV-08` | Transport → adapter → response/QR → idempotency → lifecycle → certification. |
| GST filing | `GST-01 → GST-02 → GST-03 → GST-05 → GST-06` | Reconciliation → GSTR-1 → 3B/offset → conformance → acknowledgement evidence. |
| Tally | `TAL-01 → TAL-02/03 → TAL-05 → TAL-06 → TAL-07 → TAL-08 → TAL-09 → TAL-10` | Parse → map → opening balance → reconcile → preview → atomic commit/rollback → errors → certification. |
| Evidence envelope | `ARCH-04 → ARCH-09 → GST-06 / EINV-09 / DSC-07 / ACC-10` | Status labels → structured envelope → per-domain evidence. |
| Registry | `ARCH-01 → ARCH-03 → ARCH-04 → ARCH-08` | Inventory → contract → badges → lifecycle/deprecation. |
| Test foundation | `QA-01 → QA-07 → QA-02/03/04/05/06` | Real Postgres and migration parity before broader suites. |
| Deploy safety | `OPS-05 → OPS-06 → OPS-08 → OPS-10` | Env validation → migrations → secrets → preflight. |

### 2.2 Safe parallel tracks

These can run concurrently once their prerequisites are met, provided they do not edit the same service boundary:

- **Track A — Tenant & security:** SEC-04, SEC-05, SEC-07, SEC-08, SEC-09.
- **Track B — GST depth:** GST-01, GST-08, GST-10 (after GST-01).
- **Track C — DSC & evidence:** DSC-01, DSC-02, DSC-07 (after ARCH-09).
- **Track D — E-invoice:** EINV-01, EINV-02, EINV-05 (after GST-04).
- **Track E — Migration:** TAL-01, TAL-02, TAL-05 (after ARCH-01), TAL-08.
- **Track F — Reliability:** REL-02, REL-03, REL-06, REL-07.
- **Track G — Adoption:** UX-01, UX-03, UX-04 (after ARCH-04).
- **Track H — Commercial:** BIL-01, BIL-02, BIL-03, BIL-06.

### 2.3 Must **not** run in parallel

- Two rewrites of the reconciliation engine (GST-01 vs ARCH-06) by different teams.
- Two evidence schemas (ARCH-09 vs DSC-07 vs EINV-09) designed independently.
- Two tenancy/policy layers (SEC-01 vs SEC-04).
- Two pricing/entitlement sources (BIL-01 vs BIL-06).
- Filing state machines in GST-02 and GST-03 that disagree; define one shared state model first.
- Migration changes in SQLite and PostgreSQL by separate teams without a parity gate.

---

## 3. Waves

Every prompt ID is assigned to one wave in its identity block. Start a wave only when the previous wave’s **gate** is satisfied.

### Wave 0 — Truth and safety (6 prompts)

**ARCH-01, DSC-05, SEC-01, QA-01, QA-07, OPS-05**

**Goal:** make the system honest and safe to inspect.

**Exit gate:**
- Feature registry covers every route/page or explicit exclusion.
- Production cannot use mock statutory signing.
- RLS binds with a non-owner role; production refuses an owner/superuser role.
- Full gated suite runs on PostgreSQL with no unexplained skips.
- SQLite/Postgres schema parity passes.
- Production fails fast on missing/contradictory configuration.

### Wave 1 — Non-negotiable controls (26 prompts)

**ARCH-02, ARCH-03, ARCH-04, GST-01, GST-04, EINV-01, DSC-01, ACC-05, TAL-01, TAL-08, OCR-09, SEC-02, SEC-07, REL-01, REL-02, REL-03, REL-06, QA-02, OPS-01, OPS-04, OPS-06, OPS-08, BIL-03, INT-05, LGL-01, LGL-02**

**Goal:** enforceable registry, safe filing transport, signing abstraction, ledger integrity, migration parser/rollback, secrets, logging/tracing, DB hardening, CI consistency, payment webhook safety, DPDP baseline.

**Exit gate:**
- Registry API + CI gate + status badges live.
- Filing gateway fails closed and classifies errors.
- IRP adapter exists behind a mode switch; internal mode unchanged.
- DSC provider abstraction in place; production mock prohibited.
- Ledger cannot post an unbalanced journal.
- Tally parser reports every rejected record; rollback removes exactly one batch.
- Secrets are encrypted/redacted; no secret in logs.
- Postgres top queries have plans/indexes; CI uses one package manager and no silent ignores.
- Razorpay webhook is verified/idempotent; inbound webhooks are verified.
- DPDP gap assessment and data inventory exist.

### Wave 2 — Compliance workflow depth (54 prompts)

**ARCH-05, ARCH-06, ARCH-07, ARCH-09, GST-02, GST-03, GST-05, GST-06, EINV-02, EINV-03, EINV-04, EINV-05, EINV-10, DSC-02, DSC-03, DSC-04, DSC-07, PAY-01, ACC-06, ACC-09, TAL-02, TAL-03, TAL-05, SEC-03, SEC-04, SEC-06, REL-04, REL-05, REL-07, QA-03, QA-04, QA-05, QA-06, UX-01, UX-03, UX-04, OPS-02, OPS-07, OPS-09, OPS-10, BIL-01, BIL-02, BIL-06, INT-02, GOV-01, GOV-02, GOV-03, GOV-04, GOV-05, GOV-06, GOV-08, LGL-03, LGL-04, LGL-06**

**Goal:** complete the GST/e-invoice/DSC evidence chain, tenant regression matrix, test harness, onboarding/demo, and operational controls.

**Exit gate:**
- GSTR-1 and 3B workflows have persisted states and validation.
- Conformance harness refuses simulated receipts.
- IRP sandbox submit stores IRN/ack; signed QR is verified; duplicates are prevented.
- Certificate chain and CRL/OCSP are checked; signing evidence is structured.
- Tenant matrix passes with RLS on/off; policy layer is centralised.
- E2E critical journeys and API contracts run in CI.
- A new firm can reach first reconciliation in ≤10 minutes (measured).
- Backup covers DB + objects + keys; alerting and SLOs are live.
- Pricing/entitlements have one source of truth.

### Wave 3 — Evidence, operations and adoption (68 prompts)

**ARCH-08, ARCH-10, GST-07, GST-08, GST-09, GST-10, EINV-06, EINV-07, EINV-08, EINV-09, DSC-06, DSC-08, DSC-09, DSC-10, PAY-02, PAY-03, PAY-04, PAY-05, PAY-07, ACC-01, ACC-02, ACC-07, ACC-10, TAL-04, TAL-06, TAL-07, TAL-09, OCR-01, OCR-02, OCR-03, OCR-05, OCR-06, OCR-07, MOB-01, MOB-02, MOB-03, MOB-04, MOB-05, SEC-05, SEC-08, SEC-09, REL-08, REL-09, QA-10, PERF-01, PERF-02, PERF-05, PERF-07, UX-02, UX-05, UX-06, UX-07, UX-08, OPS-03, BIL-04, BIL-05, SUP-03, SUP-04, SUP-07, SUP-08, SUP-09, INT-01, INT-03, INT-04, GOV-07, GOV-09, LGL-05, LGL-07**

**Goal:** auditor-ready evidence, filing operations, payroll returns, migration wizard, OCR/mobile foundation, accessibility, reliability rehearsals, support/trust surfaces.

**Exit gate:**
- Filing retry/recovery cannot double-file; acknowledgements are immutable.
- Audit packs and GST evidence packs verify independently.
- Form 16 Part A/Part B, 24Q/26Q and EPF/ESIC files pass structural validation (portal acceptance still external).
- Tally preview/reconciliation works; migration errors are actionable.
- OCR extraction has confidence/review; mobile capture queue is offline-safe.
- WCAG 2.2 AA automated gate is clean on top pages; keyboard journeys pass.
- DR rehearsal proves RTO/RPO on staging.
- Incident/status/trust surfaces exist.
- Connector contract and rate/retry/circuit controls exist.

### Wave 4 — Ecosystem, commercial and certification (46 prompts)

**PAY-06, PAY-08, PAY-09, PAY-10, ACC-03, ACC-04, ACC-08, TAL-10, OCR-04, OCR-08, OCR-10, MOB-06, MOB-07, MOB-08, MOB-09, MOB-10, SEC-10, REL-10, QA-08, QA-09, PERF-03, PERF-04, PERF-06, PERF-08, PERF-09, PERF-10, UX-09, UX-10, BIL-07, BIL-08, BIL-09, BIL-10, SUP-01, SUP-02, SUP-05, SUP-06, SUP-10, INT-06, INT-07, INT-08, INT-09, INT-10, GOV-10, LGL-08, LGL-09, LGL-10**

**Goal:** migration certification, mobile release, bank feeds, plugins, usage billing, SOC 2/ISO readiness, enterprise procurement.

**Exit gate:**
- Three real migrations reach paisa-level parity with signed acceptance.
- Mobile app ships with offline capture and secure sessions.
- Plugin SDK/sandbox is narrow and safe; connectors pass conformance.
- Usage billing and partner commissions reconcile.
- Pen-test highs are closed and retested.
- SOC 2 readiness assessment is complete; no certification claimed before issuance.
- Procurement kit is consistent with evidence.

---

## 4. External credential and approval gates

| Gate | Prompts blocked | Evidence required to pass |
|---|---|---|
| GSTN/NIC sandbox account + GSP/ASP | GST-02…06, EINV-01…08 | Sandbox base URL, credentials, successful auth, stored ack |
| IRP production approval | EINV-08, EINV-09 (production claim) | Written approval, production credentials, canary |
| IRP public key / signed-QR material | EINV-04 | Verified key distribution and test vector |
| DSC provider contract + test cert | DSC-01…10 | Provider sandbox, test certificate, signing/verification vector |
| CA CRL/OCSP reachability | DSC-03, DSC-04 | Live endpoints, test serials, revocation fixtures |
| RFC 3161 TSA | DSC-09 | TSA URL, trust chain, test token |
| EPFO/ESIC portal + NSDL RPU/FVU | PAY-04…07 | Sandbox receipts/validation output |
| Exchange-rate API | ACC-02 | Key, terms, historical fixture |
| Bank feed aggregator | ACC-03, ACC-04 | Contract, consent flow, sandbox account |
| OCR/AI vendor + DPA | OCR-01…10 | Signed DPA, data-retention terms, consent record |
| Razorpay production | BIL-03…05, BIL-10 | Keys, webhook secret, sandbox transactions |
| Email/SMS provider | SUP-03, SUP-05 | Domain authentication (SPF/DKIM/DMARC), test delivery |
| KMS/secret manager | SEC-07, SEC-08, REL-07 | Key policy, rotation test, recovery drill |
| Pen-test vendor | SEC-10 | Signed report + retest letter |
| SOC 2 auditor | LGL-08 | Readiness assessment, observation window, report |
| ISO certification body | LGL-09 | Stage 1/2 audit, certificate |
| 3 anonymised Tally datasets | TAL-10 | Firm authorization, source hashes, parity evidence |
| 200 anonymised invoices | OCR-10 | Consent/anonymisation, ground truth |
| 5–10 design-partner firms | UX-01, UX-04, BIL-01, TAL-10 | Signed pilot agreements, feedback, NPS |

**No prompt requiring an external gate may be marked `Complete — verified` on local mocks.** Mark it `Blocked — external` until the evidence exists.

---

## 5. Regulatory, vendor and pilot validation

### 5.1 Regulatory / vendor approval required

- **GSTN/IRP:** sandbox and production onboarding, API version changes, rate/threshold changes.
- **DSC:** licensed CA issuance, revocation semantics, timestamp authority acceptance.
- **Payroll:** EPFO/ESIC/RPU formats and portal acceptance; state professional-tax notifications.
- **Tax:** GST rate changes, e-invoice thresholds, TDS sections/rates, Form 16/24Q schema changes.
- **Privacy:** DPDP notices, consent language, cross-border transfer mechanism, subprocessor disclosures.
- **Security:** pen-test scope/rules of engagement, SOC 2 scope, ISO certification scope.

### 5.2 Real-world pilot validation

| Prompt | Pilot evidence |
|---|---|
| UX-01 / UX-04 | 5 target users complete onboarding; median first reconciliation ≤10 min; comprehension test |
| TAL-10 | 3 firms migrate; trial balance parity to the paisa; rollback proven; NPS ≥40 |
| OCR-10 | 200-invoice benchmark meets stated amount/GSTIN accuracy |
| BIL-01 | 15 firms interviewed; pricing/packaging validated |
| LGL-10 | Mock enterprise questionnaire + legal review |
| SEC-10 | External pen test + retest |
| LGL-08 | Auditor readiness assessment |
| GST-05 / EINV-08 | Sandbox filings/IRNs with stored acknowledgements |
| DSC-10 | An external auditor accepts the signed evidence pack |

### 5.3 What local tests can and cannot prove

| Can prove locally | Cannot prove locally |
|---|---|
| Schema, state machines, idempotency, error handling | Portal acceptance or certification |
| Money arithmetic and reconciliation to fixtures | Real Tally export fidelity across firms |
| Tenant isolation with real Postgres roles | Third-party pen-test assurance |
| Evidence hashing and tamper detection | CA revocation endpoint behaviour |
| UI accessibility with axe + keyboard | Screen-reader usability with real users |
| Performance on synthetic data | Production capacity/cost |
| Mock-provider fail-closed behaviour | Real DSC signature validity at a CA |

---

## 6. 30 / 60 / 90-day recommended execution

This is a recommendation, not a commitment. Adjust to team size; do not skip gates.

### Days 1–30 — Truth, safety, baseline

1. ARCH-01, ARCH-03, ARCH-04 (registry + badges).
2. SEC-01, SEC-02, SEC-07 (RLS proof, role validation, secrets).
3. OPS-05, OPS-06, OPS-08 (config, migrations, secrets preflight).
4. QA-01, QA-07 (Postgres CI, migration parity).
5. DSC-05 (mock prohibition), GST-04 (gateway hardening), EINV-01 (adapter skeleton).
6. ACC-05 (ledger invariants), TAL-01/TAL-08 (parser, atomic rollback).
7. LGL-01/LGL-02 (DPDP gap, data inventory) in parallel.

**Day-30 gate:** no unlabelled simulation; production cannot use mock signing or owner-role RLS; full suite runs on Postgres; registry is live.

### Days 31–60 — Compliance chain and tenancy proof

1. GST-01, GST-02, GST-03 (reconcile, GSTR-1, 3B).
2. EINV-02, EINV-03, EINV-04, EINV-05 (sandbox creds, IRN, QR, idempotency).
3. DSC-01, DSC-02, DSC-03, DSC-04, DSC-07 (provider, chain, revocation, evidence).
4. SEC-03, SEC-04, SEC-06 (tenant matrix, policy layer, API audit).
5. QA-05, QA-06 (critical E2E, tenant gate).
6. REL-07, OPS-10 (full restore, preflight).
7. UX-01/UX-03/UX-04 (10-minute path + demo) once badges exist.

**Day-60 gate:** sandbox IRN/ack stored; revoked cert rejected; tenant matrix green; first reconciliation demo measured.

### Days 61–90 — Evidence, certification prep, pilot readiness

1. GST-05, GST-06 (conformance + acknowledgement evidence).
2. EINV-08, EINV-09, EINV-10 (certification, evidence, truthful status).
3. DSC-08, DSC-09, DSC-10 (verification, timestamp, export).
4. GST-09, ACC-10, SUP-07 (audit evidence packs).
5. TAL-02/03/05/06/07/09 (migration workflow).
6. PAY-02/03/04/05 (Form 16 Part A/B, 24Q/26Q).
7. REL-01…05, REL-08 (SLOs, alerts, DR).
8. UX-06/07/08 (accessibility), SUP-03/04 (incident/status).
9. SEC-10 scoped/booked; LGL-07 evidence pack started.

**Day-90 gate:** one sandbox GSTR-1 and 3B with stored acks; one sandbox IRN + verified QR; DSC evidence export verified; audit pack verified; 5 pilot firms can reconcile/export; no fabricated claims.

---

## 7. Release gates (apply after every wave)

1. `npx tsc --noEmit` clean or baseline documented.
2. Lint and format pass; no new boundary violations.
3. Unit + API + integration tests on PostgreSQL; no unexplained skips.
4. Tenant matrix passes with RLS on and off.
5. Migration parity passes; migrations run under a lock with a backup.
6. `tenancy:audit --strict` passes.
7. Bundle/Lighthouse budgets pass on compliance pages.
8. No unlabelled simulation; every compliance output carries `referenceKind`/evidence.
9. Secret scan and dependency audit triaged.
10. Feature registry and docs updated; release record signed.

**A release may not bypass a gate.** Emergency bypass requires an incident ticket, an explicit approver and a post-release review.

---

## 8. Risk register for execution

| Risk | Effect | Mitigation |
|---|---|---|
| Sandbox credentials delayed | IRP/GST certification slips | Build offline conformance first; keep `internal`/`simulation` labels honest; parallelize other tracks |
| DSC vendor integration is slow | Sign-off remains mock | Provider abstraction + fail-closed; do not let mock leak into production |
| Repo has two product narratives (BI vs accounting) | Team splits focus | Follow the wedge; hide non-wedge surfaces (ARCH-02) before adding depth |
| 147 models / 395 routes slow every change | Change amplification | ARCH-05/06/07, GOV-01/07; freeze net-new modules |
| Migration parity breaks production | Data loss/outage | QA-07 + OPS-06 expand/contract + backups |
| Real Tally data is messy | Migration wedge fails | TAL-01 diagnostics, preview/rollback, 3-firm certification |
| OCR accuracy disappoints | Review queue overload | OCR-06 thresholds, OCR-07 human review, OCR-10 benchmark |
| Pilot firms demand payroll depth | Scope creep | Qualify pilots on GST wedge; payroll gated on paid demand |
| Security incident during scale-up | Existential | SEC-01…10, pen test, least privilege, DR drills |
| Overclaiming in sales | Trust damage | Registry-driven claims, badges, LGL-07/SUP-10 evidence |
| Key-person dependency (1 contributor) | Execution risk | ADRs, ownership map, pairing, runbooks exercised by non-authors |
| 3D/analytics performance distracts | Wedge slows | PERF-07/08; keep 3D off compliance routes |
| Postgres-only features break SQLite users | Dev/prod divergence | QA-07 + GOV-05 dual-provider tests |

---

## 9. What to do first if only one engineer is available

1. **ARCH-01** — know what is real.
2. **SEC-01 + SEC-02** — prove tenant isolation.
3. **DSC-05** — stop mock statutory signatures in production.
4. **OPS-05** — fail fast on bad configuration.
5. **QA-01 + QA-07** — run the real tests and prove migration parity.
6. **GST-04** — make the filing gateway honest.
7. **EINV-01** — add the IRP adapter behind a flag.
8. **ACC-05** — enforce ledger integrity.
9. **UX-04** — make the wedge visible.

Do not start with 3D, dashboards, plugins or payroll depth.
