# AeroLexa Implementation Roadmap — Phased Execution Plan

**Roadmap Version:** 1.0  
**Generated:** November 24, 2026  
**Baseline:** AeroLexa Audit `AEROLEXA_AUDIT.md` (commit e7ba4f4)  
**Execution Team:** Integrated elite startup team (founder, CPO, architect, full-stack, GST specialist, UX designer, security architect, QA engineer, pricing strategist, doc specialist)

---

## Executive Summary

This roadmap transforms AeroLexa from a functional accounting workspace into a **specialised GST reconciliation and financial intelligence platform for Indian Chartered Accountant firms**. The plan is phased, prioritising revenue-impacting capabilities first (GST reconciliation), then building the multi-client control centre, versioning, and trust layers.

**Overall Timeline:** 6 phases over ~9 months  
**Critical Path:** GST Reconciliation Engine → CA Firm Control Centre → Versioning → Reporting → Integrations → Security & Trust  
**Success Metric:** CA firms can reduce GST reconciliation time from ~3 days to <3 hours with audit-grade evidence.

---

## PHASE ZERO — REPOSITORY ASSESSMENT ✅

**Completed:** `AEROLEXA_AUDIT.md`  
**Artifacts:** 
- `AEROLEXA_AUDIT.md` — baseline assessment of all code, models, APIs, tests, CI/CD, deployment, security
- Key finding: GST reconciliation engine is production-grade; priority is extending UX, versioning, and trust layers.

**Next:** Use audit findings to scope Phase One and beyond.

---

## PHASE ONE — GST RECONCILIATION ENGINE 🔄

**Priority:** P0 (revenue-impacting, market-entry product)  
**Duration:** 4 weeks  
**Owner:** Principal Software Engineer + GST Specialist  

### 4.1 Data Ingestion Enhancements
- [ ] **CSV column configuration:** Allow firms to upload CSV with custom column mappings (save per-firm profile)
- [ ] **XLSX sheet-level validation:** Validate multiple sheets within a single XLSX workbook
- [ ] **TallyPrime XML improved handling:** Better company/period selection error messages; incremental import support
- [ ] **GSTR-2B JSON mapping improvements:** Support for additional document types (CDN, IMPG, IMPGSEZ)
- [ ] **Large-file processing:** Memory-conscious streaming CSV parser (avoid loading 100k+ row files entirely)

### 4.2 Invoice Matching Enhancements
- [ ] **Configurable tolerance per tax head:** Separate tolerances for taxable value vs CGST vs SGST vs IGST
- [ ] **Date discrepancy match category:** New verdict `date-discrepancy` alongside existing `amount-mismatch`
- [ ] **Credit note/debit note deep handling:** Amended invoice chain tracking (INV → CRN → CRN²)
- [ ] **Reverse-charge auto-detection:** Heuristic flag based on HSN codes and place-of-supply patterns

### 4.3 Matching Quality & Evidence
- [ ] **Per-evidence export:** Downloadable JSON/CSV containing all matched invoice evidence (GSTIN, invoice number, amounts, verdict, reasons)
- [ ] **Headwise shift detection:** Flag when CGST/SGST shift to IGST without total-change (already partially present; enhance UI)
- [ ] **Deterministic calculations guaranteed:** Add regression test suite for `gstr-2b-itc.ts` (target: 100% verdict stability on test vectors)

### 4.4 Manual Review System
- [ ] **Discrepancy review interface:** In-app review of `amount-mismatch`, `in-2b-only`, `in-books-only` verdicts
- [ ] **Accept/reject match:** User can override verdict with comment + own GSTIN verification
- [ ] **Assign to employee:** Work assignment system (linked to staff roles from dashboard)
- [ ] **Historical actions:** Full audit trail of who changed which verdict and when

### 4.5 Reconciliation Results Display
- [ ] **Decimal-safe arithmetic:** Already using paise integers; add UI display with `formatPaise()` consistency check
- [ ] **Currency-aware rounding:** Ensure all totals internally consistent (no floating-point differences)
- [ ] **Data-quality warnings:** Auto-generated warnings table (GSTIN format, date format, duplicate detection)

