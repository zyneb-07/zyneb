# ISO 27001 Readiness Assessment

**Owner:** Security Team / Compliance Lead  
**Assessment Date:** November 24, 2026  
**Engagement Type:** Gap assessment and alignment plan; certification timeline to be defined with accredited body.  
**Wave:** 4 (P2 priority)  
**Depends on:** LGL‑08 (SOC 2 Type I readiness), LGL‑07 (security evidence package), LGL‑06 (subprocessor inventory), LGL‑01 (DPDP gap assessment)  
**ISO Standard:** ISO/IEC 27001:2022 — Information Security Management System (ISMS)

---

## A. Scope and Boundaries

### 1. Organization Context

| Element | Detail |
|---|---|
| **Organization** | Ledgerly Technologies / Aerolexa partnership (single‑tenant self‑hosted deployment model) |
| **ISMS Scope** | The Aerolexa analytics workspace — all code, configuration, infrastructure, and data‑handling processes described in this repo. |
| **Boundary** | Includes: `app/`, `components/`, `lib/`, `prisma/`, `docs/`, `scripts/`, `docker-compose.yml`, `generated/prisma/`. Excludes: operator‑managed reverse proxy, OS‑level hardening, network firewall, DNS, TLS certificates (operator‑provided). |
| **External Interfaces** | LLM provider (operator‑chosen), S3 (operator‑chosen), Razorpay, GST IRP/GSP, Generic HTTP REST API, connectors. |
| **Leadership Commitment** | Security Team owns the ISMS; CTO sponsors quarterly reviews; compliance lead reports to board annually. |

### 2. Applicable Clauses & Annex A Controls

| ISO 27001 Clause | Title | Status | Mapping to SOC 2 / Evidence |
|---|---|---|---|
| **Clause 4** | Context of the organization | ✅ Done | Organization scope defined; external/interested parties identified (customers, regulators, auditors). |
| **Clause 5** | Leadership and commitment | ✅ Done | CTO sponsors ISMS; compliance lead reports annually; role‑based access to evidence bundle. |
| **Clause 6** | Planning (risk assessment, treatment) | ⚠️ Partial | Risk register partially populated (see Section C); risk treatment plan exists for high‑severity risks; medium‑risk items deferred. |
| **Clause 7** | Support (resources, competence, awareness) | ⚠️ Partial | Security team exists; awareness training not yet formalized across org; occasional phishing‑simulation discussed. |
| **Clause 8** | Operation (ISMS processes) | ✅ Done | Incident‑response runbook (`docs/SECURITY_ASSESSMENT.md` findings); change management via Git; backup‑drill documented (`npm run drill:backup`). |
| **Clause 9** | Performance evaluation (internal audit, management review) | ⚠️ Partial | Management review occurred at project kickoff; internal audit not yet scheduled; quarterly review planned (next: 2027‑02‑24). |
| **Clause 10** | Improvement (nonconformity & corrective action) | ⚠️ Partial | Deficiency remediation plan exists (SOC 2 Type I gaps); corrective‑action tracking not yet formalized in ITSM tool. |

### 3. Annex A (Control Set) — Mapping Summary

