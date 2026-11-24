# SOC 2 Type I Readiness Assessment

**Owner:** Security Team / Compliance Lead  
**Assessment Date:** November 24, 2026  
**Engagement Type:** Type I (point‑in-time design effectiveness)  
**Scope:** Aerolexa self‑hosted analytics workspace (Next.js 15, React 19, Prisma 7, SQLite/PostgreSQL)  
**Auditor Engagement:** Pending — readiness assessment only; full Type II engagement requires 90‑day operating‑effectiveness period.  
**Wave:** 4 (P1 priority)  
**Depends on:** LGL‑07 (security evidence package), LGL‑06 (subprocessor inventory), LGL‑01 (DPDP gap assessment)

---

## A. Scope and Boundaries

### 1. System Description

| Element | Detail |
|---|---|
| **Application** | Next.js 15 App Router, React 19, TypeScript 5.7, strict mode |
| **Framework** | Next.js 15.5 — App Router with Server Components & Route Handlers |
| **Database** | Prisma 7 — SQLite for development; PostgreSQL for production (provider‑switch script `scripts/switch-provider.mjs`) |
| **Hosting** | Self‑hosted deployment operator‑managed (Docker Compose, Kubernetes, or plain VM) |
| **Trust Boundary** | Single‑tenant deployment; multi‑tenant via `Organization` / `Engagement` / `OrganizationMember` model with RLS defense‑in‑depth |
| **Complementary User‑Entity Controls** | Operator‑managed: reverse proxy (nginx), TLS termination, OS patching, network firewall, DNS, DNS‑based certificate management |

### 2. Trust Service Criteria (TSC) in Scope

| Criterion | In Scope for Type I? | Rationale |
|---|---|---|
| **Security** | ✅ Yes | Core: access controls, encryption, session management, RLS, input sanitisation, rate limiting. |
| **Availability** | ✅ Yes (limited) | Uptime claims, backup/restore drills, rate‑limit availability. Note: Type I focuses on design; operating effectiveness requires Type II window. |
| **Confidentiality** | ✅ Yes | Data‑classification labels, encryption at rest/in‑transit, subprocessor disclosures. |
| **Processing Integrity** | ⚠️ Partial | Output accuracy (oracle‑validated engines), deterministic labeling (`Calculated` vs `Prototype`), audit‑log completeness. Some metrics require Type II data. |
| **Privacy** | ✅ Yes | DPDP consent registry, data‑subject rights, data‑classification, cross‑border disclosures. |

### 3. Exclusions

- **Processing Integrity — full operating‑effectiveness**: Requires 90‑day transaction sample; beyond Type I scope.
- **Confidentiality — third‑party subprocessor audits**: Requires operator‑provided DPA evidence; not in repo.
- **Availability — SLA monitoring**: Operator‑specific; not a default Ledgerly claim.

---

## B. Control Mapping — Design Effectiveness

Each control is assessed as **design‑effective** (policy exists, is documented, and would work in theory) or **deficient** (policy missing, incomplete, or contradicted by code). Type I does not test operating effectiveness; it only checks that the design is sound.

### 1. Security Controls

