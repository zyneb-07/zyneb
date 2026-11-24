# Domain 2 — GST Compliance and Filing

**Wedge-critical domain.** The product promise is “reconcile, sign, file and export evidence”. Several pieces exist: `lib/server/gst-return-generator.ts` builds GSTR-1/GSTR-3B payloads, `lib/engine/filing/gateway.ts` supports `reference` / `simulation` / `live`, and `lib/engine/filing/irp.ts` contains real transport classes. The unproven part is certified live filing; `docs/filing-certification.md` requires stored, reconciled live evidence before anything may be called certified.

External credentials are required for any sandbox or production claim. Local tests may prove grain, logic and failure handling; they may not prove portal certification.

---

<a id="gst-01"></a>

### GST-01 — Deepen the GSTR-2A/2B vs books reconciliation engine

**A. Identity.** Priority **P0** · Complexity **XL** · Depends on **—** · External **none** (supplier data supplied as files) · Wave **1**

**B. Context and repository investigation.** Inspect `lib/engine/ca-gst-reconciliation.ts`, `lib/engine/gstr-2b-itc.ts`, `lib/engine/reconciliation-engine.ts`, `lib/server/gst-reconciliation-dashboard.ts`, `app/api/gst/reconciliation/route.ts`, `app/(app)/gst-recon`, and the two existing test files. Establish the current matching rules, tolerance, normalisation of invoice numbers, GSTIN handling, credit/debit notes and rounding. Trace how ITC eligibility is decided and where confidence is computed.

**C. Problem definition.** Reconciliation is the product wedge, but matching depth determines whether a CA can defend the result. Weak normalisation and missing credit-note/rounding rules create false mismatches and overstated ITC. Expected behaviour: deterministic, explainable matching with per-row evidence and a defensible ITC classification.

**D. Implementation instructions.** Implement a documented matching pipeline: exact key match → normalised invoice number/date/amount tolerance → fuzzy vendor/invoice match with a bounded score → manual review bucket. Handle credit/debit notes, RCM, imports, amendments, ITC reversals and period carry-forward. Every match must emit `{matchedWith, rule, score, amountDelta, taxDelta, evidence}`. Make tolerance configurable per book with a default and an audit trail when changed. Keep the result deterministic for the same inputs. Do not silently drop unmatched rows.

**E. Testing strategy.** Unit: exact, fuzzy, credit-note, rounding, missing GSTIN, duplicate invoice, period mismatch, large amount delta. Oracle fixtures with hand-computed totals. Integration: full period reconciliation. API: result shape and evidence rows. Authorization: book/tenant access. Negative: malformed 2B, duplicate rows, negative values. Regression: existing reconciliation tests. Performance: 50k-row period under a stated budget.

**F. Acceptance criteria.**
- [ ] Every source row appears in exactly one bucket: matched, unmatched, suggested, or review.
- [ ] Every match carries rule, score and amount/tax deltas.
- [ ] ITC classification is explicit and explainable.
- [ ] Totals reconcile to the paisa for all fixtures.
- [ ] Deterministic output for repeated runs.
- [ ] Cross-tenant/book access denied.

**G. Evidence and reporting.** Report matching rules, fixtures, accuracy against the labelled set, performance measurement, and any rule that needs CA review.

---

<a id="gst-02"></a>

### GST-02 — Complete the GSTR-1 prepare→validate→approve→file→acknowledge workflow

**A. Identity.** Priority **P0** · Complexity **XL** · Depends on **GST-01, GST-04** · External **GSTN sandbox / GSP credentials for filing** · Wave **2**

**B. Context and repository investigation.** Inspect `lib/server/gst-return-generator.ts` (`buildGstr1`), `lib/engine/gst-returns.ts`, `lib/engine/gst-filing.ts`, `lib/server/filing-*.ts`, `app/api/gst/return/route.ts`, `app/api/books/[id]/gst-filing` (locate exact route), and the compliance UI. Determine whether the current payload is portal-compatible JSON, what validation exists, and where approval/actor state is stored.

**C. Problem definition.** Generating a JSON payload is not filing. There is no complete, auditable workflow with preparer/reviewer separation, validation, submission, acknowledgement and rejection handling. Expected behaviour: a CA can prepare, validate, have a partner approve, submit, and retain an immutable acknowledgement or rejection.