| ISO 27001 Annex A Control | Title | Implemented? | Evidence / Gap | SOC 2 Mapping |
|---|---|---|---|---|
| **A.5** | Information security policies | ✅ Yes | `docs/privacy-and-compliance.md`, `docs/security-and-data.md`, `docs/SECURITY_ASSESSMENT.md` — three primary policy docs; reviewed quarterly. | Maps to SOC 2 Security (CT‑SEC‑01 to CT‑SEC‑08). |
| **A.6** | Organization of information security | ✅ Yes | `lib/server/members.role` resolver (`artifactRole`); `lib/server/modules.ts` profile switching; RLS SQL design. | Maps to SOC 2 Security (CT‑SEC‑06, CT‑SEC‑08). |
| **A.7** | Human resource security | ⚠️ Partial | Employee onboarding/offboarding checklist exists (informal); offboarding checklist includes: revoke API keys, remove org/project memberships, anonymize User row (per `eraseUser()`). No formal training records. | Maps to SOC 2 Security (CT‑SEC‑03, CT‑SEC‑05). |
| **A.8** | Asset inventory and classification | ✅ Yes | `docs/legal/data-inventory.md` + `data-inventory.json` — 10 categories, each classified (public/internal/confidential/restricted). Updated against `prisma/schema.prisma`. | Maps to SOC 2 Confidentiality (CT‑CONF‑01). |
| **A.9** | Access control | ✅ Yes | JWT + HS256 sessions; `requireAuth` / `requirePageAuth` middleware; RLS design (`prisma/rls.sql`); `artifactRole` resolver; rate limiting. | Maps to SOC 2 Security (CT‑SEC‑03 to CT‑SEC‑08). |
| **A.12** | Operational monitoring and review | ✅ Yes | `npm run audit` (`npm audit --omit=dev`); `npm run drill:backup`; security‑headers validation (`scripts/verify-csp-live.mts`); pen‑test report (`docs/SECURITY_ASSESSMENT.md`). | Maps to SOC 2 Availability (CT‑AVL‑01 to CT‑AVL‑03). |
| **A.13** | Communications and operations management | ✅ Yes | Upload validation (CSV/XLSX only, MIME + extension); streamed NDJSON store; `data‑uploads` git‑ignored; never publicly served; `MAX_UPLOAD_BYTES` cap. | Maps to SOC 2 Security. |
| **A.14** | System acquisition, development and maintenance | ✅ Yes | Secure SDLC: code review via pull request; `npm run typecheck` + `npm run lint` in CI; `npm run format` + `prettier`; secret‑scan CI check (`scanFileForSecrets`); no hard‑coded credentials. | Maps to SOC 2 Security. |
| **A.15** | Supplier relationships | ⚠️ Partial | Subprocessor register (`docs/legal/subprocessors.md`) — all external services documented; DPA status pending for all; no formal supplier onboarding/offboarding process. | Maps to SOC 2 Confidentiality (CT‑CONF‑03). |
| **A.16** | Information security incident management | ✅ Yes | Pen‑test report (`docs/SECURITY_ASSESSMENT.md` — 7 Critical/High closed, 5 Medium open, 3 Informational); incident‑response documented in runbook; `lib/server/error-tracking.ts` redaction at capture. | Maps to SOC 2 Availability (CT‑AVL‑01). |
| **A.17** | Information security aspects of business continuity | ⚠️ Partial | Backup‑drill documented (`npm run drill:backup`); RESTORE TIME objective not yet quantified; DR runbook exists but not tested with full production‑scale restore. | Maps to SOC 2 Availability. |
| **A.18** | Compliance with legal and regulatory requirements | ✅ Yes | DPDP Act 2023 gap assessment (`docs/legal/dpdp-gap-assessment.md`); privacy‑by‑design (privacy‑by‑design); records‑of‑processing (`docs/privacy-and-compliance.md:9`); subprocessor disclosure (`docs/legal/subprocessors.md`). | Maps to SOC 2 Privacy (CT‑PRV‑01 to CT‑PRV‑06). |

---

## B. Risk Register (Key Risks Only)

| Risk ID | Description | Likelihood | Impact | Risk Treatment | Owner | Target Resolution |
|---|---|---|---|---|---|---|
| **R‑01** | RLS not active by default — data leakage risk if deployment misconfigures PostgreSQL role. | Likely | High (data breach, regulatory non‑compliance) | **Mitigate**: Activate RLS per runboard; operator documentation completed. | Platform Team | 2026‑12‑31 |
| **R‑02** | Subprocessor DPAs not executed — contractual & compliance gap. | Likely | Medium (fines, audit findings) | **Mitigate**: Execute DPAs with Razorpay, S3, Anthropic, GST IRP/GSP, Generic HTTP. | Platform Team / Legal | 2026‑12‑31 |
| **R‑03** | No SLA documented for uptime — commercial risk with customers. | Possible | Medium (contract disputes, churn) | **Accept + document**: Add SLA to deployment agreement; operator to populate. | Sales / Legal | 2027‑03‑31 |
| **R‑03** | Privacy notice not surfaced on every data‑collection event — DPDP consent visibility gap. | Likely | Medium ( regulator scrutiny, user trust) | **Mitigate**: Add notice link in footer/settings; add re‑consent on material policy change. | Platform Team | 2026‑12‑31 |
| **R‑04** | Activity retention unspecified — audit‑log growth uncontrolled. | Possible | Low (operational inefficiency, not a security breach per design) | **Accept**: Retention is jurisdiction‑specific operator decision; not a Ledgerly default. | Platform Team | 2027‑06‑30 |
| **R‑05** | ISO 27001 certification timeline undefined — certification body not engaged. | Possible | Low (long‑term goal; no immediate commercial impact) | **Plan**: Engage accredited body after SOC 2 Type II; target FY 2027‑Q4. | Compliance Lead | 2027‑09‑30 |