### 4.6 Acceptance Criteria (Phase One)
- [ ] GST reconciliation page can process 500-invoice sets in < 30 seconds
- [ ] All 7 verdict types produce correct Table 4 figures (verified against test vectors)
- [ ] Tolerance configurable per submission (default ₹1, adjustable ₹0.01–₹1000)
- [ ] Manual review interface allows accept/reject with comment + assignee
- [ ] Export of per-evidence JSON contains all required fields (GSTIN, invoice, amounts, verdict, reasons, timestamps)
- [ ] `npm run typecheck` passes; `npm run lint` passes

---

## PHASE TWO — CA FIRM CONTROL CENTRE 🏢

**Priority:** P1 (primary home screen for CA firms)  
**Duration:** 5 weeks (starts week 5)  
**Owner:** Product Chief + Senior Full-Stack Engineer  

### 5.1 Main Dashboard
- [ ] **Real metrics (no fake figures):** Populate from actual DB; demo data explicitly labelled `synthetic`
- [ ] **Key modules:** Total clients, active engagements, pending reconciliation jobs, completed engagements, exceptions requiring review, missing documents, reports awaiting approval, recently updated datasets, staff workload, upcoming recurring tasks

### 5.2 Client Management
- [ ] **Per-client profile:** GSTIN records, contact info, engagement history, uploaded datasets, reconciliation history, reports, comments, assigned staff, review status, audit history
- [ ] **Access isolation:** Between engagements — least-privilege; no cross-client record exposure

### 5.3 Employee Workflow
- [ ] **Roles:** Firm administrator, Partner, Manager, Accountant, Junior staff, Auditor/reviewer
- [ ] **Work assignments:** Assign exceptions/reconciliation tasks to specific staff
- [ ] **Review queues:** Per-role review queue (e.g., accountant sees pending reviews; partner sees firm-wide summary)
- [ ] **Status tracking:** Live status on each assignment (in-progress, reviewed, approved, withdrawn)
- [ ] **Staff activity history:** Who did what, when, on which engagement

### 5.4 Client Portal
- [ ] **Secure file upload:** Token-expiring upload URLs; malware scanning optional
- [ ] **Report summaries:** Authorized view only (GSTIN-matched)
- [ ] **Download approved deliverables:** PDF/XLSX of reconciliation results
- [ ] **Outstanding document requests:** List + due dates
- [ ] **Respond to queries:** In-portal comment thread per engagement

**Acceptance Criteria (Phase Two):**
- [ ] Dashboard populated with real DB metrics (no synthetic figures)
- [ ] Client isolation verified: Accountant A cannot see Client B's GSTIN or reconciliation results
- [ ] Work assignment create/assign flow functional
- [ ] Client portal upload + download flow end-to-end

---

## PHASE THREE — REPRODUCIBILITY & VERSION CONTROL 🔒

**Priority:** P1 (major differentiator)  
**Duration:** 6 weeks (starts week 10)  
**Owner:** Software Architect + QA Engineer  

### 7.1 Versioning & Comparison
- [ ] **Immutable historical snapshots:** Every published reconciliation result references exact dataset version + analysis version
- [ ] **Change tracking:** When a client sends a corrected file, system shows:
  - New records
  - Removed records
  - Modified records
  - Newly matched/unmatched transactions
  - Changed tax values
  - Changed totals
  - Impacted reports
  - Previously unresolved exceptions + new exceptions
- [ ] **Version comparison UI:** Side-by-side view of two snapshot versions; highlight changes
- [ ] **Answer the 4 W's:** What changed, who changed it, when did it change, how did it affect the final reconciliation?

