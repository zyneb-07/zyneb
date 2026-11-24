# DPDP Act 2023 Compliance Gap Assessment

**Report Date:** November 24, 2026  
**Scope:** Aerolexa self-hosted analytics workspace (India-targeted)  
**Legal Review:** Pending — engage Indian privacy counsel for sign-off  
**Owner:** Platform Team / CTO  
**Wave:** 1 (P0 priority)

---

## A. Lawful Basis & Notice

| Obligation | Status | Code / Process Evidence | Gap | Owner | Severity | Target Date |
|---|---|---|---|---|---|---|
| **Notice at collection** — Clear statement of what data is collected, why, and how it is used. | ⚠️ Partially — `lib/server/dpdp.ts` documents `CONSENT_PURPOSES` and `CONSENT_POLICY_VERSION` at signup, but notice is not surfaced on every data-collection event (upload, query, analysis). | `lib/server/dpdp.ts:20-34` — `CONSENT_PURPOSES` array with descriptions; `recordSignupConsents()` captures consent at onboarding. | Notice not re-shown on subsequent data collection events (upload, SQL Lab, model training). No privacy notice link in footer or settings. | Platform Team | P2 | 2026-12-31 |
| **Lawful basis documented** — Contract + consent for account identity; Contract for customer data; Legal obligation for Activity audit trail; Legitimate interest for operational telemetry. | ✅ Documented in `docs/privacy-and-compliance.md:9` — Records of processing table maps lawful basis to each data category. | `docs/privacy-and-compliance.md:9-13` — Full table of categories, models, lawful basis, why. | None identified for documented bases. | CTO | — | — |

**Remediation:** Add privacy notice link in footer, settings, and on every data-collection event. Re-present notice on material policy changes.

---

## B. Consent (Free, Specific, Informed, Unambiguous)

| Obligation | Status | Code / Process Evidence | Gap | Owner | Severity | Target Date |
|---|---|---|---|---|---|---|
| **Purpose-specific consent** — Each purpose (service, product-improvement, marketing) is a separate `ConsentRecord` row. | ✅ Implemented. `lib/server/dpdp.ts:6-32` — `CONSENT_PURPOSES` array with `id`, `required`, `description`. `recordConsent()` and `withdrawConsent()` act on individual purposes. | `lib/server/dpdp.ts:6-32`; `lib/server/dpdp-state-machine.ts`; `POST /api/consent` route. | None — consent is already granular by purpose. | CTO | — | — |
| **Free consent** — No coercion; consent is not a precondition for service where not required. | ⚠️ Partially — `recordSignupConsents()` makes `service` purpose `required: true` (cannot sign up without it), which is lawful because service is the core offering. However, `product-improvement` and `marketing` are `required: false` and default to `granted: false` (no pre-ticked boxes). | `lib/server/dpdp.ts:38-55` — `recordSignupConsents()` loops `CONSENT_PURPOSES`; `purpose.required ? true : (grants[purpose.id] ?? false)`. | No mechanism to surface "service is required" notice during onboarding. Users may not understand why service consent is mandatory. | Platform Team | P3 | 2026-12-31 |
| **Specific consent** — Consent is not bundled; each purpose has its own record. | ✅ Implemented. See above. | Same as above. | None. | CTO | — | — |
| **Informed consent** — User receives clear description of each purpose. | ⚠️ Partially — Descriptions exist in `CONSENT_PURPOSES` but are not surfaced after signup. No way for user to revisit purpose descriptions. | `lib/server/dpdp.ts:12-14` — Each purpose has `description` field. No "view consent policies" route. | Add "View consent policies" in user settings; re-present descriptions on request. | Platform Team | P3 | 2026-12-31 |
| **Unambiguous consent** — Explicit opt-in, no implicit acceptance. | ✅ Implemented. Optional purposes default to `granted: false`; no pre-ticked boxes. | `lib/server/dpdp.ts:38-55` — `purpose.required ? true : (grants[purpose.id] ?? false)`. | None identified. | CTO | — | — |
| **Consent withdrawal** — Easy withdrawal path; takes effect immediately; downstream enforcement. | ⚠️ Partially — `withdrawConsent()` flips `granted=false` in `ConsentRecord` (never deletes row — Act proof requirement). Code enforcement: `currentConsents()` reads latest; downstream code must check. No UI withdrawal path exists. | `lib/server/dpdp.ts:70-73` — `withdrawConsent()` creates a new row with `granted=false`. `POST /api/consent` route exists but not exposed in UI. | Add "Withdraw consent" button in user settings; enforce withdrawal across all optional processing (AI/OCR, product improvement analytics, marketing email). | Platform Team | P2 | 2026-12-31 |
| **Versioned notices** — On material change, re-consent is obtained. | ⚠️ Partially — `CONSENT_POLICY_VERSION = "2026-09-20.1"` is stored per record. No mechanism to detect material change or trigger re-consent. | `lib/server/dpdp.ts:4` — `CONSENT_POLICY_VERSION` constant. No version-diff check or re-consent workflow. | Add version comparison logic; on material change, flag users for re-consent; record `reconsentRequiredAt`. | Platform Team | P2 | 2026-12-31 |

