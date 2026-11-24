# Domain 20 — Legal, Privacy and Enterprise Readiness

**Verified baseline.** `lib/server/dpdp.ts`, `retention.ts`, consent routes, `docs/privacy-and-compliance.md`, `docs/security-and-data.md`, `docs/SECURITY_ASSESSMENT.md`, and `lib/compliance/soc2-controls.ts` exist. `Feedback` and consent models exist. No SOC 2/ISO 27001 certificate or third-party audit evidence is in the repository. The product targets India (DPDP Act 2023) and may process data for customers with cross-border obligations.

Never claim a certification, audit or legal conclusion that has not been issued by the relevant body. Mark gaps honestly.

---

<a id="lgl-01"></a>

### LGL-01 — Perform a DPDP Act 2023 compliance gap assessment

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **LGL-02** · External **Indian privacy counsel** · Wave **1**

**B. Context and repository investigation.** Inspect `dpdp.ts`, consent routes, retention, erasure, `docs/privacy-and-compliance.md`, data models, subprocessors, and log/analytics practices. Map processing purposes: accounting, GST filing, payroll, OCR/AI, analytics, marketing. Identify personal data of data principals (employees, clients, contacts).

**C. Problem definition.** DPDP obligations (notice, consent, purpose limitation, erasure, breach notification, children’s data, significant data fiduciary duties) are not evidenced end to end. Expected behaviour: a documented gap assessment with owners and remediation.

**D. Implementation instructions.** Produce `docs/legal/dpdp-gap-assessment.md` covering: lawful basis/notice, consent (free, specific, informed, unambiguous), purpose limitation, data minimisation, accuracy, storage limitation, security safeguards, breach notification, grievance redressal, data principal rights, cross-border transfer, and processor contracts. Map each to code/process evidence. Rate gaps and assign remediation. Do not treat consent as the basis for everything; identify legitimate uses. Include a data-protection officer/contact.

**E. Testing strategy.** Evidence review per obligation; tabletop for a data-subject request and a breach; verify retention/erasure implementation matches the policy. Legal review sign-off.

**F. Acceptance criteria.**
- [ ] Every DPDP obligation is mapped to evidence or a gap.
- [ ] Gaps have owner, severity and target date.
- [ ] Notice and consent language match actual processing.
- [ ] Breach notification and grievance processes exist.
- [ ] Cross-border transfers are identified.
- [ ] Legal counsel reviews the assessment.

**G. Evidence and reporting.** Report obligation matrix, gaps, remediation, and legal-review status.

---

<a id="lgl-02"></a>

### LGL-02 — Build the data inventory and classification register

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **—** · External **none** · Wave **1**

**B. Context and repository investigation.** Inspect 147 Prisma models, file storage, logs, analytics, backups, third-party integrations and AI/OCR flows. Identify personal, financial, statutory, credentials and derived data. Determine where each category is stored, who accesses it and how long it lives.

**C. Problem definition.** You cannot protect or delete data you have not mapped. Expected behaviour: a maintained inventory with classification, purpose, location, retention, access and transfer.

**D. Implementation instructions.** Create `docs/legal/data-inventory.md` and a machine-readable `data-inventory.json`. Fields: category, examples, classification (public/internal/confidential/restricted), data principals, purpose, systems/models, storage location, encryption, retention, subprocessors, cross-border, owner. Cover logs, backups, support tickets, analytics and AI prompts. Add a CI check that new models are classified or explicitly excluded.

**E. Testing strategy.** Inventory completeness against schema; classification review; seeded new model fails the check. Verify storage claims against code. Privacy review.

**F. Acceptance criteria.**
- [ ] Every model and data store is classified or excluded with reason.
- [ ] Purpose, retention, location and access are recorded.
- [ ] Logs, backups, support and AI flows are included.
- [ ] Cross-border transfers and subprocessors are identified.
- [ ] A CI check prevents unclassified new models.
- [ ] The register has an owner and review date.

**G. Evidence and reporting.** Report categories, coverage, unclassified items, and review status.

---

<a id="lgl-03"></a>

### LGL-03 — Implement and enforce data retention and disposal

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **LGL-02** · External **legal/statutory review** · Wave **2**