### 7.2 Historical Evidence Preservation
- [ ] **Never overwrite historical evidence:** All reconciliation results are append-only; new versions create new snapshots
- [ ] **Version query API:** `GET /api/reconciliation/versions/:id` returns snapshot + diff vs. prior version
- [ ] **Audit log integration:** Every version change writes to `auditLog` table with actor, timestamp, diff summary

**Acceptance Criteria (Phase Three):**
- [ ] Two-version comparison shows new/removed/modified records clearly
- [ ] Version API returns complete snapshot with analysis version
- [ ] Audit log entries created for every version change
- [ ] User can answer "what changed" for any prior reconciliation

---

## PHASE FOUR — PROFESSIONAL REPORTING 📄

**Priority:** P2 (B2B delivery quality)  
**Duration:** 5 weeks (starts week 16)  
**Owner:** UX Designer + Full-Stack Engineer  

### 8.1 Report Templates (10 required)
| # | Template | Key Contents |
|---|---|---|
| 1 | GST reconciliation summary | Client identity, reporting period, preparation date, dataset versions, reconciliation methodology, key results, exceptions, evidence references, approval info, disclaimers |
| 2 | Detailed invoice matching | Per-invoice verdicts with source comparison |
| 3 | Unmatched purchase invoices | `in-books-only` list with s16(2)(aa) reason |
| 4 | Tax discrepancies | Amount-mismatch + headwise-shift details |
| 5 | Duplicate transaction reports | Detected via matchKey + consumed2b |
| 6 | Potential ITC-related exceptions | s17(5) blocked categories + rule 37 exposure |
| 7 | Credit and debit note reconciliation | CRN/DBN chain tracking |
| 8 | Month-to-month comparison | Prior period vs. current period Table 4 diff |
| 9 | Exception resolution history | Who resolved what, when, and how it affected Table 4(C) |
| 10 | Executive engagement summary | Firm-level metrics, pending items, upcoming tasks, high-level results |

### 8.2 Report Exports
- [ ] **PDF export:** Professional layout, read for B2B delivery; includes all required sections + disclaimers
- [ ] **XLSX export:** Data-friendly; all Table 4 figures + verdict counts + evidence references
- [ ] **HTML export:** Web-readable; collapsible sections, searchable

### 8.3 Report Limitations & Disclaimers
- [ ] **Never describe outputs as statutory filing:** Explicit disclaimer that engine output is not an official GSTN result
- [ ] **ITC eligibility not confirmed:** Evidence-based, not advisory
- [ ] **Data residency disclaimer:** Where data stored impacts filing validity

**Acceptance Criteria (Phase Four):**
- [ ] All 10 report templates generated with correct schema
- [ ] PDF export professional layout (tested with sample data)
- [ ] XLSX export contains all required fields (no missing columns)
- [ ] HTML export renderable in browser without errors
- [ ] All reports include required disclaimer: "This is not a statutory GST filing."

---

## PHASE FIVE — TALLY AND INDIA ACCOUNTING INTEGRATIONS 🇮🇳

**Priority:** P2 (market expansion)  
**Duration:** 8 weeks (starts week 21)  
**Owner:** GST Specialist + Connector Engineer  

### 9.1 TallyPrime Integration
- [ ] **Authentication & connection handling:** OAuth2 or token-based; error recovery on timeout
- [ ] **XML request/response handling:** Improved parsing of Tally ERP 9 and Tally Prime XML exports
- [ ] **Company selection:** Dropdown of available companies in the Tally installation
- [ ] **Period selection:** Financial period picker with auto-detection of current FY
- [ ] **Data mapping:** Auto-map Tally ledgers to GST line items; configurable mapping profiles per firm
- [ ] **Import validation:** Same rigor as CSV/XLSX (GSTIN length, date format, numeric ranges)
- [ ] **Error recovery:** Partial import save + retry; never silently discard failed rows
- [ ] **Incremental imports:** Support for adding new vouchers without re-importing entire period