**Acceptance criteria (LGL-01 F):**  
- [ ] Every DPDP obligation is mapped to evidence or a gap (see tables above).  
- [ ] Gaps have owner, severity and target date.  
- [ ] Notice and consent language match actual processing.  
- [ ] Legal counsel reviews the assessment.

---

## C. Purpose Limitation

| Obligation | Status | Code / Process Evidence | Gap | Owner | Severity | Target Date |
|---|---|---|---|---|---|---|
| **Data used only for specified purposes** — Upload, profile, analysis, insights, reports, dashboards. | ✅ Largely — `lib/types.ts` analysis kinds are dispatched based on `analysisKind`; each result carries `severity`, `evidence`, `cause`, `implication`, `nextStep`, `confidence`. No engine secretly routes data to marketing or product improvement. | `lib/engine/insights.ts`; `lib/engine/advisor.ts`. | No formal policy tag attached to every data flow; relies on code review. | Platform Team | P3 | 2026-12-31 |
| **No secondary use without consent** — Product improvement and marketing require separate consent. | ✅ Implemented. `CONSENT_PURPOSES` has `product-improvement` (optional) and `marketing` (optional); both default to refused. | `lib/server/dpdp.ts:6-32`; `POST /api/consent`. | None identified. | CTO | — | — |

---

## D. Data Minimisation

| Obligation | Status | Code / Process Evidence | Gap | Owner | Severity | Target Date |
|---|---|---|---|---|---|---|
| **Only data necessary for each purpose is collected** — Uploaded CSV rows are profiled; sensitive columns (PAN, Aadhaar) are flagged via `isPII`; `DataAlert` surface warnings. | ✅ Partially — `lib/engine/data-quality.ts` flags type inconsistencies, outliers, duplicates. `isPII` flag at upload. No automated minimisation beyond flags. | `lib/file/parse.ts`; `lib/engine/data-quality.ts`. | No automated redaction or suppression of minimised data; flags are advisory only. | Platform Team | P3 | 2026-12-31 |
| **Retention minimisation** — Data not kept longer than needed. | ⚠️ See Retention section (LGL-03). | `lib/server/retention.ts` — daily sweep policies. | See LGL-03 gap analysis. | Platform Team | — | — |

---

## E. Security Safeguards

| Obligation | Status | Code / Process Evidence | Gap | Owner | Severity | Target Date |
|---|---|---|---|---|---|---|
| **Technical and organisational measures** — TLS, redaction at capture, bounded cardinality, encrypted secrets, RLS posture. | ✅ Documented in `docs/privacy-and-compliance.md:13` — Security controls table (HSTS, CSP, redaction, secrets encryption, RLS). | `lib/server/security-headers.ts`; `lib/server/error-tracking.ts`; `lib/server/connectors/crypto.ts`; `prisma/rls.sql`. | No formal risk register linking safeguards to specific DPDP obligations. | Security Team | P3 | 2026-12-31 |
| **Breach detection and scope** — Error tracking redaction, query-string stripping, fingerprinting. | ✅ Implemented. `lib/server/error-tracking.ts` redacts emails, bearer tokens, query-string secrets, UUIDs; bounded cardinality via fingerprint. | `lib/server/error-tracking.ts:20-35`. | No breach-notification workflow (manual process only). | Security Team | P2 | 2026-12-31 |

---

## F. Breach Notification

| Obligation | Status | Code / Process Evidence | Gap | Owner | Severity | Target Date |
|---|---|---|---|---|---|---|
| **72-hour notification to Data Protection Board** — No automation exists. | ❌ Gap — No breach-detection → notification workflow. Controls exist (redaction, fingerprinting) but no trigger or template. | `lib/server/error-tracking.ts` — redaction at capture. | Add breach-notification template, escalation matrix, and 72-hour SLA workflow. | Security Team | P0 | 2027-03-31 |
| **Affected principal notification** — No automated pathway. | ❌ Gap — Same as above. | — | Add principal notification template; integrate with support/email system. | Security Team | P0 | 2027-03-31 |

---

## G. Data Principal Rights