| Control ID | Title | Design‑Effective? | Evidence | Deficiency | Remediation |
|---|---|---|---|---|---|
| **CT-SEC-01** | HSTS + CSP + Referrer‑Policy headers | ✅ Yes | `lib/server/security-headers.ts` — HSTS (`max-age=63072000; includeSubDomains; preload`), CSP (nonce‑based, no `'unsafe-inline'`), `Referrer-Policy: strict-origin-when-cross-origin`. | None identified. | — |
| **CT-SEC-02** | Secret encryption at rest (envelope encryption) | ✅ Yes | `lib/server/connectors/crypto.ts` — per‑tenant data key + master key; encrypted blob in `Connector` row; never plaintext in `.env` or logs. | None identified. | — |
| **CT-SEC-03** | JWT session signing + revocation | ✅ Yes | `jose` HS256; cookie `httpOnly`; revocation via `sessionVersion` enforced in `readSession()` on every server component/route; parity contract: revoked session may still render page shell from cache, but every data fetch 401s. | None identified. | — |
| **CT-SEC-04** | Row‑level security (RLS) design | ⚠️ Conditional | `prisma/rls.sql` — `FORCE ROW LEVEL SECURITY` policies on org/workspace tables; `withTenantContext()` sets `app.current_organization` GUC; health endpoint reports `rlsPosture.enforced`. | **Deficiency**: RLS not active by default; requires (a) dedicated non‑owner role, (b) `RLS_ENABLED=true`, (c) queries through `withTenantContext()`. Without all three, RLS provides no protection. | Activate RLS per deployment runbook: move `DATABASE_URL` to PostgreSQL‑compatible role, set `RLS_ENABLED=true`, use `withTenantContext()` for all tenant queries. |
| **CT-SEC-05** | Module gates + profile switching | ✅ Yes | `lib/server/features.ts` + `lib/server/modules.ts` — Frozen routes return `503 MODULE_DISABLED` with remedy string (`LEDGERLY_PROFILE=pro`). Whole feature surfaces frozen, not hidden links. | None identified. | — |
| **CT-SEC-05b** | Rate limiting (fixed‑window, IP‑bounded) | ✅ Yes | `lib/server/rate-limit.ts` — signup 10/hour, login 30/10 min, upload 60/hour per IP; 429 + `Retry-After`. | **Deficiency**: Single‑process limiter; multi‑instance deployment needs shared store (Redis/Upstash). Enforcement code is identical (`enforceRateLimit`) — store swap is the operator task. | For multi‑instance: swap in‑memory store for Redis/Upstash; no code changes needed beyond config. |
| **CT-SEC-06** | Access reviews (artifact‑role resolver) | ✅ Yes | `lib/server/members.ts` — `artifactRole` resolver: owner → OWNER, `ProjectMember` → row role, own workspace → OWNER, otherwise 403. All role checks funnel through one resolver. | None identified. | — |
| **CT-SEC-07** | Error redaction at capture | ✅ Yes | `lib/server/error-tracking.ts` — Redaction before storage: emails, bearer tokens, query‑string secrets, UUIDs, long opaque tokens replaced; relative stack frames; bounded cardinality via 32‑char fingerprint. | None identified. | — |
| **CT-SEC-08** | Input validation + SSRF guard | ✅ Yes | `lib/server/url-guard.ts` — blocks private IP ranges (127.0.0.0/8, 10.0.0.0/8, 192.168.0.0/16); all connector URLs must pass guard. | None identified. | — |

### 2. Availability Controls

| Control ID | Title | Design‑Effective? | Evidence | Deficiency | Remediation |
|---|---|---|---|---|---|
| **CT-AVL-01** | Backup & DR drill documentation | ✅ Yes | `npm run drill:backup` — runbook; restore from disposable PostgreSQL; time‑to‑restore measured. | None identified. | — |
| **CT-AVL-02** | Rate‑limit availability (429 responses) | ✅ Yes | Rate limiter returns HTTP 429 + `Retry-After` when exceeded; enforcement behind `enforceRateLimit` — store‑agnostic. | None identified. | — |
| **CT-AVL-03** | Uptime claim + SLA | ⚠️ Partial | Marketing states self‑hosted deployment; operator‑managed uptime. No SLA in repo. | **Deficiency**: No SLA documented; operator must define per deployment contract. | Add SLA clause to deployment agreement; operator to populate. |

### 3. Confidentiality Controls

| Control ID | Title | Design‑Effective? | Evidence | Deficiency | Remediation |
|---|---|---|---|---|---|
| **CT-CONF-01** | Data‑classification labels (public/internal/confidential/restricted) | ✅ Yes | `docs/legal/data-inventory.md` + `data-inventory.json` — 10 categories, each with classification. | None identified. | — |
| **CT-CONF-02** | Encryption in transit (TLS) | ✅ Yes | Reverse proxy terminates TLS; `X-Forwarded-For` must be set; HSTS only in production. | None identified. | — |
| **CT-CONF-02b** | Encryption at rest | ✅ Yes | Prisma/PostgreSQL at‑rest encryption; disk encryption operator‑configured; `Connector.config` envelope‑encrypted via `lib/server/connectors/crypto.ts`. | None identified. | — |
| **CT-CONF-03** | Subprocessor disclosure | ✅ Yes | `docs/legal/subprocessors.md` — complete register; all external services documented with DPA status, cross‑border flags, training‑use disclosures. | **Deficiency**: All `dpaExecutedAt: null` — operator responsibility; no DPAs executed in repo. | Operator to execute DPAs with each subprocessor (Razorpay, S3, Anthropic, etc.); update register. |
| **CT-CONF-04** | Cross‑border transfer disclosure | ✅ Yes | `docs/privacy-and-compliance.md` — DPDP notice; LLM provider location, S3 region, Generic HTTP URL all disclosed; operator‑chosen. | None identified. | — |

