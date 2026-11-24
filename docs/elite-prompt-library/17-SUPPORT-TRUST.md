# Domain 17 — Customer Support and Trust

**Verified baseline.** No support-ticket or status-page module was found under `lib/server`/`app` by name (grep returned no support/ticket/status module). A `Feedback` model exists in `prisma/schema.prisma`. `lib/server/portability.ts`, `dpdp.ts`, `retention.ts`, `mail-outbox.ts`, `notification-service.ts`, `audit-trail-export.ts`, and engagement export routes exist. Incident response is documented but not exercised.

Trust is won by what happens when something goes wrong. Support and evidence tasks must be usable by a non-engineer.

---

<a id="sup-01"></a>

### SUP-01 — Implement support ticket management with tenant context

**A. Identity.** Priority **P2** · Complexity **L** · Depends on **SEC-04** · External **support platform (optional)** · Wave **4**

**B. Context and repository investigation.** Confirm no ticket model exists. Inspect `Feedback` model, notification service, mail outbox, and organization/member models. Decide whether to build in-app tickets or integrate an external helpdesk; do not build both.

**C. Problem definition.** Support requests currently rely on email, losing tenant context and SLA data. Expected behaviour: a ticket with tenant, book, plan, recent errors and an auditable thread, accessible to authorised support staff.

**D. Implementation instructions.** Add `SupportTicket` and `SupportMessage` models with tenant, requester, category, severity, status, assignee, SLA timestamps and links to entities. Provide create/list/reply/close APIs and UI. Attach diagnostic context (request ID, route, app version) automatically, never financial payloads. Support internal notes separate from customer-visible messages. Notify via the outbox. Enforce tenant isolation and support-role access. Add an optional helpdesk adapter rather than a hard dependency.

**E. Testing strategy.** Unit: state machine, SLA timestamps, redaction. API: create/reply/close, tenant isolation, support role. UI: thread and internal notes. Negative: customer cannot see internal notes; cross-tenant ticket access. Integration: notification.

**F. Acceptance criteria.**
- [ ] Tickets carry tenant, severity, status, assignee and SLA timestamps.
- [ ] Diagnostic context is attached without financial data.
- [ ] Internal notes are never visible to customers.
- [ ] Cross-tenant access is denied.
- [ ] Customers and support can converse reliably.
- [ ] An external helpdesk can be adopted without rewriting the domain.

**G. Evidence and reporting.** Report schema, flows, isolation tests, and build-vs-integrate decision.

---

<a id="sup-02"></a>

### SUP-02 — Publish a searchable knowledge base for the compliance workflows

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **SUP-01** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect `docs/` user guides, `docs/audit/user-guide.md`, onboarding copy, and any in-app help. Determine whether content exists but is unsearchable or developer-oriented.

**C. Problem definition.** CAs need task-based help at the moment of confusion, not a GitHub README. Expected behaviour: short, searchable articles for reconciliation, filing, DSC, migration, billing and errors, linked from the UI.

**D. Implementation instructions.** Create a content model (title, slug, body, audience, related routes/error codes, last reviewed). Publish static pages with search and contextual links. Cover the top 20 support drivers: upload errors, GSTIN mismatch, period lock, DSC expiry, filing rejection, payment failure, migration rollback. Include screenshots with synthetic data only. Add a feedback control per article. Version content with the product.

**E. Testing strategy.** Link checker, search relevance fixtures, route/error-code links. Accessibility. Negative: no broken links; no real customer data in screenshots. Content review by support.

**F. Acceptance criteria.**
- [ ] At least 20 task-based articles exist.
- [ ] Search returns relevant results for top queries.
- [ ] Error screens link to the relevant article.
- [ ] Screenshots use synthetic data only.
- [ ] Each article has an owner and review date.
- [ ] Feedback is captured.

**G. Evidence and reporting.** Report article list, search tests, links, and content gaps.

---

<a id="sup-03"></a>

