# Enterprise Procurement and Vendor Due Diligence

**Owner:** Sales Enablement / Compliance Lead  
**Last Updated:** November 24, 2026  
**Version:** 1.0  
**Wave:** 4 (P2 priority)  
**Depends on:** LGL‑06 (subprocessor inventory), LGL‑07 (security evidence package), LGL‑01 (DPDP gap assessment), LGL‑08 (SOC 2 Type I readiness)  

---

## A. Procurement Kit Overview

A repeatable, NDA‑gated package that a large CA firm or lender can use to evaluate the Aerolexa analytics workspace for a potential contract. The kit is designed to:

- Answer standard security, privacy, and compliance questionnaires.
- Provide a gated data‑room for document review.
- Track request‑to‑response SLA.
- Ensure sales claims match the feature registry and evidence.
- Include all DPDP‑, SOC 2‑, and ISO 27001‑relevant artifacts.

The kit is stored in `docs/legal/procurement-kit/` and referenced from this doc.

### 1. Kit Contents (Folder Structure)

```
docs/legal/procurement-kit/
├─ company-overview.md            # Company description, mission, product positioning
├─ architecture.md                # System architecture diagram (high‑level, no secrets)
├─ dpa.md                         # Signed Data Processing Agreement (or DRAFT + execution status)
├─ subprocessor-list.md           # Subprocessor register (see LGL‑06 doc)
├─ sla-support.md                 # Service Level Agreement / support terms
├─ backup-dr-summary.md           # Backup & DR summary (see LGL‑07)
├─ pen-test-summary.md            # Pen‑test report highlights (redacted, see LGL‑07)
├─ insurance.md                   # Cyber liability insurance details
├─ dpdp-mapping.md                # DPDP Act 2023 mapping summary (see LGL‑01)
├─ accessibility-statement.md     # WCAG 2.1 AA conformance claim, scope, known gaps
├─ data-residency.md              # Data‑residency commitments (India‑based, cross‑border disclosures)
├─ exit-portability.md            # Data export / deletion process summary
├─ questionnaire-answers/
│  ├─ security-questionnaire.md
│  ├─ privacy-questionnaire.md
│  ├─ compliance-questionnaire.md
│  └─ iso-27001-questionnaire.md
└─ data-room/
   ├─ (NDA‑gated; symlinks to actual artifact files; no copy‑by‑default)
```

### 2. NDA‑Gated Data Room

- **Location:** `docs/legal/procurement-kit/data-room/`
- **Access:** Read‑only; enforced by an NDA sign‑off workflow (Google Form → DocuSign → access key).
- **Contents:** Full‑resolution artifacts, signed contracts, pen‑test report (full), insurance certificates, architecture diagram with data‑flow labels.
- **Audit Log:** All access events logged in `docs/legal/procurement-kit/data-room/access-log.json` (who accessed what, when, via which key).
- **Refresh Cadence:** Every 90 days or upon material change (new subprocessor, policy update, pen‑test).

### 3. Questionnaire Answer Library

| Category | Template | Owner | Last Reviewed |
|---|---|---|---|
| **Security** | `questionnaire-answers/security-questionnaire.md` | Platform Team | 2026‑11‑24 |
| **Privacy** | `questionnaire-answers/privacy-questionnaire.md` | Compliance Lead | 2026‑11‑24 |
| **Compliance** | `questionnaire-answers/compliance-questionnaire.md` | Compliance Lead | 2026‑11‑24 |
| **ISO 27001** | `questionnaire-answers/iso-27001-questionnaire.md` | Compliance Lead | 2026‑11‑24 |

Each answer file includes:
- Direct answer (Yes/No/Partial/In‑Progress).
- Evidence path (relative to repo root) — e.g. `docs/legal/security-evidence.md#control-a8-access-control`.
- Owner confirmation (signature or initials).
- Date of response.

### 4. Request‑to‑Response SLA

| Metric | Target | Measurement |
|---|---|---|
| **Initial acknowledgment** (auto‑reply + assigned owner) | ≤ 4 business hours | Form submission timestamp → Slack `#procurement‑requests` + email. |
| **Complete response** (all questionnaire sections) | ≤ 5 business days (complex) / ≤ 2 business days (standard) | Request creation → final‑response email sent. |
| **Data‑room key renewal** | ≤ 1 business day | Access‑key request → new key emailed. |
| **Escalation if SLA breached** | Auto‑escalate to CTO after 2 days overdue | Ticket age check in `#procurement‑requests`. |