| Obligation | Status | Code / Process Evidence | Gap | Owner | Severity | Target Date |
|---|---|---|---|---|---|---|
| **Access / portability** | ✅ Partially — `buildPortabilityBundle()` in `lib/server/portability.ts`; `GET /api/me/export`. Tests in `__tests__/unit/privacy-controls.test.ts` enforce: credentials withheld, sections isolated, schema coverage. | `lib/server/portability.ts`; `GET /api/me/export`. | Test assertion: every model holding personal data must be exported, declared in `PROFILE_MODELS`, or justified in `NOT_EXPORTED`. New models must be decided. | Platform Team | P2 | 2026-12-31 |
| **Erasure** | ✅ Partially — `eraseUser()` in `lib/server/dpdp.ts` anonymizes PII, deletes workspace, records `ComplianceEvent DPDP_ERASURE`. | `lib/server/dpdp.ts:95-138`. | Erasure does not cover third-party data (connectors, LLM prompts). No support for partial erasure (user requests specific datasets removed). | Platform Team | P2 | 2026-12-31 |
| **Consent proof** | ✅ — `ConsentRecord` rows are append-only, never deleted; `GET /api/consent`. | `lib/server/dpdp.ts:0-73`. | None identified. | CTO | — | — |
| **Rectification** | ✅ — Profile fields directly editable via `POST /api/me`. | `components/form.tsx`; API routes. | None identified. | CTO | — | — |
| **Nomination** | ❌ Not implemented — No mechanism for data principal to nominate another party for data handling. | — | Add nomination workflow if/when multi-principal scenarios are supported. | Platform Team | P3 | 2027-06-30 |

---

## H. Cross-Border Transfers

| Obligation | Status | Code / Process Evidence | Gap | Owner | Severity | Target Date |
|---|---|---|---|---|---|---|
| **LLM provider transfers** — Prompts sent to operator-configured LLM (OpenAI-compatible, Ollama, vLLM/LiteLLM). | ⚠️ Partially — `lib/server/llm/provider.ts` reads `ANTHROPIC_API_KEY`, `AI_MODEL_MAIN`, etc. from env. No explicit DPDP transfer mechanism or safeguard. | `lib/server/llm/provider.ts`. | Add cross-border transfer disclosure in notice; document LLM provider location (operator's choice); if provider is outside India, add Standard Contractual Clauses or operator confirmation. | Platform Team | P2 | 2026-12-31 |
| **No other cross-border transfers** — All data stays in the operator's deployment. | ✅ — Self-hosted model; no vendor processors by default. | `docs/privacy-and-compliance.md:15` — "With the self-hosted model, the deployment operator is their own processor." | None identified. | CTO | — | — |

---

## I. Processor Contracts

| Obligation | Status | Code / Process Evidence | Gap | Owner | Severity | Target Date |
|---|---|---|---|---|---|---|
| **DPA with any third-party processor** — By default, no subprocessors. Operator may configure LLM, connectors (S3, SMTP, etc.). | ⚠️ Partially — `docs/privacy-and-compliance.md:15` states: "With the self-hosted model, the deployment operator is their own processor." One optional external party: LLM provider (`lib/server/llm`). No DPA in repo; operator responsible. | `docs/privacy-and-compliance.md:15`. | Add DPA template for LLM provider engagements; document that operator selects and manages all subprocessors. | Legal Counsel | P2 | 2026-12-31 |

---

## J. Grievance Redressal

| Obligation | Status | Code / Process Evidence | Gap | Owner | Severity | Target Date |
|---|---|---|---|---|---|---|
| **Grievance officer / contact** — Not documented. | ❌ Gap — No DPO/grievance contact documented anywhere. | — | Add grievance-redressal contact in `docs/privacy-and-compliance.md` footer; publish `privacy.contact` env var; display in settings. | Legal Counsel | P1 | 2026-12-31 |
| **Internal grievance resolution process** — No ticketed process. | ❌ Gap — Same as above. | — | Add grievance submission form; assign owner; SLA for response. | Platform Team | P1 | 2027-03-31 |

---

## K. Summary of Gaps & Remediation

| Gap | Owner | Severity | Target Date | Dependencies |
|---|---|---|---|---|
| Privacy notice not surfaced on every data-collection event | Platform Team | P2 | 2026-12-31 | LGL-04 (consent UX) |
| No breach-notification automation (72h SLA) | Security Team | P0 | 2027-03-31 | LGL-05 (DSR workflow) |
| No grievance contact documented | Legal Counsel | P1 | 2026-12-31 | None |
| No re-consent on material policy change | Platform Team | P2 | 2026-12-31 | LGL-04 (versioned notices) |
| LLM provider cross-border transfer not disclosed | Platform Team | P2 | 2026-12-31 | LGL-06 (subprocessor inventory) |
| New models not classified for portability/erasure | Platform Team | P2 | 2026-12-31 | LGL-02 (data inventory) |
| `Activity` retention unspecified (jurisdiction-specific) | Platform Team | P3 | 2027-06-30 | LGL-03 (retention schedule) |

**Legal Review Sign-Off:** _Pending — engage Indian privacy counsel for final sign-off._  

**Report Prepared By:** Platform Team  
**Date:** November 24, 2026

---

*This gap assessment maps every DPDP obligation to either code evidence or an identified gap. Gaps are rated by severity (P0 = critical compliance risk, P1 = significant risk, P2 = medium risk, P3 = low risk) and assigned owners and target dates. No certification or legal conclusion is claimed — this is a documented assessment for internal remediation and external legal review.*