### SUP-03 — Build incident communication and postmortem discipline

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **REL-05, SUP-04** · External **email/SMS** · Wave **3**

**B. Context and repository investigation.** Inspect `docs/DR-runbook.md`, `notification-service.ts`, `mail-outbox.ts`, and any incident templates. Determine whether there is a severity model, communication owner and customer notification list.

**C. Problem definition.** During an outage, unclear communication erodes trust more than the outage itself. Expected behaviour: severity-based templates, timely updates, and a blameless postmortem with actions.

**D. Implementation instructions.** Define severity levels, triggers, roles (incident commander, comms lead, scribe), and update cadence. Create templates for initial notice, update, resolution and postmortem. Integrate with the status page and email/SMS for affected tenants. Maintain an incident log with timestamps and decisions. Require a postmortem within 5 business days for Sev1/Sev2, with owners and due dates. Exercise a tabletop.

**E. Testing strategy.** Tabletop exercise; template rendering; notification test to a seeded tenant; status page update. Negative: no customer data in public notices. Measure time-to-first-notice in a drill.

**F. Acceptance criteria.**
- [ ] Severity model and roles are documented.
- [ ] Templates exist for all phases.
- [ ] Affected tenants are notified through a tested channel.
- [ ] A tabletop is completed with findings.
- [ ] Postmortems have owners and due dates.
- [ ] Time-to-first-notice is measured.

**G. Evidence and reporting.** Report templates, drill results, notification reach, and open actions.

---

<a id="sup-04"></a>

### SUP-04 — Launch a public status page with component health

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **REL-04, SUP-03** · External **status page vendor or static host** · Wave **3**

**B. Context and repository investigation.** Inspect health endpoints and metrics. Determine what can be published without leaking tenant or security data. Check whether a status page route exists (none found by name).

**C. Problem definition.** Customers cannot distinguish a local issue from an outage and flood support. Expected behaviour: a public page showing component status, incidents and maintenance, updated from real signals.

**D. Implementation instructions.** Publish components: web app, API, filing gateway, e-invoice/IRP, DSC signing, exports, email. Map internal health/SLO signals to status without exposing internals. Add manual incident updates and scheduled maintenance. Provide subscribe-to-updates. Cache aggressively and host independently of the app so it survives an outage. Do not show tenant-specific data.

**E. Testing strategy.** Component status transitions; incident lifecycle; independent hosting test (app down, page up); accessibility; no internal hostnames. Negative: no false “operational” when health is unknown.

**F. Acceptance criteria.**
- [ ] The page is hosted independently of the application.
- [ ] Components reflect real signals or explicit manual status.
- [ ] Incidents and maintenance are visible and subscribable.
- [ ] No tenant/security internals are exposed.
- [ ] Unknown health is not shown as operational.
- [ ] The page is accessible.

**G. Evidence and reporting.** Report components, signal mapping, hosting, and incident test.

---

<a id="sup-05"></a>

### SUP-05 — Track support SLAs and first-response performance

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **SUP-01** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect ticket fields and support tiers/pricing copy. Determine whether SLAs are promised in marketing and whether they are measured. Check business hours/timezone handling.

**C. Problem definition.** Unmeasured SLAs are marketing claims; missed responses churn firms. Expected behaviour: SLA targets by plan/severity, clocks that pause appropriately, and a report of attainment.

**D. Implementation instructions.** Define targets (e.g. priority 4 business hours, standard 1 business day). Start the clock on ticket creation, pause on customer-wait, stop on first human response/resolution. Handle holidays/timezone. Alert on at-risk/breached tickets. Publish internal dashboards and a monthly attainment report. Do not game by auto-replies. Escalate breaches.

**E. Testing strategy.** Unit: clock math, pause/resume, holidays, timezone. Integration: ticket lifecycle. Negative: auto-reply does not stop the clock. Report accuracy.