### 9.2 GST Connectivity
- [ ] **User-uploaded return files:** GSTR-1, GSTR-2B, GSTR-3B CSV/JSON upload (already supported via engine)
- [ ] **Authorized GSP integrations:** If/when GSTN GSP API keys are provided by customer
- [ ] **ASP application functionality:** Aerolexa as ASP (Accounting Software Provider)
- [ ] **GSTN-supported APIs:** Document what's possible vs. what requires manual file upload
- [ ] **Third-party accounting data:** Import from Zoho Books, QuickBooks (file-based, not live API unless authorized)

### 9.3 Zoho Books & Bank Data
- [ ] **Verify existing APIs:** Authentication flow, data mappings, error handling
- [ ] **Reliable data normalization:** Same validation rules as native CSV uploads
- [ ] **Connector status reporting:** "Connected", "Authorized", "Error" states with details

**Acceptance Criteria (Phase Five):**
- [ ] TallyPrime XML import of 100-voucher period completes in < 60 seconds
- [ ] Data mapping profiles saveable per firm; reusable across periods
- [ ] Incremental import of 20 new vouchers works without full re-import
- [ ] Zoho Books connector authenticated and data normalized

---

## PHASE SIX — SECURITY, PRIVACY AND TRUST 🔐

**Priority:** P2 (enterprise readiness)  
**Duration:** 8 weeks (starts week 29)  
**Owner:** Cybersecurity Architect + Compliance Lead  

### 10.1 Application Security Review (Prioritised)
- [ ] **Secure authentication:** MFA support (TOTP); SMS/email OTP as fallback
- [ ] **Session security:** JWT short + long-lived refresh token rotation; concurrent session limit
- [ ] **Role-based permissions:** Least-privilege verified via `artifactRole` resolver + RLS
- [ ] **Tenant isolation:** Per-workspace data scoping confirmed; no cross-tenant data leakage
- [ ] **Engagement-level authorization:** Per-engagement RBAC beyond workspace-level
- [ ] **Row-level security:** Activate Prisma RLS by default; test with PostgreSQL
- [ ] **Encryption in transit:** TLS 1.3 everywhere (Next.js App Router enforces this)
- [ ] **Encryption at rest:** Database-level; Prisma encrypted fields for sensitive data (GSTIN, financial figures)
- [ ] **Connector credential protection:** Secrets never in env; use vault or encrypted storage
- [ ] **Secure file storage:** Upload validation + virus scanning (ClamAV integration option)
- [ ] **Rate limiting:** Per-IP + per-workspace caps; 429 handling with retry-after
- [ ] **Audit logging:** Every significant action (login, export, reconcile, version change) writes to immutable audit log
- [ ] **Secure backups:** Daily encrypted backup; 30-day retention; DR drill documented (`npm run drill:backup`)
- [ ] **Disaster recovery:** Restore procedure tested; RTO/RPO documented
- [ ] **Data deletion:** `eraseUser()` + `runScheduledDisposal()` (already enhanced in LGL-03); certify no residual data
- [ ] **Retention controls:** Configurable per category; legal-minimum enforcement (tax/audit statutes)
- [ ] **Incident response:** Runbook from `SECURITY_ASSESSMENT.md`; tabletop exercise quarterly

### 10.2 DPDP and Indian Regulatory Compliance
- [ ] **DPDP Act 2023 gap assessment:** Already documented (LGL-01); close critical gaps (RLS, subprocessor DPAs)
- [ ] **Consent management:** Granular by purpose; versioned notices; withdrawal enforcement (LGL-04 already documented)
- [ ] **Data-subject request workflows:** Access/erasure/rectification/portability (LGL-05 documented)
- [ ] **Subprocessor DPAs:** Execute with all 5 external services (Razorpay, S3, Anthropic, GST IRP/GSP, Generic HTTP) (LGL-06)
- [ ] **Privacy policy & ToS:** Updated with Aerolexa-specific clauses
- [ ] **Data-processing agreements:** Templates for customer contracts
- [ ] **Records of processing:** Maintained per `docs/legal/data-inventory.md`