**D. Implementation instructions.** Implement a state machine `DRAFT → VALIDATED → APPROVED → SUBMITTED → ACKNOWLEDGED | REJECTED | FAILED`, persisted with actor, timestamp and payload hash at each transition. Validate against the official GSTR-1 schema and business rules (GSTIN, period, invoice series, HSN, place of supply, B2CL threshold, credit notes). Require a different actor for approval where firm policy demands it. Submit through the filing gateway abstraction; never call the portal from a route. Store the raw request/response hash and ARN. Add a kill switch forcing simulation. Emit a proof bundle.

**E. Testing strategy.** Unit: state transitions and illegal transitions; schema validation; period rules. API: prepare/validate/approve/submit with roles. Integration: gateway stub returns ack, rejection and timeout. Authorization: preparer cannot self-approve if policy forbids; cross-tenant denied. Negative: duplicate filing, wrong period, malformed GSTIN, expired credentials. Recovery: timeout after submit must not create a second filing; reconciliation-by-reference path. Regression: GSTR-1 generator tests.

**F. Acceptance criteria.**
- [ ] All states and transitions are persisted and auditable.
- [ ] Invalid payloads are rejected before submission with field-level errors.
- [ ] Approval separation is enforced when configured.
- [ ] A submitted filing stores ARN, raw response hash and proof bundle.
- [ ] A timeout cannot produce a duplicate filing.
- [ ] Simulation is clearly labelled and cannot produce an ARN.

**G. Evidence and reporting.** Report state machine, validation coverage, sandbox results (if credentials available), tests run, and what remains uncertified without portal access.

---

<a id="gst-03"></a>

### GST-03 — Complete the GSTR-3B workflow with liability, ITC and offset logic

**A. Identity.** Priority **P0** · Complexity **XL** · Depends on **GST-01, GST-02** · External **GSTN sandbox for filing** · Wave **2**

**B. Context and repository investigation.** Inspect `buildGstr3b` in `lib/server/gst-return-generator.ts`, `lib/engine/gst-returns.ts`, `lib/engine/gstr-2b-itc.ts`, `lib/engine/late-filing-exposure.ts`, and the GSTR-1↔3B reconciliation block. Check how outward supplies, ITC, reverse charge, exempt supplies and amendments are derived. Confirm whether liability offsetting and interest/late fee are computed anywhere.

**C. Problem definition.** GSTR-3B is a payment-facing return; an incorrect ITC or offset figure has direct financial and interest consequences. The current generator prepares a payload but does not prove the liability/ITC/offset chain or support review. Expected behaviour: a computed, reconciled 3B draft with a defensible offset plan and interest estimate.

**D. Implementation instructions.** Build a 3B computation service that derives outward supplies from GSTR-1, ITC from 2B/reconciliation, RCM liability, exempt/nil, and amendments. Add a liability-offset calculator using the statutory order (IGST → CGST/SGST/cess, with rules), cash/credit ledger balances, and interest/late-fee estimates with effective dates from the statute registry. Require explicit human confirmation of the offset plan. Persist the inputs and the computed plan. Add a GSTR-1↔3B reconciliation diff and block submission on unreconciled material differences unless a partner overrides with a reason.

**E. Testing strategy.** Unit: each liability head, offset order, rounding, interest days, late fee, nil return, RCM, amendments. Oracle fixtures with hand-computed values. Integration: period close to 3B draft. API: compute/validate/approve. Authorization: role and tenant. Negative: negative liability, missing ledger balance, period mismatch. Regression: existing 3B generation tests.

**F. Acceptance criteria.**
- [ ] Liability and ITC are traceable to source rows.
- [ ] Offset plan follows the configured statutory order and never creates a negative balance.
- [ ] Material GSTR-1↔3B differences block submission unless overridden with a reason and actor.
- [ ] Interest/late fee show the rule and effective date used.
- [ ] No floating-point money; all amounts integer paise.
- [ ] Simulation cannot be certified.

**G. Evidence and reporting.** Report computation rules, statutory sources used, fixtures, override behaviour, and unresolved ambiguities requiring a CA.

---

<a id="gst-04"></a>

### GST-04 — Harden the GSTN gateway integration and credential lifecycle

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **—** · External **GSTN/GSP sandbox credentials** · Wave **1**