**F. Acceptance Criteria.**
- [ ] SLA targets are defined per plan/severity.
- [ ] Clocks pause/resume correctly.
- [ ] At-risk/breached tickets alert.
- [ ] Auto-replies do not satisfy first response.
- [ ] Monthly attainment is reported.
- [ ] Timezone/holiday handling is tested.

**G. Evidence and reporting.** Report targets, clock rules, attainment, and breaches.

---

<a id="sup-06"></a>

### SUP-06 — Collect customer feedback and close the loop

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **SUP-01** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect the `Feedback` model, any in-app feedback UI, NPS/CSAT collection, and product analytics. Determine whether feedback is triaged and linked to roadmap decisions.

**C. Problem definition.** Feedback is collected but not acted on, so customers stop giving it. Expected behaviour: in-app CSAT/NPS, categorized feedback, a triage cadence and visible closure.

**D. Implementation instructions.** Add CSAT after support resolution and periodic NPS with a short reason. Categorize by journey/theme and link to tenant/plan. Provide a triage board with owner/status. Close the loop with a response when an item ships. Respect consent and avoid survey fatigue. Report NPS/CSAT by cohort.

**E. Testing strategy.** Unit: survey eligibility, dedupe, scoring. API: submit/list. UI: accessible survey. Privacy: no sensitive data required. Regression: notifications.

**F. Acceptance criteria.**
- [ ] CSAT and NPS are collected without survey fatigue.
- [ ] Feedback is categorized and owned.
- [ ] Shipped items trigger a closure response.
- [ ] Scores are reported by cohort.
- [ ] Consent and unsubscribe work.
- [ ] No sensitive data is required.

**G. Evidence and reporting.** Report instruments, response rates, themes, and closed-loop examples.

---

<a id="sup-07"></a>

### SUP-07 — Package audit evidence for customers and auditors

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **ARCH-09, GST-09, DSC-10** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect audit export, filing proof, DSC evidence, working papers, and receipt bundles. Determine whether a customer can request a complete pack per engagement/period without engineering help.

**C. Problem definition.** Auditors ask for evidence under time pressure; ad-hoc exports delay audits. Expected behaviour: a self-service, verifiable evidence package with a manifest and clear scope.

**D. Implementation instructions.** Add a request flow: select tenant/book/engagement/period, choose sections (reconciliation, filings, DSC, approvals, ledger), generate asynchronously, notify when ready, and expire the download link. Include a manifest with SHA-256, verification instructions and a scope statement. Redact other tenants. Log who generated/downloaded. Support regeneration with a new version.

**E. Testing strategy.** Unit: section composition, manifest. Integration: async generation and notification. Authorization: tenant/role. Verification: re-hash files. Negative: missing evidence is disclosed. Performance: large pack.

**F. Acceptance criteria.**
- [ ] Customers can request a scoped evidence pack self-service.
- [ ] The pack includes a manifest and verification instructions.
- [ ] Missing evidence is disclosed, not omitted.
- [ ] Downloads are authorized, logged and expiring.
- [ ] Regeneration is versioned.
- [ ] Hashes verify after download.

**G. Evidence and reporting.** Report sections, flow, authorization, verification, and evidence gaps.

---

<a id="sup-08"></a>

### SUP-08 — Implement customer data portability and exit

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **SUP-09** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `lib/server/portability.ts`, engagement export, tenant export routes, and `docs/privacy-and-compliance.md`. Determine what formats exist (CSV/JSON/PDF) and whether a complete firm takeout is possible.

**C. Problem definition.** Buyers fear lock-in, and DPDP requires portability. Expected behaviour: a complete, documented export of books, invoices, vouchers, documents, audit trail and signatures, with a checksum.

**D. Implementation instructions.** Define a portable archive: JSON manifest + CSV/JSON datasets + original documents + audit/evidence bundle. Include schema documentation and relationship keys. Stream generation for large tenants. Provide a checksum and a restore/import verification path. Support date-range/full-tenant scope. Expire links and log access. Do not include other tenants or internal secrets.