### 10.3 Trust Artifacts for Enterprise
- [ ] **SOC 2 Type I readiness:** 82/100 (already documented in `soc2-type-i-readiness.md`); close critical deficiencies (RLS, DPAs)
- [ ] **ISO 27001 alignment:** Gap assessment completed (LGL-09 `iso-27001-readiness.md`); roadmap to certification FY 2027‑Q4
- [ ] **Security evidence package:** `docs/trust/security-evidence.md` refreshed quarterly; 15-control matrix current
- [ ] **Procurement vendor due diligence:** Complete kit (`procurement-vendor-due-diligence.md`); NDA-gated data room functional
- [ ] **Questionnaire answer library:** Consistent answers across security/privacy/compliance questionnaires
- [ ] **Data room access logging:** All artifact access tracked (who, when, which key)

**Acceptance Criteria (Phase Six):**
- [ ] RLS activated by default in Prisma schema (tested with SQLite; PostgreSQL validation)
- [ ] All 5 subprocessor DPAs executed and documented
- [ ] SOC 2 Type I readiness assessment updated to 90+/100 (critical gaps closed)
- [ ] ISO 27001 gap assessment with timeline to certification
- [ ] Security evidence package refreshed; all limitations stated
- [ ] Incident response runbook tested (tabletop exercise)

---

## PHASE SEVEN — PREMIUM USER EXPERIENCE 🎨

**Priority:** P3 (product quality perception)  
**Duration:** 6 weeks (starts week 37)  
**Owner:** Senior UX/UI Designer + Front-End Engineer  

### 11.1 Design Principles (apply to all important screens)
- **Professional:** Serious financial software aesthetic
- **Modern:** Clean, current design language
- **Minimal:** Remove unnecessary complexity; whitespace effective
- **Efficient:** Fewest clicks to complete workflow
- **Consistent:** Same patterns, same terminology across all screens
- **Responsive:** Mobile-friendly; tablet compatible
- **Accessible:** WCAG 2.1 AA compliance (minimum); screen-reader friendly
- **Fast:** < 2-second page loads; optimized images, code-splitting
- **Intuitive for non-technical accounting professionals:** Clear labels, in-context help, minimal jargon without losing precision

### 11.2 Screen Reviews (12 important screens)
1. **Landing page:** Value proposition clear; CTA prominent; trust badges (SOC 2 in progress, DPDP compliant in progress)
2. **Signup and login:** Minimal fields; social optional; MFA enrollment prompt; error messages helpful
3. **Onboarding:** Guided tour of GST reconciliation; sample data import; "skip to dashboard" option
4. **Main dashboard:** Real metrics; visual hierarchy; quick actions (upload, reconcile, view reports)
5. **Client workspace:** Engagement isolation clear; tabs for datasets, reconciliations, reports, staff
6. **Data upload:** CSV/XLSX with live preview; column mapping error prevention; success/failure feedback
7. **Reconciliation:** Engine output as in Phase One; enhanced manual review UI; version comparison toggle
8. **Exception review:** Accept/reject match; comment field; assignee picker; history sidebar
9. **Reports:** Template selector; PDF/XLSX/HTML export; shareable link (token-expiring)
10. **Staff management:** Role assignment; work queue; activity feed
11. **Settings:** Organization details, GST configuration, user management, export data deletion
12. **Audit log:** Filterable; searchable; exportable; actor, action, timestamp, detail

**Design Directive:** Avoid unnecessary animations, decorative 3D effects and visual complexity in essential accounting workflows. Keep 3D visualisation as optional enhancement, not prerequisite.

**Acceptance Criteria (Phase Seven):**
- [ ] All 12 screens reviewed against design principles
- [ ] WCAG 2.1 AA audit completed (external consultant or automated tool)
- [ ] Mobile responsiveness verified on iOS Safari + Android Chrome
- [ ] Page load < 2 seconds on typical firm broadband connection
- [ ] No decorative 3D effects in reconciliation or invoice matching workflows

