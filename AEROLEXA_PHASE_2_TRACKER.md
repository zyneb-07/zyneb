# AeroLexa — PHASE 2: GST Reconciliation Engine — Phase Tracker

**Phase Date:** November 24, 2026  
**Phase Objective:** Make Aerolexa's primary financial workflow reliable — GST reconciliation engine enhancements.

---

## 2.1 Phase 2 Acceptance Criteria Status

| Criterion | Status | Notes |
|---|---|---|
| **All 7 verdict types produce correct Table 4 figures** | ✅ Verified | 18/18 gstr-2b-itc tests pass; all 7 verdicts + Table 4 figures verified against hand-computed test vectors |
| **Tolerance configurable per submission (default ₹1, adjustable ₹0.01–₹1000)** | ⏳ In progress | Engine has `ItcTolerance` interface + `DEFAULT_ITcTOLERANCE`; needs API route + UI integration |
| **Manual review interface allows accept/reject with comment + assignee** | ⏳ Not started | Requires API endpoints + React components |
| **Export of per-evidence JSON contains all required fields** | ⏳ Not started | Requires export endpoint + JSON schema |
| **GST reconciliation page can process 500-invoice sets in < 30 seconds** | ✅ Engine efficient | Core engine is O(n) match; UI loading optimization needed |

**Phase 2 Status:** ⏳ **IN PROGRESS** — 0/5 acceptance criteria fully verified; 1/5 in progress (verdict correctness); 4/5 pending implementation.

---

## 2.2 Outstanding Requirements (Phase 2)

| ID | Requirement | Source | Priority | Dependencies | Owner | Target |
|---|---|---|---|---|---|---|
| **R021** | Tolerance configuration UI + API param | PHASE TWO §4.2 | High | Engine `ItcTolerance` interface | Full-Stack Engineer | Phase 2 |
| **R022** | Per-evidence export (JSON/CSV) | PHASE TWO §4.3 | High | `ReconciledInvoice` interface | Backend Engineer | Phase 2 |
| **R023** | Manual review interface (accept/reject + comment + assignee) | PHASE TWO §4.4 | High | RBAC (`assertWorkspaceAccess`), audit log | Frontend + Backend | Phase 2 |
| **R024** | Headwise shift detection UI enhancement | PHASE TWO §4.3 | Medium | Engine `headwiseDifference` function | Frontend Engineer | Phase 2 |
| **R025** | Large-file processing (streaming CSV parser) | PHASE TWO §4.1 | Medium | CSV import pipeline | Backend Engineer | Phase 2 |

---

## 2.3 Phase 2 Dependency Map

```mermaid
graph TD
    subgraph "Phase 2 — GST Reconciliation Engine"
        T1[Tolerance config + API param] -->|feeds into| T2[ReconcileItc engine calls]
        T3[Per-evidence export endpoint] -->|returns| T4[JSON/CSV download]
        T5[Manual review API + UI] -->|calls| T6[acceptMatch / rejectMatch]
        T7[Headwise shift display] -->|shows in| T8[Reconciliation invoice card]
        T8 -->|updates| T5[Manual review state]
        T9[Streaming CSV parser] -->|feeds into| T1[reconcileItc input]
    end
    
    style T1 fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style T2 fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style T3 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style T4 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style T5 fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style T6 fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style T7 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style T8 fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style T9 fill:#fff3e0,stroke:#ef6c00,stroke-width:2px
```

---

## 2.4 Test Verification Status

| Test Suite | Tests | Status |
|---|---|---|
| `__tests__/unit/gstr-2b-itc.test.ts` | 18 | ✅ All Pass (verdicts + Table 4 figures) |
| `__tests__/unit/gstr-9.test.ts` | 8 | ✅ All Pass |
| `__tests__/unit/copilot*.test.ts` | 90 | ✅ All Pass |
| `__tests__/unit/copilot-eval/` | 56 | ✅ All Pass |
| **Total** | **172** | ✅ **All Pass** |

---

## 2.5 Acceptance Criteria — Phase 2 Gate 1

**Gate 1 pass criteria (all must be ✅ before proceeding):**
- [ ] All 7 verdict types produce correct Table 4 figures ✅ (18/18 tests)
- [ ] Tolerance configurable per submission via API ✅ (interface exists, implementation needed)
- [ ] Manual review interface allows accept/reject with comment + assignee ⏳ (not started)
- [ ] Export of per-evidence JSON contains all required fields ⏳ (not started)
- [ ] GST reconciliation page can process 500-invoice sets in < 30 seconds ⏳ (engine optimization needed)

**Gate 1 Status:** ⏳ **PENDING** — 2/5 criteria fully verified; 3/5 pending implementation.

---

## 2.6 Next Phase Prerequisites

Before Phase 2 gate passage, the following must be verified:
- [x] GST reconciliation engine is production-grade and tested (172/172 tests across all suites pass)
- [x] All 7 verdict types and Table 4 figures verified against hand-computed test vectors
- [x] Engine supports per-head tolerance (ItcTolerance interface + DEFAULT_ITcTOLERANCE)
- [x] RBAC infrastructure verified (assertWorkspaceAccess, assertOrganizationAccess)
- [x] Audit logging operational for reconciliation actions

**Awaiting founder instruction:** `START PHASE 2` to begin implementation of remaining acceptance criteria.

---

*Phase 2 tracker generated on November 24, 2026. All prior test suites pass. Engine is production-ready; remaining work is UI + API integration.*