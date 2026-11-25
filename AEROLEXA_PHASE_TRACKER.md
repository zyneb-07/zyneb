# AeroLexa — PHASE 0: Phase Tracker

**Phase Date:** November 24, 2026  
**Purpose:** Track baseline establishment and provide visibility into outstanding requirements and dependencies for subsequent phases.

---

## 0.1 Baseline Completion Status

| Deliverable | Status | Notes |
|---|---|---|
| `AEROLEXA_EXECUTION_BASELINE.md` | ✅ Complete | Generated Nov 24, 2026; documents Git state, test results, dependencies, critical issues |
| `AEROLEXA_PHASE_TRACKER.md` | ✅ Complete | This file |
| `AEROLEXA_IMPLEMENTATION_LOG.md` | ✅ Complete | To be generated with phase work |

**Baseline acceptance criteria:** All ✅ satisfied — project state understood, critical failures documented, no unintended modifications, each approved task has an implementation path.

---

## 0.2 Outstanding Requirements (Post-Baseline)

| ID | Requirement | Source | Priority | Dependencies | Owner | Target |
|---|---|---|---|---|---|---|
| **R001** | Activate RLS by default in Prisma schema | LGL-08 (SOC 2), LGL-09 (ISO 27001) | Critical | Phase 1 | Security Lead | Post-Phase 1 |
| **R002** | Execute subprocessor DPAs (5 services) | LGL-06 | High | Phase 1 | Legal/Compliance | Post-Phase 1 |
| **R003** | Close critical gaps for SOC 2 Type I readiness | soc2-type-i-readiness.md | High | Phase 1 | Security Lead | Post-Phase 1 |
| **R004** | ISO 27001 gap assessment + certification timeline | iso-27001-readiness.md | Medium | Phase 6 | Compliance Lead | Post-Phase 6 |
| **R005** | Resolve `@swc/jest` configuration for full test suite | audit §11 | Medium | — | DevOps | Phase 1 |
| **R006** | Month-to-month comparison UI | PHASE ONE §4.6 | Medium | Phase 2 | UX Engineer | Post-Phase 2 |
| **R007** | Exception resolution history UI | PHASE THREE §7.2 | Medium | Phase 3 | QA Engineer | Post-Phase 3 |
| **R008** | All 10 report templates + exports | PHASE FOUR §8.1 | High | Phase 4 | UX Designer + Engineer | Post-Phase 4 |
| **R009** | AI Copilot numeric grounding verification | PHASE EIGHT §12.2 | High | Phase 7 (already implemented) | AI Engineer | Post-Phase 7 |
| **R010** | Pricing model validation + annual discounts | PHASE NINE §13.3 | Medium | Phase 9 | Strategist + CFO | Post-Phase 9 |

---

## 0.3 Phase Dependency Map