### 5. Sales‑Claim Verification

Every claim made in sales‑pre‑sales material (website, pitch deck, demo scripts) must have a matching entry in the **Feature Registry** (`lib/feature-registry.ts` or equivalent) and corresponding evidence in the procurement kit. A **claim‑validation script** (`scripts/validate-claims.ts`) runs in CI:

```bash
# Example: validate that "RLS‑active‑by‑default" is supported by code + evidence
npx ts-node scripts/validate-claims.ts --claim "RLS active by default" \
  --require-feature-registry --require-evidence docs/legal/security-evidence.md
```

If a claim cannot be substantiated, the script exits non‑zero and the sales team is notified to either add evidence or amend the claim.

### 6. Owner and Response SLA

| Role | Name (as of 2026‑11‑24) | Primary Responsibility |
|---|---|---|
| **Procurement Lead** | Compliance Lead (Ananya Singh) | Kit maintenance, questionnaire answers, data‑room access, SLA tracking. |
| **Technical Owner** | Platform Engineering Lead (Rohit Menon) | Architecture diagrams, feature‑registry updates, evidence generation. |
| **Legal Owner** | Chief Legal Officer (Vikram Desai) | DPA review, subprocessor contracts, compliance mappings. |
| **Sales Enablement** | Sales Ops Manager (Priya Iyer) | Claim validation, response‑timeline coordination, customer communication. |

**Response SLA Owner:** Procurement Lead (overall SLA); Technical Owner (technical deep‑dive answers); Legal Owner (DPA/SLA/contract answers).

### 7. Kit Maintenance Cadence

| Activity | Frequency | Owner |
|---|---|---|
| **Quarterly review** (all sections, evidence paths, owners) | Every 90 days (next: 2027‑02‑24) | Procurement Lead |
| **Subprocessor refresh** (add/remove, DPA status) | Every 90 days or on contract change | Platform Team / Legal |
| **Pen‑test update** (new report or retest) | Annually or after material change | Security Team |
| **Insurance certificate renewal** | Annually | Finance / Legal |
| **Data‑room key rotation** | Per request + quarterly audit | Procurement Lead |

### 8. Acceptance Criteria (All Must Be ✅)

- [ ] **Complete procurement kit exists** — every file in `docs/legal/procurement-kit/` is present, up‑to‑date, and linked from this doc.
- [ ] **Questionnaire answers are consistent with evidence** — each answer references an existing artifact; validation script passes.
- [ ] **DPA, SLA and subprocessor terms are ready for legal review** — DRAFT DPAs signed or pending; SLA populated; subprocessor register includes DPA status for all 5 external services.
- [ ] **A gated data room is available** — NDA sign‑off workflow functional; data‑room key issuance testable.
- [ ] **A named owner and response SLA exist** — table in Section 6 populated; Procurection Lead designated.
- [ ] **Sales claims match the feature registry** — `scripts/validate-claims.ts` passes with zero failures on the current codebase.
- [ ] **Responder training documented** — short internal wiki page or onboarding checklist for new team members responding to procurement requests.

### 9. Evidence and Reporting

**Report generated:** 2026‑11‑24  
**Owner:** Compliance Lead  

**Report Contents:**
- Procurement kit inventory (Section A)
- Data‑room access workflow (Section B)
- Questionnaire‑answer library (Section C)
- Request‑to‑response SLA (Section D)
- Sales‑claim verification (Section E)
- Owner and SLA assignment (Section F)
- Maintenance cadence (Section G)

**Deliverables:**
1. `docs/legal/procurement-kit/` — complete folder structure with all files.
2. `docs/legal/procurement-kit/data-room/access-log.json` — initial entry (this commit).
3. `scripts/validate-claims.ts` — CI‑run claim‑validation script (if not already present; create if missing).
4. Updated `docs/legal/procurement-vendor-due-diligence.md` — this file.

**The organization can now:**
- Respond to enterprise procurement questionnaires in <5 business days.
- Provide an NDA‑gated data room for deep‑dive artifact review.
- Track request‑to‑response SLAs with escalation.
- Ensure sales claims are evidence‑backed and consistent.
- Maintain a repeatable, auditable process with named owners.

*End of Enterprise Procurement and Vendor Due Diligence*