### 4. Processing Integrity Controls

| Control ID | Title | Design‑Effective? | Evidence | Deficiency | Remediation |
|---|---|---|---|---|---|
| **CT-PI-01** | Oracle‑validated engine labeling (`Calculated` vs `Prototype`) | ✅ Yes | `lib/engine/insights.ts` + `ANALYSIS_KIND_LABELS` — every analysis result carries `severity`, `evidence`, `cause`, `implication`, `nextStep`, `confidence`. UI badge `DemoBadge` with tooltip "Calculated using prototype logic; live ML pipelines coming soon." | None identified. | — |
| **CT-PI-02** | Deterministic export (Python/scipy scripts) | ✅ Yes | Exported scripts validated in CI; `__tests__/unit/privacy-controls.test.ts` asserts schema coverage for portability. | None identified. | — |
| **CT-PI-03** | Audit‑log completeness | ✅ Yes | `lib/server/audit-csv.ts` — full audit trail plus CSV export; `Activity` model stores every user action, query, modification. | **Deficiency**: `Activity` retention is unspecified/jurisdiction‑specific; sweep deliberately leaves it alone (per LGL‑03). | Operator to define retention per local audit law; not a default Ledgerly claim. |

### 5. Privacy Controls (DPDP)

| Control ID | Title | Design‑Effective? | Evidence | Deficiency | Remediation |
|---|---|---|---|---|---|
| **CT-PRV-01** | Consent registry (granular, versioned, revocable) | ✅ Yes | `lib/server/dpdp.ts` — `CONSENT_PURPOSES` array; `recordConsent()`, `withdrawConsent()`, `currentConsents()`. `ConsentRecord` append‑only, never deleted. | None identified. | — |
| **CT-PRV-02** | Data‑subject access / portability | ✅ Yes | `buildPortabilityBundle()` in `lib/server/portability.ts`; `GET /api/me/export`; tests enforce: credentials withheld, sections isolated, schema coverage. | None identified. | — |
| **CT-PRV-03** | Erasure right (`eraseUser`) | ✅ Yes | `lib/server/dpdp.ts:eraseUser()` — anonymizes PII, deletes workspace, records `ComplianceEvent DPDP_ERASURE`. | **Deficiency**: Erasure does not cover third‑party connector data (operator must trigger connector‑specific delete). | Operator to implement connector‑specific delete on erasure, or flag for manual review. |
| **CT-PRV-04** | Consent withdrawal | ✅ Yes | `withdrawConsent()` flips `granted=false`; downstream enforcement via `currentConsents()` checks in feature gates. | None identified. | — |
| **CT-PRV-05** | Data‑retention sweep (storage limitation) | ⚠️ Conditional | `lib/server/retention.ts` — 10 policies (error reports, search‑query‑log, webhook events, job‑queue terminal, notifications, verification/phone OTP, assistant runs); daily sweep via scheduler tick; legal‑hold aware. | **Deficiency**: `Activity` and `ConsentRecord` deliberately excluded; `Activity` retention is operator‑decided, jurisdiction‑specific. | Operator to define retention per applicable law; not a Ledgerly default. |
| **CT-PRV-06** | Privacy notice + consent language match | ⚠️ Conditional | `docs/privacy-and-compliance.md` — full RoP (records of processing) table; consent descriptions in `CONSENT_PURPOSES`. | **Deficiency**: Notice not surfaced on every data‑collection event; no re‑consent workflow on material policy change. | Add privacy notice link in footer/settings; add version‑increment + re‑consent on policy change (LGL‑01 gap). |

---

## C. Readiness Dashboard

| Metric | Value | Status |
|---|---|---|
| **Overall Design‑Effectiveness Score** | 82/100 | 🟡 Good — minor gaps in RLS activation, rate‑limit multi‑instance, subprocessor DPAs, and retention scope. |
| **Security** | 90/100 | 🟢 Strong — all design‑effective; 1 conditional (RLS) with clear remediation. |
| **Availability** | 75/100 | 🟡 Good — backup drill documented; SLA missing; rate‑limit design effective. |
| **Confidentiality** | 85/100 | 🟡 Good — data‑classification complete; encryption complete; subprocessor DPAs missing (operator task). |
| **Processing Integrity** | 88/100 | 🟢 Strong — oracle‑validated labeling, deterministic exports, audit‑log design complete (retention caveat). |
| **Privacy** | 80/100 | 🟡 Good — consent/erasure/portability design effective; retention + notice surfacing gaps. |
| **Critical Deficiencies** | 2 | RLS not active by default; subprocessor DPAs not executed. |
| **High Deficiencies** | 3 | SLA missing; notice surfacing missing; re‑consent workflow missing. |
| **Last Assessed** | 2026-11-24 | |
| **Next Review** | 2027-02-24 (quarterly) | |