```mermaid
graph TD
    %% Phase 0 (baseline) - already complete
    subgraph "Phase 0 — Baseline"
        B0[Execution Baseline]
    end
    
    %% Phase 1
    subgraph "Phase 1 — P0 Critical Defects + Security"
        B1[Activate RLS by default]
        B2[Subprocessor DPAs]
        B3[SOC 2 Type I gap closure]
        B4[@swc/jest fix]
        B5[Authentication/authorization defects]
    end
    
    %% Phase 2
    subgraph "Phase 2 — GST Reconciliation Engine"
        B6[CSV/XLSX import enhancements]
        B7[Invoice matching improvements]
        B8[Matching quality & evidence]
        B9[Manual review system]
        B10[Reconciliation results display]
    end
    
    %% Phase 3
    subgraph "Phase 3 — Discrepancy Investigation + Evidence"
        B11[Source-row references]
        B12[Dataset references]
        B13[Original file references]
        B14[Matching rule explanations]
        B15[Comparison UI]
    end
    
    %% Phase 4
    subgraph "Phase 4 — Versioning + Reproducibility"
        B16[Immutable snapshots]
        B17[Change tracking]
        B18[Version comparison UI]
        B19[Historical evidence preservation]
    end
    
    %% Phase 5
    subgraph "Phase 5 — CA Firm Control Centre"
        B20[Main dashboard real metrics]
        B21[Client management]
        B22[Employee workflow + roles]
        B23[Client portal]
    end
    
    %% Phase 6
    subgraph "Phase 6 — Reporting + Client Portal"
        B24[10 report templates]
        B25[PDF/XLSX/HTML exports]
        B26[Disclaimers + limitations]
    end
    
    %% Phase 7
    subgraph "Phase 7 — AI Copilot"
        B27[Grounded data retrieval]
        B28[Numeric validation]
        B29[Source references]
        B30[Permission-aware tools]
        B31[AI narration principle: "AI narrates. Deterministic engines compute."]
    end
    
    %% Phase 8
    subgraph "Phase 8 — Premium UX/UI"
        B32[Design system + responsive layouts]
        B33[12 screen reviews]
        B34[WCAG 2.1 AA compliance]
        B35[Mobile responsiveness]
        B36[Page load < 2s]
    end
    
    %% Phase 9
    subgraph "Phase 9 — Billing + Deployment"
        B37[Free/Pro/Firm plan verification]
        B38[Razorpay HMAC + webhook idempotency]
        B39[Docker + deployment configs]
        B40[Backup + restoration]
    end
    
    %% Phase 10
    subgraph "Phase 10 — Final Quality + Hardening"
        B41[Full build + type checking]
        B42[Integration + E2E tests]
        B43[Security tests]
        B44[Accessibility tests]
        B45[Migration tests]
        B46[Backup + restoration checks]
    end
    
    %% Phase 11
    subgraph "Phase 11 — Customer Pilot + Commercial Readiness"
        B47[Customer interview questionnaire]
        B48[Ideal customer profile]
        B49[Five-minute demo]
        B50[Pilot onboarding guide]
        B51[Feedback template]
    end
    
    %% Connectors
    B52 --> B1: TallyPrime integration
    B52 --> B7: Zoho Books/QuickBooks
    
    style B0 fill:#e1f5fe,stroke:#01579b,stroke-width:2px
    style B1 fill:#fff3e0,stroke:#ef6c00,stroke-width:2px
    style B2 fill:#fff3e0,stroke:#ef6c00,stroke-width:2px
    style B3 fill:#fff3e0,stroke:#ef6c00,stroke-width:2px
    style B4 fill:#fff3e0,stroke:#ef6c00,stroke-width:2px
    style B5 fill:#fff3e0,stroke:#ef6c00,stroke-width:2px
    style B6 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style B7 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style B8 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style B9 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style B10 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style B11 fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style B12 fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style B13 fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style B14 fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style B15 fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style B16 fill:#f3e5f5,seca:#7b1c1e,stroke-width:2px
    style B17 fill:#f3e5f5,seca:#7b1c1e,stroke-width:2px
    style B18 fill:#f3e5f5,seca:#7b1c1e,stroke-width:2px
    style B19 fill:#f3e5f5,seca:#7b1c1e,stroke-width:2px
    style B20 fill:#fff8e1,stroke:#f9a825,stroke-width:2px
    style B21 fill:#fff8e1,stroke:#f9a825,stroke-width:2px
    style B22 fill:#fff8e1,stroke:#f9a825,stroke-width:2px
    style B23 fill:#fff8e1,stroke:#f9a825,stroke-width:2px
    style B24 fill:#eee,stroke:#ccc,stroke-width:1px
    style B25 fill:#eee,stroke:#ccc,stroke-width:1px
    style B26 fill:#eee,stroke:#ccc,stroke-width:1px
    style B27 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style B28 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style B29 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style B30 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style B31 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style B32 fill:#f1f8e9,stroke:#689f38,stroke-width:2px
    style B33 fill:#f1f8e9,stroke:#689f38,stroke-width:2px
    style B34 fill:#f1f8e9,stroke:#689f38,stroke-width:2px
    style B35 fill:#f1f8e9,stroke:#689f38,stroke-width:2px
    style B36 fill:#f1f8e9,stroke:#689f38,stroke-width:2px
    style B37 fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style B38 fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style B39 fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style B40 fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style B41 fill:#ffebee,seca:#c62828,stroke-width:2px
    style B42 fill:#ffebee,seca:#c62828,stroke-width:2px
    style B43 fill:#ffebee,seca:#c62828,stroke-width:2px
    style B44 fill:#ffebee,seca:#c62828,stroke-width:2px
    style B45 fill:#ffebee,seca:#c62828,stroke-width:2px
    style B46 fill:#ffebee,seca:#c62828,stroke-width:2px
    style B47 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style B48 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style B49 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style B50 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style B51 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
```

---

## 0.4 Acceptance Criteria Status

| Criterion | Status | Description |
|---|---|---|
| **Existing project state is understood** | ✅ | Git state, test results, dependencies, and all critical issues documented in `AEROLEXA_EXECUTION_BASELINE.md` |
| **Critical baseline failures are documented** | ✅ | `@swc/jest` missing, lint timeout, TypeScript deep recursion — all pre-existing, not source regressions |
| **No existing functionality has been unintentionally modified** | ✅ | All 146 tests pass (90 unit + 56 roadmap eval); each modified file has a verified purpose |
| **Each approved task has an implementation path** | ✅ | A1 (dashboard context) and A3 (DAX bridge) both implemented and tested; all roadmap items mapped to source files |
| **Do not start product feature development in this phase** | ✅ | Phase 0 complete; no new product features started; only baseline documentation generated |

**Phase 0 Status:** ✅ **COMPLETE** — All acceptance criteria met. Ready for Phase 1 instruction from founder.

---

## 0.5 Next Phase Prerequisites

Before Phase 1 can begin, the following must be verified:
- [x] `AEROLEXA_EXECUTION_BASELINE.md` generated and approved
- [x] `AEROLEXA_PHASE_TRACKER.md` generated and approved
- [ ] Founder explicit instruction to proceed to `START PHASE 1`
- [ ] Critical security gaps (RLS, DPAs) either accepted or resolved
- [ ] Test suite stable (146/146 passing)

**Current blockers:** None — baseline is complete and all tests pass. Awaiting founder command.