**B. Context and repository investigation.** Inspect `lib/engine/filing/gateway.ts`, `irp.ts`, `signing.ts`, `signing-service.ts`, `go-live.ts`, `errors.ts`, `lib/env.ts`, and `docs/gstn-irp-sandbox-onboarding.md` / `filing-go-live-runbook.md`. Identify the live channels (`irp-irn`, `efiling-return`, `efiling-audit`), credential names, timeouts, retry policy and error taxonomy. Verify the boot-time credential guarantee described in `gateway.ts`.

**C. Problem definition.** Live mode requires complete, rotated credentials and predictable failure behaviour. A half-configured gateway or an unclassified portal error causes duplicate filings or silent failures. Expected behaviour: fail-closed boot, classified errors, bounded retries, and observable credential health.

**D. Implementation instructions.** Enforce a single credential resolver with Zod validation and no secret logging. Classify errors: auth, throttling, validation, business rejection, network, timeout, unknown. Apply idempotency keys and a retry policy only to safe classes. Add a credential-expiry monitor with alerts. Add a gateway health endpoint that reports environment (sandbox vs production), active channel and last successful handshake, without exposing secrets. Add a kill switch that forces `simulation`. Do not invent a “live success” path when credentials are absent.

**E. Testing strategy.** Unit: classifiers, backoff, redaction, config validation. Integration: stub server for auth failure, 429, 5xx, timeout, malformed response. API: health reports correct posture. Security: logs contain no tokens, PAN or GSTIN secrets. Negative: missing credential prevents live construction. Recovery: retry-safe vs non-retry-safe submission.

**F. Acceptance criteria.**
- [ ] Invalid live configuration fails at boot with a readable error.
- [ ] No secret appears in logs, errors or health output.
- [ ] Retries occur only for classified safe failures.
- [ ] Gateway health distinguishes sandbox from production.
- [ ] Kill switch forces simulation with no portal request.
- [ ] No unclassified error path exists.

**G. Evidence and reporting.** Report channels, credential names (not values), error taxonomy, test results, and external steps still required.

---

<a id="gst-05"></a>

### GST-05 — Build the filing conformance and certification harness

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **GST-02, GST-03, GST-04** · External **sandbox credentials; recorded fixtures** · Wave **2**

**B. Context and repository investigation.** Inspect `scripts/filing-conformance.mts`, `scripts/filing-canary.mts`, `scripts/filing-certify.mts`, `lib/server/filing-certification.ts`, `docs/filing-certification.md`, and the proof/verification modules. Determine what the scripts actually assert and whether they can pass without a portal.

**C. Problem definition.** “Certified” must mean evidence, not intent. The current docs describe the evidence required, but there is no guarantee the harness refuses simulated receipts or covers rejection paths. Expected behaviour: a repeatable harness that proves payload conformance and, when credentials exist, records real sandbox acknowledgements.

**D. Implementation instructions.** Create a fixture suite covering GSTR-1 and GSTR-3B: valid, boundary, invalid, duplicate, amendment, credit note, nil, large invoice, wrong period, auth failure, rejection and timeout. The harness must run without credentials for schema/business-rule checks and mark those results `offline-conformance`, never `certified`. With credentials, it must store request/response hashes, ARN/ack, environment and operator. Refuse to certify from `simulation` or `reference`. Add a 30-day canary record and a machine-readable certificate file.

**E. Testing strategy.** Unit: each fixture expected result. Integration: harness against a stub gateway. Negative: simulated receipt cannot certify; mismatched hash cannot certify. Recovery: rerun is idempotent. CI: offline harness runs on every PR; live harness is manual/secret-gated.

**F. Acceptance criteria.**
- [ ] At least 20 fixtures cover valid, invalid and failure paths.
- [ ] Offline results are labelled offline and never “certified”.
- [ ] A simulated receipt is rejected by the certifier.
- [ ] Live certification requires stored, reconciled evidence and records the operator.
- [ ] CI runs the offline suite; live run is documented and secret-gated.
- [ ] The certificate lists environment, channel, date and proof digest.

**G. Evidence and reporting.** Report fixture matrix, pass/fail, live evidence if obtained, and explicit statement of what remains uncertified.

---

<a id="gst-06"></a>

### GST-06 — Implement acknowledgement, ARN and proof-bundle management

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **GST-02, ARCH-09** · External **sandbox for live acknowledgement** · Wave **2**