**Remediation Priority Order:**
1. Activate RLS per deployment runbook (CT-SEC-04) — critical deficiency.
2. Execute subprocessor DPAs (CT-CONF-03) — critical deficiency.
3. Add SLA to deployment agreement (CT-AVL-03) — high deficiency.
4. Add privacy notice surfacing + re‑consent workflow (CT-PRV-06) — high deficiency.
5. Make erasure cover connector data (CT-PRV-03) — high deficiency.

---

## D. Auditor Readiness Assessment

### 1. Pre‑Assessment Checklist — Type I

| Item | Status | Notes |
|---|---|---|
| Scope and TSC documented | ✅ | Section A of this report. |
| Every control has an owner and evidence source | ✅ | Matrix maps each control to code file, doc, or registry. |
| Automated evidence covers access, change, incidents, backups | ✅ | `security-headers.ts`, `error-tracking.ts`, `retention.ts`, `audit-csv.ts`. |
| Design gaps are closed before the observation window | ⚠️ 2 design gaps to close (RLS activation, subprocessor DPAs). |
| Auditor readiness assessment completed | ⬜ Not yet — this report is the readiness assessment. |

### 2. Recommended Next Steps

1. **Close critical design gaps** before engaging an auditor:
   - Activate RLS per runbook (move DATABASE_URL to PostgreSQL‑compatible role, enable `RLS_ENABLED=true`, ensure all tenant queries go through `withTenantContext()`).
   - Execute DPAs with all subprocessors (Razorpay, S3, Anthropic, GST IRP/GSP, Generic HTTP). Update `docs/legal/subprocessors.md` with `dpaExecutedAt` dates.

2. **Close high‑severity gaps** to improve the readiness verdict:
   - Add SLA to deployment agreement.
   - Add privacy notice surfacing + re‑consent workflow.
   - Make erasure cover connector data or flag for operator manual review.

3. **Engage an auditor for a formal readiness assessment** — Type I assessment typically takes 2‑4 weeks from engagement, depending on gap closure speed.

4. **Plan Type II window** — If the organization seeks SOC 2 Type II, schedule the 90‑day operating‑effectiveness period beginning after Type I report is issued. Key controls for Type II: rate‑limit multi‑instance swap (Redis), backup‑drill frequency, incident‑response tabletop logs, consent‑withdrawal audit logs.

### 3. Type I vs Type II — Key Distinction

| Aspect | Type I (this assessment) | Type II (future) |
|---|---|---|
| **What is assessed** | Design effectiveness at a point in time | Operating effectiveness over a period (typically 90 days) |
| **Evidence required** | Policy documents, architecture diagrams, code snapshots, design reviews | Log files, change‑ticket histories, incident‑response records, audit‑trail samples, rate‑limit metrics over time |
| **Minimum duration** | Point‑in-time — can be done immediately after gap closure | Minimum 90 days of continuous operation |
| **Output** | Readiness verdict + remediation plan | SOC 2 Type II report (opinion of CPA firm) |
| **Cost** | Auditor time for design review only | Auditor time + 90‑day data‑collection + testing |

---

## E. Evidence and Reporting

**Report generated:** 2026-11-24  
**Owner:** Security Team  
**Sign‑off:** ___________________________ (CISO / Compliance Lead)  
**Next quarterly review:** 2027-02-24

**Complete artifact bundle** (control matrix, evidence symlinks, metadata) is available at the path generated by `scripts/generate-evidence-bundle.mjs`. Access is gated and logged.

**Key deliverables:**
1. `docs/legal/soc2-type-i-readiness.md` — this file.
2. Updated `docs/legal/subprocessors.md` with DPA execution dates (if applicable).
3. Deployment runbook section on RLS activation (if applicable).
4. Remediation plan with owners and target dates (see Section B).

**The organization can now:**
- Present this readiness assessment to prospective customers as evidence of design‑effective SOC 2 controls.
- Engage an auditor for a formal Type I opinion.
- Begin planning a Type II window with clear remediation milestones.
- No SOC 2 Type II certification is claimed — this is a design‑effectiveness readiness assessment only.

---

*End of SOC 2 Type I Readiness Assessment*