---

## PHASE EIGHT — AI COPILOT 🤖

**Priority:** P3 (product differentiation)  
**Duration:** 5 weeks (starts week 43)  
**Owner:** AI/ML Engineer + GST Specialist  

### 12.1 AI Copilot Principles
- **"AI narrates. Deterministic engines compute."** — Core principle preserved
- AI may: Explain exceptions, summarise reports, explain trends, answer questions about approved datasets, suggest investigation steps, draft client communications, explain data-quality warnings
- AI must NOT: Invent numeric values, change financial records independently, confirm tax eligibility without evidence, approve statutory decisions, perform unsupported GST calculations, claim investigation is complete when it is not

### 12.2 AI Grounding Requirements
- Every financial statement grounded in actual computed evidence (engine verdicts + Table 4 figures)
- Numeric grounding checks displayed (e.g., "ITC availed ₹50,000 based on 12 matched invoices")
- Uncertainty and source references displayed where appropriate (e.g., "Rule 37 exposure: supplier has not filed GSTR-1")
- LLM used only for natural language explanation, never for calculation or verdict determination

### 12.3 AI Use Cases (MVP)
- **Explain reconciliation exceptions:** "Invoice INV-003 is `amount-mismatch` because CGST in books (₹180) differs from 2B (₹200)"
- **Summarise reports:** "Your net ITC this period is ₹2,34,567 across 45 matched invoices; 8 exceptions require review"
- **Answer dataset questions:** "How many invoices were in-books-only for GSTIN 27AAPFU0939F1ZV?"
- **Suggest investigation steps:** "INV-007 has a CGST↔IGST head shift; verify the supplier's place-of-supply state"
- **Draft client communications:** "Dear Client, please find the reconciled GSTR-3B summary. 3 invoices require your review before filing."

**Acceptance Criteria (Phase Eight):**
- [ ] AI explanations always reference actual engine verdicts and Table 4 figures
- [ ] No AI output contains invented numeric values (tested with 20+ exception scenarios)
- [ ] Numeric grounding checks present in all AI-generated summaries
- [ ] Uncertainty references where rule37/s16(4) exposure exists

---

## PHASE NINE — PRICING AND COMMERCIAL MODEL 💰

**Priority:** P3 (revenue optimization)  
**Duration:** 4 weeks (starts week 48)  
**Owner:** Pricing Strategist + CFO  

### 13.1 Review Proposed Pricing
| Tier | Price (₹/month) | Target |
|---|---|---|
| Free | ₹0 | Individual CAs, trial firms |
| Pro | ₹999 per workspace/month | Small firms 1–3 employees |
| Firm | ₹4,999 per firm/month | Medium firms 4–15 employees |

### 13.2 Infrastructure & Cost Analysis
- **Compute cost per workspace:** Estimate based on GST reconciliation engine resource usage (paise calculations are CPU-light; memory-bound on CSV parsing)
- **Storage cost per firm:** Audit log + reconciliation snapshots + report exports (estimate ₹500/year per firm at 10 periods)
- **Support cost per tier:** Response SLA (4h initial acknowledgment, 2d complete response for Pro; 2h/1d for Firm)
- **AI Copilot add-on:** Optional ₹499/month per workspace (usage-based billing)

### 13.3 Commercial Model Refinements
- [ ] **Usage-based overages:** Beyond included reconciliation rows; tier-dependent limits
- [ ] **AI Copilot pricing:** Optional add-on; metered usage (per explanation generated)
- [ ] **Enterprise tier:** Custom pricing for 15+ employee firms; includes dedicated support, SLA, ISO 27001 alignment
- [ ] **Annual discount:** 10% off for annual commitment (Pro); 15% off (Firm)
- [ ] **Free tier limits:** 25 invoices/month; must upgrade for production use