**B. Context and repository investigation.** Inspect `lib/server/filing-proof.ts`, `filing-proof-verify.ts`, `filing-runs.ts`, `app/api/organization/compliance/filings/[id]/proof/route.ts`, `app/verify/filing-proof`, and the Prisma models for filing runs. Check how ARN, acknowledgement date, payload hash, receipt and signature are stored and whether they are immutable.

**C. Problem definition.** An acknowledgement stored as loose JSON can be altered, lost or confused with a simulation. Expected behaviour: an immutable, verifiable proof bundle that an auditor can check independently.

**D. Implementation instructions.** Persist ARN/ack number, acknowledgement date, portal environment, channel, request hash, response hash, receipt payload, signature and verification status. Make the record append-only; corrections create a new version linked to the prior hash. Build a downloadable bundle (JSON + human-readable PDF) with a checksum manifest. Implement `/verify/filing-proof` to recompute hashes and signature and report pass/fail. Ensure simulated runs cannot produce a bundle labelled certified.

**E. Testing strategy.** Unit: hash manifest, tamper detection, version linkage. API: download requires authorization; verification works after export/re-import. Integration: DB transaction immutability. Negative: altered byte fails; simulated run labelled correctly. Authorization: cross-tenant bundle access denied.

**F. Acceptance criteria.**
- [ ] Every filed run has an immutable proof bundle with ARN and hashes.
- [ ] Tampering with any artifact fails verification.
- [ ] The public verifier reports pass/fail without leaking tenant data.
- [ ] Simulation bundles are visibly distinct.
- [ ] Export → re-import → verify succeeds.

**G. Evidence and reporting.** Report schema/model changes, bundle format, verification results, and any retention or privacy implications.

---

<a id="gst-07"></a>

### GST-07 — Add filing retry, recovery and duplicate-prevention controls

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **GST-04, GST-06** · External **sandbox** · Wave **3**

**B. Context and repository investigation.** Inspect gateway retry logic, `lib/server/job-queue.ts`, `queue.ts`, `filing-runs.ts`, and any lease/dead-letter implementation. Check whether a submission has a client-generated idempotency key and whether the portal supports lookup by reference.

**C. Problem definition.** A timeout after the portal accepted a return is the most dangerous failure: a blind retry double-files, while no retry leaves the firm uncertain. Expected behaviour: recoverable submissions with a single authoritative outcome.

**D. Implementation instructions.** Add an idempotency key derived from org + book + period + return type + payload hash, persisted before submission. On timeout/unknown, enter `RECONCILIATION_REQUIRED`, query the portal by reference where supported, and surface a manual reconciliation task. Retry only when the error class is safe. Add exponential backoff with jitter and a maximum attempt count. Add an operator UI listing stuck runs, next action and evidence. Never auto-resubmit an unknown outcome.

**E. Testing strategy.** Unit: key derivation, backoff, state transitions. Integration: stub accepts then times out; stub rejects; stub returns duplicate. Recovery: process restart resumes without duplicate. API: stuck-run listing and manual resolution. Authorization: operator roles. Negative: same key with different payload must be rejected.

**F. Acceptance criteria.**
- [ ] Every submission has a persisted idempotency key.
- [ ] Unknown outcomes never auto-resubmit.
- [ ] Recovery after process restart is proven by a test.
- [ ] Operators can see and resolve stuck runs with evidence.
- [ ] Duplicate filing is prevented or detected in all fixture paths.

**G. Evidence and reporting.** Report state transitions, key format, recovery test, operator flow, and residual risks with the portal’s actual semantics.

---

<a id="gst-08"></a>

### GST-08 — Detect and explain GST discrepancies across 2A/2B, books, GSTR-1 and 3B

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **GST-01, GST-03** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect the reconciliation engines and `buildGstr3b` reconciliation block. Identify which discrepancies are already computed (missing invoices, amount mismatch, GSTIN mismatch, period mismatch, ITC ineligible, 1↔3B mismatch) and which are absent. Check `lib/server/gst-notices.ts` for linkage.

**C. Problem definition.** CAs need a ranked worklist, not a raw diff. Expected behaviour: every discrepancy has a type, severity, monetary impact, source rows, suggested action and audit reference.

**D. Implementation instructions.** Define a discrepancy taxonomy with stable codes. Compute each from canonical reconciliation data. Rank by tax impact and filing due date. Add a worklist UI with filters and bulk assignment. Allow a CA to mark `resolved`, `accepted` or `disputed` with a reason; persist actor/time. Link to notices where relevant. Export the worklist to CSV/PDF with evidence references.