**E. Testing strategy.** Unit: manifest, schema completeness. Integration: export → verify checksums → re-import into a fresh tenant. Negative: partial export is flagged. Performance: large tenant. Security: tenant isolation, no secrets.

**F. Acceptance criteria.**
- [ ] A full tenant export includes all required datasets and documents.
- [ ] A manifest and checksum verify after download.
- [ ] Re-import into a fresh tenant is demonstrated.
- [ ] Large exports stream within budget.
- [ ] No other tenant/secret data is included.
- [ ] The format is documented.

**G. Evidence and reporting.** Report archive format, completeness, restore test, timings, and limitations.

---

<a id="sup-09"></a>

### SUP-09 — Implement tenant export, deletion and DPDP erasure

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **SEC-01, LGL-05** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `lib/server/dpdp.ts`, `retention.ts`, engagement erasure route, tenant deletion, and backup retention. Determine whether deletion is soft/hard, what legal retention applies, and whether backups are addressed.

**C. Problem definition.** An erasure request that leaves copies in backups, object storage or logs is non-compliant; deleting too much can violate statutory retention. Expected behaviour: a lawful, auditable erasure workflow with scoped exceptions.

**D. Implementation instructions.** Implement a deletion request state machine: verify requester authority, identify data scope, apply legal holds (e.g. tax/audit retention), export-before-delete option, soft-delete, hard-delete job, object storage purge, search/index purge, and backup expiry note. Produce a deletion certificate with scope and exceptions. Log without retaining deleted content. Provide a customer-facing request flow and SLA.

**E. Testing strategy.** Unit: scope, legal hold, state transitions. Integration: delete → verify absence in DB, storage, search. Backup: documented expiry, not false claims. Negative: unauthorized request; deletion during hold. Audit: certificate.

**F. Acceptance criteria.**
- [ ] Erasure requires verified authority and follows a state machine.
- [ ] Legal retention exceptions are explicit.
- [ ] Deleted data is absent from DB, object storage and search.
- [ ] Backup expiry is documented honestly.
- [ ] A deletion certificate is issued.
- [ ] Logs do not retain deleted content.

**G. Evidence and reporting.** Report scope, exceptions, verification queries, certificate, and residual copies.

---

<a id="sup-10"></a>

### SUP-10 — Build the trust centre and enterprise procurement pack

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **SEC-10, LGL-07, LGL-08** · External **auditor/legal review** · Wave **4**

**B. Context and repository investigation.** Inspect `docs/security-and-data.md`, `docs/privacy-and-compliance.md`, `SECURITY_ASSESSMENT.md`, `lib/compliance/soc2-controls.ts`, and any public trust page. Determine which claims have evidence and which are aspirational.

**C. Problem definition.** Enterprise buyers send security questionnaires; ad-hoc answers are slow and inconsistent. Expected behaviour: a public trust centre and a maintained evidence pack with unambiguous status.

**D. Implementation instructions.** Publish pages for security architecture, data residency, encryption, access control, subprocessors, backups/DR, incident response, DPDP, accessibility and certifications (with “not certified” where true). Maintain a questionnaire answer library linked to evidence. Provide a gated download for the full pack. Assign owners and review dates. Remove unsupported claims. Track requests.

**E. Testing strategy.** Link/claim audit; evidence path validation; questionnaire consistency; access control on gated assets. Negative: no “SOC 2 certified” claim without a report. Review by legal/security.

**F. Acceptance criteria.**
- [ ] Trust pages exist with owner and last-reviewed dates.
- [ ] Every claim links to evidence or is marked not certified.
- [ ] A questionnaire library is consistent with the pages.
- [ ] Gated downloads are access-controlled and logged.
- [ ] Subprocessors and data residency are listed.
- [ ] Unsupported claims are removed.

**G. Evidence and reporting.** Report pages, evidence links, gaps, and certification status honestly.