**B. Context and repository investigation.** Inspect `retention.ts`, model timestamps, soft deletes, backup retention, object storage lifecycle and audit requirements. Determine whether retention is configurable, applied by job, and whether statutory minimums (tax/audit) override deletion.

**C. Problem definition.** Keeping data forever increases breach impact; deleting too early violates tax/audit law. Expected behaviour: a retention schedule by category, automated enforcement, legal holds and evidence of disposal.

**D. Implementation instructions.** Define retention per category (e.g. books/invoices per statute, support tickets, logs, analytics, OCR images, backups). Implement a scheduled disposal job with dry-run, legal-hold checks, object storage lifecycle and DB deletion/anonymisation. Record disposal counts and certificates without retaining content. Allow tenant-specific policy within legal bounds. Document backup expiry honestly. Add a “do not delete” hold for investigations.

**E. Testing strategy.** Unit: schedule calculation, hold, dry-run. Integration: expired data disposed, retained data untouched. Negative: statutory minimum cannot be shortened. Evidence: disposal log.

**F. Acceptance criteria.**
- [ ] A retention schedule exists per data category.
- [ ] Disposal runs automatically with a dry-run mode.
- [ ] Legal holds and statutory minimums are enforced.
- [ ] Object storage and backups follow the schedule.
- [ ] Disposal evidence is recorded without content.
- [ ] Tenant policy cannot violate legal minimums.

**G. Evidence and reporting.** Report schedule, job results, exceptions, and legal review.

---

<a id="lgl-04"></a>

### LGL-04 — Make consent management specific, revocable and auditable

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **LGL-01** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect consent models, `dpdp.ts`, onboarding, marketing, OCR/AI consent and cookie/analytics. Determine whether consent is bundled, pre-ticked, unbundled by purpose, and whether proof and withdrawal exist.

**C. Problem definition.** Bundled or implied consent is invalid and cannot be proven. Expected behaviour: purpose-specific, granular, timestamped consent with an accessible withdrawal path and downstream enforcement.

**D. Implementation instructions.** Add a consent registry with purpose, notice version, lawful basis, timestamp, actor, method and evidence. Separate essential processing from optional (analytics, AI/OCR transfer, marketing). Provide a preference centre and withdrawal. Enforce withdrawal in code (stop processing, trigger retention/deletion where required). Version notices and re-consent on material change. Never pre-tick optional consent.

**E. Testing strategy.** Unit: purpose granularity, versioning, withdrawal. Integration: withdrawal stops processing. API: read/update. Negative: pre-ticked/bundled consent rejected. Audit: proof retrieval.

**F. Acceptance criteria.**
- [ ] Consent is granular by purpose and never pre-ticked.
- [ ] Notice version and proof are stored.
- [ ] Withdrawal is as easy as granting and takes effect.
- [ ] Optional processing stops on withdrawal.
- [ ] Re-consent occurs on material notice changes.
- [ ] Consent records are auditable.

**G. Evidence and reporting.** Report purposes, registry, enforcement points, tests, and notice changes.

---

<a id="lgl-05"></a>

### LGL-05 — Implement data-subject request workflows end to end

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **LGL-02, LGL-04** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect erasure routes, portability, consent, support, and identity verification. Determine whether access/correction/erasure/portability/nomination requests can be received, verified, fulfilled and evidenced within statutory timelines.

**C. Problem definition.** Ad-hoc emails create legal risk and inconsistent outcomes. Expected behaviour: a single DSR workflow with identity verification, scope, legal holds, fulfilment, and a response record.

**D. Implementation instructions.** Add a DSR model and intake (in-app, email, portal) with request types, verification, due date, assignee and status. Automate data discovery across DB/storage/logs using the inventory. Provide export and erasure actions with legal-hold checks. Record the response and evidence. Handle third-party data and joint-controller cases. Publish a privacy contact and timeline. Do not require disproportionate identity proof.

**E. Testing strategy.** Unit: deadlines, verification, scope. Integration: access/export/erasure flow. Negative: unverified request, legal hold, third-party data. Audit: evidence.