**E. Testing strategy.** Unit: each discrepancy type with a minimal fixture. Integration: mixed period. API: worklist filters and resolution. Authorization: tenant/book. Negative: resolution without reason; re-opening a closed item. Regression: totals unchanged.

**F. Acceptance criteria.**
- [ ] Every discrepancy has a code, severity, impact and source evidence.
- [ ] Resolution requires an actor and reason.
- [ ] Worklist totals reconcile with the reconciliation result.
- [ ] Export is deterministic and auditable.
- [ ] No discrepancy is silently discarded.

**G. Evidence and reporting.** Report taxonomy, counts by type on fixtures, UI/API changes, and any type deferred with rationale.

---

<a id="gst-09"></a>

### GST-09 — Generate an auditor-ready GST evidence pack

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **GST-06, GST-08, ARCH-09** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `lib/server/audit-trail-export.ts`, `app/api/reports/audit-trail/route.ts`, `lib/server/receipt-pdf.ts`, `lib/server/pdf-document.ts`, and the compliance bundle routes. Check what is currently exported and whether it includes reconciliation evidence, filing proof, DSC metadata and hash-chain verification.

**C. Problem definition.** A CA cannot hand an auditor a folder of CSVs and screenshots. Expected behaviour: one pack per client/period with a manifest, hashes, reconciliation worklist, filing proofs, sign-offs and verification instructions.

**D. Implementation instructions.** Build a pack generator producing PDF + machine-readable JSON + CSV appendices. Include book/period scope, preparer/reviewer, reconciliation summary and evidence rows, discrepancy resolutions, 2A/2B source hashes, GSTR-1/3B payload hashes, ARN/proof bundle, DSC certificate fingerprint and revocation result, and an audit-chain verification result. Add a manifest with SHA-256 per file and a cover page explaining what is and is not certified. Require authorization and log pack generation as an audit event.

**E. Testing strategy.** Unit: manifest and section composition. Integration: generate from a seeded period. API: auth and tenant isolation. Verification: re-hash exported files. Negative: missing filing proof must be reported, not omitted. Accessibility: PDF reading order and text extraction.

**F. Acceptance criteria.**
- [ ] The pack contains all required sections or an explicit “not available” marker.
- [ ] The manifest hashes verify after download.
- [ ] Certification status is stated honestly on the cover.
- [ ] Cross-tenant generation is denied and logged.
- [ ] Text is extractable and the PDF passes a basic accessibility check.

**G. Evidence and reporting.** Report sections, manifest format, verification output, and sections that depend on external certification.

---

<a id="gst-10"></a>

### GST-10 — Build the GST compliance monitoring dashboard

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **GST-02, GST-03, GST-08** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `app/(app)/compliance`, `lib/server/compliance-calendar.ts`, `lib/engine/ca-compliance-calendar.ts`, `lib/server/filing-runs.ts`, `lib/server/compliance-nudges.ts`, and `app/dashboard/gst-reconciliation/page.tsx`. Identify what status is already available and what is computed only in UI.

**C. Problem definition.** Firms manage dozens of clients and periods; a missed due date is a direct penalty. Expected behaviour: a portfolio view of every client/period with status, due date, liability, blockers and next action.

**D. Implementation instructions.** Create a server-side portfolio query over organizations/books/periods with statuses: not started, data pending, reconciled, prepared, approved, filed, acknowledged, rejected, overdue. Include liability, ITC at risk, discrepancy count and assignee. Add filters and saved views. Compute due dates from the statute registry, not hard-coded strings. Add drill-through to the reconciliation/filing workflow. Cache with explicit tenant-scoped keys.

**E. Testing strategy.** Unit: status derivation, due-date calculation, overdue logic. Integration: portfolio across multiple books. API: filters, pagination, tenant isolation. Performance: 200 books under a stated budget. Negative: missing period data shows “data pending”, not zero liability. Regression: existing compliance calendar.

**F. Acceptance criteria.**
- [ ] Every active book/period has a derived status and next action.
- [ ] Due dates come from the statute registry and show the rule version.
- [ ] Overdue and rejected items are visually distinct and sortable.
- [ ] Tenant isolation is proven for the portfolio query.
- [ ] Dashboard p95 query time is measured and within budget.

**G. Evidence and reporting.** Report status model, query plan/indexes, performance measurement, and any manual data still required.