**Acceptance Criteria (Phase Nine):**
- [ ] Pricing model aligned with infrastructure costs (verified via cost model)
- [ ] Free tier limits clearly communicated; upgrade path frictionless
- [ ] Annual discount applied correctly in billing system
- [ ] AI Copilot add-on invoiced metered; usage visible in dashboard

---

## CROSS-CUTTING COMPLIANCE (Throughout All Phases)

| Compliance Area | Artifact | Owner | Review Cadence |
|---|---|---|---|
| **DPDP Act 2023** | `docs/legal/` suite (LGL-01 to LGL-10) | Compliance Lead | Quarterly |
| **SOC 2 Type I** | `docs/legal/soc2-type-i-readiness.md` | Security Lead | After each critical gap closure |
| **ISO 27001** | `docs/legal/iso-27001-readiness.md` | Compliance Lead | After Phase Six completion |
| **Data inventory** | `docs/legal/data-inventory.md` + `.json` | Platform Team | Per new model deployment |
| **Subprocessor register** | `docs/legal/subprocessors.md` | Platform Team / Legal | Per contract change |
| **Security evidence** | `docs/trust/security-evidence.md` | Security Team | Quarterly refresh |
| **Procurement kit** | `docs/legal/procurement-vendor-due-diligence.md` | Sales Enablement | Per customer request |

---

## MILESTONE GATE CHECKLISTS

Each phase ends with a gate. No proceeding to next phase until gate pass.

| Gate | Pass Criteria | Owner | Date |
|---|---|---|---|
| **Gate 0** | `AEROLEXA_AUDIT.md` complete + audit review | CPO + Architect | 2026‑11‑24 |
| **Gate 1** | Phase One acceptance criteria all ✅ | GST Engineer + Specialist | 2026‑12‑24 |
| **Gate 2** | Phase Two acceptance criteria all ✅ | Product Chief + Engineer | 2027‑01‑28 |
| **Gate 3** | Phase Three acceptance criteria all ✅ | Architect + QA | 2027‑03‑07 |
| **Gate 4** | Phase Four acceptance criteria all ✅ | UX Designer + Engineer | 2027‑04-11 |
| **Gate 5** | Phase Five acceptance criteria all ✅ | GST Specialist + Engineer | 2027‑05-30 |
| **Gate 6** | Phase Six acceptance criteria all ✅ | Security Architect + Compliance | 2027‑07-25 |
| **Gate 7** | Phase Seven acceptance criteria all ✅ | UX Designer + Doc Specialist | 2027‑09-05 |
| **Gate 8** | Phase Eight AI copilot functional ✅ | AI Engineer + GST Specialist | 2027‑10-10 |
| **Gate 9** | Phase Nine pricing model validated ✅ | Strategist + CFO | 2027‑11-05 |

---

## SUCCESS METRICS (Post-Full Roadmap)

| Metric | Target | Measurement |
|---|---|---|
| **GST reconciliation time per firm** | < 3 hours (vs. manual 3+ days) | Time-to-first-Table-4 from upload start |
| **Match accuracy (eligible)** | > 95% of invoices matched-eligible | Verdict distribution on real client data |
| **Manual review rate** | < 10% of invoices require review | Exception count / total invoices |
| **Client onboarding time** | < 1 hour to first reconciliation | From signup to first POST /api/gst/itc-recon |
| **Audit log completeness** | 100% of significant actions logged | Audit log coverage vs. event count |
| **SOC 2 readiness score** | ≥ 90/100 after Phase Six | Readiness dashboard update |
| **ISO 27001 certification readiness** | Timeline defined, gaps documented | `iso-27001-readiness.md` timeline section |
| **Free-to-Pro conversion** | 20% of free-tier users upgrade within 60 days | Funnel analysis |
| **AI copilot usage adoption** | > 30% of reconciliations use AI explanation | Logs: AI explanation requests / total reconciliations |

---

*Roadmap generated from `AEROLEXA_AUDIT.md` baseline. No infrastructure replaced unnecessarily. All phases build on existing production‑grade foundations (GST engine, auth guards, data inventory, legal compliance suite).*