**F. Acceptance criteria.**
- [ ] All DPDP request types are supported.
- [ ] Identity is verified proportionately.
- [ ] Due dates and status are tracked.
- [ ] Fulfilment covers DB, storage and logs where applicable.
- [ ] Legal holds and third-party data are handled.
- [ ] A response record is retained as evidence.

**G. Evidence and reporting.** Report request types, timelines, tests, and unresolved legal questions.

---

<a id="lgl-06"></a>

### LGL-06 — Maintain a subprocessor and third-party inventory

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **LGL-02** · External **vendor contracts** · Wave **2**

**B. Context and repository investigation.** Identify every external service: hosting, database, object storage, email/SMS, payments (Razorpay), AI/LLM, OCR, GSTN/GSP, IRP, DSC, monitoring, analytics, support. Inspect env vars and code calls. Determine whether a DPA and transfer mechanism exist.

**C. Problem definition.** Undisclosed subprocessors violate customer contracts and DPDP notice obligations. Expected behaviour: a complete register with purpose, data categories, location, contract status, security evidence and change notice.

**D. Implementation instructions.** Create `docs/legal/subprocessors.md` with vendor, service, data categories, hosting location, cross-border mechanism, DPA status, security certification, owner and review date. Add a customer-facing list. Require approval before adding a subprocessor and a notice process for material changes. Include AI/OCR explicitly and whether data is used for training. Verify claims with contracts, not marketing pages.

**E. Testing strategy.** Code/env scan to find unregistered external calls. Contract evidence check. Negative: a new outbound domain is flagged. Review by legal/security.

**F. Acceptance criteria.**
- [ ] Every external processor is registered or removed.
- [ ] Data categories, location and transfer mechanism are stated.
- [ ] DPA/contract status is verified.
- [ ] AI/OCR training use is disclosed.
- [ ] A change-notice process exists.
- [ ] The list is customer-visible.

**G. Evidence and reporting.** Report register, gaps, contract evidence, and unregistered calls found.

---

<a id="lgl-07"></a>

### LGL-07 — Assemble a verifiable security evidence package

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **SEC-09, REL-07, LGL-06** · External **advisor review** · Wave **3**

**B. Context and repository investigation.** Inspect security docs, pen-test status, RLS posture, backups, incident response, access reviews and change management. Determine which claims have artifacts and which are assertions.

**C. Problem definition.** Enterprise security reviews stall when evidence is scattered or unverifiable. Expected behaviour: a dated, indexed package mapping controls to evidence.

**D. Implementation instructions.** Build `docs/trust/security-evidence.md` and a gated artifact bundle: architecture/data flow, encryption/key management, access control and reviews, SDLC/change management, vulnerability management, pen-test report/retest, backup/DR drill, incident response and tabletop, subprocessors, DPDP mapping, and business continuity. Each item: control, evidence path, date, owner, limitations. Do not include customer data or secrets. Refresh quarterly.

**E. Testing strategy.** Evidence link/date validation; control-to-artifact mapping completeness; gated access test. Negative: expired evidence is flagged. Advisor review.

**F. Acceptance criteria.**
- [ ] Every claimed control maps to dated evidence or is marked absent.
- [ ] Pen-test, DR and access-review evidence is included where available.
- [ ] Limitations are stated.
- [ ] Gated access is controlled and logged.
- [ ] No customer data/secrets are included.
- [ ] The package is refreshed quarterly.

**G. Evidence and reporting.** Report control matrix, missing evidence, review date, and advisor feedback.

---

<a id="lgl-08"></a>

### LGL-08 — Start SOC 2 Type I readiness with real control ownership

**A. Identity.** Priority **P1** · Complexity **XL** · Depends on **LGL-07, SEC-09, REL-01** · External **SOC 2 auditor** · Wave **4**

**B. Context and repository investigation.** Inspect `lib/compliance/soc2-controls.ts`, security policies, access reviews, change management, incident response, vendor management, and monitoring. Determine which Trust Services Criteria are addressed and whether evidence is generated continuously.

**C. Problem definition.** SOC 2 requires operating controls over a period, not a document set. Expected behaviour: scoped readiness, control owners, evidence automation and an auditor engagement.