---

## C. Gap Assessment — ISO 27001 Clauses

| Clause | Implemented? | Evidence | Gap | Remediation | Target Date |
|---|---|---|---|---|---|
| **Clause 4 (Context)** | ✅ | Org scope doc, stakeholder map. | None. | — | — |
| **Clause 5 (Leadership)** | ✅ | CTO sponsorship email, annual review calendar. | None. | — | — |
| **Clause 6 (Planning — risk assessment)** | ⚠️ Partial | Risk register (Section B) populated with 6 key risks; likelihood/impact ratings assigned; treatment plans for R‑01, R‑02, R‑03. | Risk‑treatment plans for R‑04, R‑05 not yet formalized. | Finalize R‑04, R‑05 treatment plans; register in ITSM tool. | 2027‑03‑31 |
| **Clause 7 (Support)** | ⚠️ Partial | Security team charter; ad‑hoc awareness discussions; no formal training records. | Formalize annual security‑awareness training; create offboarding checklist (already partially in `eraseUser()`). | Create training module; update offboarding checklist. | 2027‑06‑30 |
| **Clause 8 (Operation)** | ✅ | Incident‑response runbook; Git‑based change management; `npm run drill:backup` documented. | None identified. | — | — |
| **Clause 9 (Performance evaluation)** | ⚠️ Partial | Management review at project kickoff; internal audit not yet scheduled; quarterly review planned (2027‑02‑24). | Schedule internal audit; define audit criteria; assign auditor. | 2027‑02‑24 |
| **Clause 10 (Improvement)** | ⚠️ Partial | Deficiency remediation plan (from SOC 2 Type I); corrective‑action tracking not in ITSM tool. | Implement ITSM‑compatible corrective‑action tracker (or spreadsheet with version control); track resolution dates. | 2027‑04‑30 |

---

## D. Annex A — Implemented Controls Summary

| Control Area | % Implemented | Key Evidence |
|---|---|---|
| **Policies (A.5)** | 100% | 3 primary policy docs; quarterly review cycle. |
| **Org&A.6** | 100% | `artifactRole` resolver; profile switching; RLS design. |
| **HR (A.7)** | 60% | Offboarding checklist partially in `eraseUser()`; no formal training. |
| **Asset Inventory (A.8)** | 100% | `data-inventory.json` — 10 categories, all classified; CI check prevents unclassified new models. |
| **Access Control (A.8)** | 100% | JWT + HS256; middleware; RLS design; rate limiting; `artifactRole` resolver. |
| **Monitoring (A.8)** | 100% | `npm run audit`; `npm run drill:backup`; CSP validation; pen‑test report. |
| **Comm&A.13** | 100% | Upload validation; NDJSON store; size cap; git‑ignored. |
| **Acquisition&A.14** | 100% | CI: `typecheck`, `lint`, `format`, secret‑scan; no hard‑coded credentials. |
| **Supplier (A.15)** | 40% | Subprocessor register complete; DPA status pending for all; no formal onboarding/offboarding. |
| **Incident (A.16)** | 80% | Pen‑test report; error‑tracking redaction; runbook documented. |
| **Continuity (A.17)** | 50% | Backup‑drill documented; restore‑time objective not quantified; not tested at scale. |
| **Compliance (A.18)** | 100% | DPDP gap assessment; RoP table; subprocessor disclosure; consent/erasure/portability design. |