**D. Implementation instructions.** Define scope (system, boundaries, complementary user-entity controls). Map TSC (security, availability, confidentiality; add processing integrity/privacy only if in scope) to controls, owners and evidence. Implement automated evidence: access reviews, change tickets, incident logs, backup drills, vulnerability scans, vendor reviews. Close design gaps before the observation window. Engage an auditor for a readiness assessment. Do not claim SOC 2 before a report is issued.

**E. Testing strategy.** Control walkthrough; evidence sampling; tabletop. Readiness assessment by auditor. Negative: a control without evidence is a gap, not a pass.

**F. Acceptance criteria.**
- [ ] Scope and TSC are documented.
- [ ] Every control has an owner and evidence source.
- [ ] Automated evidence covers access, change, incidents and backups.
- [ ] Design gaps are closed before the observation window.
- [ ] An auditor readiness assessment is completed.
- [ ] No certification is claimed before issuance.

**G. Evidence and reporting.** Report scope, control matrix, gaps, readiness verdict, and auditor timeline.

---

<a id="lgl-09"></a>

### LGL-09 — Assess ISO 27001 readiness and align with SOC 2

**A. Identity.** Priority **P2** · Complexity **L** · Depends on **LGL-08** · External **ISO auditor** · Wave **4**

**B. Context and repository investigation.** Inspect existing policies, risk register, asset inventory, incident management and supplier management. Determine whether an ISMS exists or only technical controls.

**C. Problem definition.** ISO 27001 requires a management system, risk treatment and continual improvement, not just controls. Expected behaviour: a gap assessment and a reuse plan with SOC 2.

**D. Implementation instructions.** Build a gap assessment against ISO 27001 clauses and Annex A. Create/refresh the risk register, asset inventory, statement of applicability, internal audit and management review. Map shared controls to SOC 2 evidence. Define a realistic timeline and owner. Do not duplicate evidence systems. Engage an accredited certification body only when ready.

**E. Testing strategy.** Document review; internal audit simulation; risk treatment verification. Negative: a control without a risk link is flagged.

**F. Acceptance criteria.**
- [ ] Clause/Annex A gap assessment exists.
- [ ] Risk register and statement of applicability exist.
- [ ] Internal audit and management review are scheduled.
- [ ] Shared SOC 2 evidence is reused.
- [ ] A certification timeline and owner are assigned.
- [ ] No certificate is claimed before issuance.

**G. Evidence and reporting.** Report gaps, risk treatment, timeline, and auditor engagement.

---

<a id="lgl-10"></a>

### LGL-10 — Prepare for enterprise procurement and vendor due diligence

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **LGL-06, LGL-07, SUP-10** · External **customer legal/security teams** · Wave **4**

**B. Context and repository investigation.** Inspect trust pages, security questionnaire answers, DPA, SLA, support terms, pricing and data-processing docs. Determine what a large CA firm or lender will ask for and which answers are missing.

**C. Problem definition.** Deals stall in procurement because answers are inconsistent or evidence is unavailable. Expected behaviour: a repeatable procurement pack and a named owner for responses.

**D. Implementation instructions.** Create a procurement kit: company/security overview, architecture, DPA, subprocessor list, SLA/support, backup/DR summary, pen-test summary, insurance, DPDP mapping, accessibility statement, data residency, exit/portability, and a questionnaire answer library. Establish an NDA-gated data room. Track requests and response times. Ensure sales claims match the feature registry and evidence. Train the responder.

**E. Testing strategy.** Mock questionnaire using a real enterprise template; consistency check against registry/trust pages; data-room access test. Negative: unsupported claim flagged. Legal review of DPA/SLA.

**F. Acceptance criteria.**
- [ ] A complete procurement kit exists.
- [ ] Questionnaire answers are consistent with evidence.
- [ ] DPA, SLA and subprocessor terms are ready for legal review.
- [ ] A gated data room is available.
- [ ] A named owner and response SLA exist.
- [ ] Sales claims match the feature registry.

**G. Evidence and reporting.** Report kit contents, mock questionnaire results, gaps, and legal-review status.