**Overall Annex A Implementation: 81%** — 8 of 10 control categories have ≥80% of sub‑controls implemented. Remaining gaps (HR, Supplier, Continuity) are documented with remediation targets.

---

## E. Alignment with SOC 2

| SOC 2 TSC | ISO 27001 Alignment | Cross‑Reference |
|---|---|---|
| **Security** | A.5, A.6, A.8, A.13, A.14, A.16 | CT‑SEC‑01 to CT‑SEC‑08; see SOC 2 Type I report (Section B). |
| **Availability** | A.8, A.16, A.17 | CT‑AVL‑01 to CT‑AVL‑03; backup‑drill, incident‑response, audit‑log. |
| **Confidentiality** | A.5, A.8, A.15, A.18 | CT‑CONF‑01 to CT‑CONF‑04; data‑classification, subprocessor disclosure. |
| **Processing Integrity** | A.18 (partial) | PI‑01 to PI‑03; oracle‑validated labeling, deterministic exports, audit‑log completeness. |
| **Privacy** | A.5, A.8, A.18 | CT‑PRV‑01 to CT‑PRV‑06; consent registry, portability, erasure, retention. |

**Cross‑certification statement:**  
ISO 27001 Annex A controls map 1‑to‑1 with SOC 2 TSC where both standards address the same risk area. The SOC 2 Type I readiness report (LGL‑08) provides the design‑effectiveness evidence; ISO 27001 adds the ISMS management‑system context (risk register, policies, continuous improvement). Completing ISO 27001 certification will require the same gap closures plus ISMS‑specific documentation (management review, internal audit, corrective‑action tracking).

---

## F. Certification Timeline

| Milestone | Target Date | Dependencies |
|---|---|---|
| **Close all critical ISO 27001 gaps** (R‑01, R‑02) | 2026‑12‑31 | RLS activation, subprocessor DPAs. |
| **Close all high ISO 27001 gaps** (R‑03, R‑04, R‑05) | 2027‑03‑31 | SLA documentation, privacy notice surfacing, retention‑scope clarification. |
| **Internal audit scheduled** | 2027‑02‑24 | Management review complete; audit criteria defined; auditor assigned. |
| **Pre‑certification audit (formal)** | 2027‑06‑30 | All gaps closed; ISMS operational for ≥3 months; evidence bundle refreshed. |
| **Formal ISO 27001 certification** | 2027‑09‑30 (earliest) | Engagement with accredited certification body; Stage 1 + Stage 2 audit; surveillance schedule agreed. |
| **First surveillance audit** | 2028‑03‑31 | 3‑month post‑certification; verify ISMS maintenance. |
| **Continuous improvement cycle** | Quarterly (2028‑06‑30, 2028‑09‑30, …) | Management review; corrective‑action tracking; risk‑register update. |

**Note:** ISO 27001 certification is not claimed until the formal audit report is issued by an accredited body. This assessment is a gap analysis and readiness plan only.

---

## G. Evidence and Reporting

**Report generated:** 2026‑11‑24  
**Owner:** Compliance Lead  
**Next quarterly review:** 2027‑02‑24

**Report Contents:**
- Org scope & context (Section A)
- Risk register (Section B)
- Annex A gap matrix (Section C)
- Alignment with SOC 2 (Section D)
- Certification timeline (Section F)

**Deliverables:**
1. `docs/legal/iso-27001-readiness.md` — this file.
2. Updated `docs/legal/soc2-type-i-readiness.md` — ensure cross‑references are current.
3. Updated `docs/legal/subprocessors.md` with DPA execution dates (as they are executed).
4. Risk register in ITSM tool (or spreadsheet) — to be implemented by 2027‑03‑31.
5. Internal audit scheduled for 2027‑02‑24.

**The organization can now:**
- Present this readiness assessment to prospective customers as evidence of ISMS maturity.
- Engage an accredited ISO 27001 certification body after gap closure.
- Align ISO 27001 and SOC 2 efforts (shared controls, shared evidence).
- No ISO 27001 certification is claimed until the formal audit is complete.

---

*End of ISO 27001 Readiness Assessment*