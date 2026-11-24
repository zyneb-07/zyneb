# Domain 3 — E-Invoicing and IRP

**Verified baseline.** `lib/server/e-invoicing.ts` generates an **internal SHA-256 reference** only: `referenceKind: "internal-sha256-reference"`, `portalSubmitted: false`, `ackNumber: null`. The module explicitly states there is no IRP submission adapter. A real transport exists separately in `lib/engine/filing/irp.ts` (`GstnIrpGateway`, AES-encrypted invoice submit, token exchange). `docs/gstn-irp-sandbox-onboarding.md` describes onboarding. No signed-QR verification was found.

The API/DB shapes already carry `irn`, `irnDate`, `ackNumber`, which makes an adapter feasible without breaking consumers. Every task must preserve the distinction between an internal reference and a GSTN-issued IRN.

---

<a id="einv-01"></a>

### EINV-01 — Implement the real IRP submission adapter behind an explicit mode switch

**A. Identity.** Priority **P0** · Complexity **XL** · Depends on **GST-04** · External **NIC IRP sandbox credentials** · Wave **1**

**B. Context and repository investigation.** Read `lib/server/e-invoicing.ts` end-to-end, then `lib/engine/filing/irp.ts`, `gateway.ts`, `signing.ts` and `errors.ts`. Inspect the `GstInvoice` model, `app/api/e-invoicing/generate/route.ts`, `app/api/e-invoicing/route.ts`, `app/api/e-invoicing/status/[irn]/route.ts`, and `__tests__/unit/e-invoicing.test.ts`. Establish exactly which fields are persisted and which API responses consumers rely on.

**C. Problem definition.** The product cannot claim e-invoicing while it computes a local hash. Expected behaviour: with `EINVOICE_MODE=internal`, current honest behaviour is preserved; with `sandbox` or `production`, the invoice is submitted to the configured IRP and the portal response is persisted and labelled `gstn-issued`.

**D. Implementation instructions.** Add `EINVOICE_MODE=internal|sandbox|production` with default `internal`. Create an IRP adapter that uses the existing bounded transport (no new HTTP client). Map the invoice payload to the IRP schema, encrypt as required, submit, and validate the response. Persist `irn`, `irnDate`, `ackNumber`, `ackDate`, `signedInvoice`, `signedQr`, `referenceKind`, `portalSubmitted`, raw response hash, environment and provider. Do not replace the internal generator; compose it as the `internal` mode. Keep existing API fields; add new ones. Fail closed if mode is `sandbox`/`production` and credentials are incomplete.

**E. Testing strategy.** Unit: payload mapping, response validation, mode selection. Integration: stub IRP success, auth failure, duplicate, validation rejection, timeout, malformed response. API: generate/status return the correct `referenceKind`. Persistence: transaction and audit entry. Negative: `production` without credentials refuses to start. Regression: internal mode output unchanged.

**F. Acceptance criteria.**
- [ ] `internal` mode preserves today’s output and honest warnings.
- [ ] `sandbox` mode submits to the configured sandbox and stores the portal response.
- [ ] Only a validated portal response sets `referenceKind: "gstn-issued"`.
- [ ] Incomplete credentials fail closed with a readable error.
- [ ] No internal hash is ever presented as an IRN.
- [ ] Existing e-invoicing tests remain green.

**G. Evidence and reporting.** Report mode matrix, adapter files, persisted fields, sandbox results (or lack of credentials), and what remains unproven.

---

<a id="einv-02"></a>

### EINV-02 — Build IRP sandbox onboarding and credential lifecycle management

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **EINV-01** · External **NIC/GSP sandbox account** · Wave **2**

**B. Context and repository investigation.** Inspect `docs/gstn-irp-sandbox-onboarding.md`, `.env.example` (`EINVOICE_*`, `FILING_IRP_*`), `lib/env.ts`, `lib/engine/filing/irp.ts`, and `lib/server/filing-credential-monitor.ts`. Determine which credentials are per-GSTIN versus deployment-wide and how secrets are currently stored.

**C. Problem definition.** Sandbox onboarding is manual and undocumented in code; credentials can be half-set, shared incorrectly or never rotated. Expected behaviour: a validated onboarding path, per-tenant credential isolation, health checks and rotation runbook.

**D. Implementation instructions.** Define a credential schema (GSTIN, username, client ID/secret, certificate/key or app key, base URL, environment). Store per-tenant credentials encrypted at rest; never log secrets. Add a connection test that performs auth + a read-only or minimal sandbox call and reports the exact failure class. Add a health panel showing environment, last handshake, expiry and missing fields. Document rotation and revocation. Add a strict check that a production GSTIN cannot use another tenant’s credential.

**E. Testing strategy.** Unit: schema validation, redaction, tenant key resolution. Integration: stub auth success/failure/expiry. API: health output has no secrets. Security: cross-tenant credential use denied; encrypted at rest. Negative: missing/extra fields; sandbox URL in production. Runbook: a non-author follows it.

**F. Acceptance criteria.**
- [ ] Credentials validate at boot and per request.
- [ ] Secrets never appear in logs, errors, API responses or audit records.
- [ ] A tenant cannot use another tenant’s IRP credential.
- [ ] Connection test distinguishes auth, network and configuration failures.
- [ ] Rotation and revocation procedures exist and are exercised.

**G. Evidence and reporting.** Report schema, storage/encryption approach, test results, redaction evidence, and external account steps.

---

<a id="einv-03"></a>

### EINV-03 — Generate and validate IRN responses with portal-grade field checks

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **EINV-01** · External **sandbox** · Wave **2**

**B. Context and repository investigation.** Inspect `invoiceToIrnInput`, `generateEInvoiceReference`, `calculateIRNHash` in `lib/engine/gst-portal-integration.ts`, and the `GstInvoice` model. Check the current mapping: it currently emits HSN `000000` and a single line item, which may not represent a multi-line invoice. Verify GSTIN, place of supply, supply type and document type coverage.

**C. Problem definition.** A locally generated hash can be deterministic but still semantically wrong for the portal: missing line items, wrong HSN, wrong supply type or invalid GSTIN. Expected behaviour: the adapter constructs a portal-valid payload from the real invoice and rejects invalid responses.

**D. Implementation instructions.** Map real invoice lines, HSN/SAC, UQC, quantity, unit rate, discounts, cess, state-specific place of supply and document type. Validate GSTIN checksum locally. Validate IRP response fields: 64-character IRN, ack number format, ack date, signed invoice presence, signed QR presence, status. Reject and quarantine a “success” response missing required fields. Persist the raw response and a normalized view. Add fixtures for B2B, B2C, export, SEZ, RCM, multi-line and credit note.

**E. Testing strategy.** Unit: payload per invoice type, GSTIN checksum, multi-line totals, response validation. Integration: stub success/malformed/partial success. Property test: sum of line tax equals header tax within rounding. Negative: invalid GSTIN, missing HSN, wrong place of supply, duplicate IRN. Regression: internal reference remains deterministic.

**F. Acceptance criteria.**
- [ ] Multi-line invoices preserve every line and reconcile to header totals.
- [ ] Invalid GSTIN/place of supply/HSN are rejected before submission.
- [ ] A partially successful response is never stored as `gstn-issued`.
- [ ] IRN and ack validation is explicit and tested.
- [ ] No hard-coded placeholder HSN remains on the live path.

**G. Evidence and reporting.** Report mapping coverage, fixtures, validation rules, and any field whose portal semantics remain unconfirmed.

---

<a id="einv-04"></a>

### EINV-04 — Verify the IRP signed QR code rather than trusting a string

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **EINV-03** · External **IRP public key / sandbox** · Wave **2**

**B. Context and repository investigation.** Search for `signedQr`, `SignedQRCode`, QR rendering and any JWS/JWT verification. Inspect `lib/server/e-invoicing.ts` QR payload construction (currently a base64url JSON, explicitly not an IRP signature), invoice PDF/rendering code, and the invoice detail UI.

**C. Problem definition.** A QR image that merely encodes invoice data can be forged and will not scan correctly in the government app. Expected behaviour: the stored signed QR is verified cryptographically, the extracted payload matches the invoice, and the UI only renders a “verified” badge when verification succeeds.

**D. Implementation instructions.** Implement verification of the IRP signed QR/JWS using the portal’s public key or certificate, with algorithm allowlisting and expiry checks. Extract and compare key fields (supplier GSTIN, invoice number, date, IRN, total). Store the verification result, key ID and timestamp with the invoice. If the public key is unavailable, mark `unverified` and never show a verified badge. Reject deprecated algorithms and unsigned payloads. Add a re-verification job for keys rotating.

**E. Testing strategy.** Unit: valid signature, tampered payload, wrong key, expired key, unsupported algorithm, malformed QR. Integration: generate invoice → verify. API: status includes verification. Security: no key material in client bundles. Negative: a locally generated QR must never verify as IRP-signed.

**F. Acceptance criteria.**
- [ ] Only a cryptographically valid IRP QR is labelled verified.
- [ ] Tampering any signed field fails verification.
- [ ] The UI never shows “verified” when the key is unavailable.
- [ ] Verification metadata is persisted and exportable.
- [ ] Local/internal QR remains clearly labelled.

**G. Evidence and reporting.** Report verification method, key handling, fixtures, and any dependency on portal key distribution.

---

<a id="einv-05"></a>

### EINV-05 — Enforce invoice idempotency and duplicate-IRN prevention

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **EINV-01, EINV-03** · External **sandbox** · Wave **2**

**B. Context and repository investigation.** Inspect `issueEInvoice`, the `GstInvoice` unique constraints, the generate route, and any request-id middleware. Determine current behaviour when the same invoice is submitted twice or two invoices share a number. Check `lib/server/job-queue.ts` for retry semantics.

**C. Problem definition.** Retries and double-clicks can create duplicate IRNs or orphaned portal records, which are painful to cancel and audit. Expected behaviour: one invoice yields one IRN; retries return the existing result; conflicting payloads are rejected.

**D. Implementation instructions.** Add a deterministic idempotency key per tenant + book + invoice identity + payload hash. Enforce a unique constraint on `(bookId, invoiceNumber, invoiceDate)` and on portal IRN. Before submission, check local state and, where supported, the portal’s IRN lookup. On duplicate response, reconcile and attach the existing IRN rather than creating a second record. Distinguish “same payload retry” from “same number, different payload” (reject with a clear error). Add a concurrency test.

**E. Testing strategy.** Unit: key derivation, same/different payload. Integration: concurrent submissions, timeout then retry, portal duplicate response. DB: unique constraint and race. API: idempotent response shape. Negative: duplicate invoice number with changed amount. Recovery: process crash between portal success and DB write.

**F. Acceptance criteria.**
- [ ] Concurrent duplicate submissions produce exactly one IRN.
- [ ] A retry returns the stored result without a second portal call.
- [ ] A changed payload under the same identity is rejected.
- [ ] Crash-after-success is recoverable without duplication.
- [ ] Unique constraints exist in both migration sets.

**G. Evidence and reporting.** Report key format, constraints, concurrency test output, and portal lookup limitations.

---

<a id="einv-06"></a>

### EINV-06 — Implement cancellation, credit-note linkage and amendment handling

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **EINV-03, EINV-05** · External **sandbox** · Wave **3**

**B. Context and repository investigation.** Inspect invoice models for status, cancellation, credit/debit notes and original-invoice references. Check `lib/engine/gst-invoices.ts`, `lib/server/gst-invoices.ts`, and the e-invoice status route. Confirm whether cancellation reasons and windows are modelled.

**C. Problem definition.** IRNs are immutable; mistakes must be cancelled within the portal window or corrected with a credit/debit note. Without explicit workflows, users edit invoices that were already reported. Expected behaviour: guarded cancellation and linked credit/debit notes with portal evidence.

**D. Implementation instructions.** Add `cancelEInvoice` with the statutory window, valid reason codes and remarks, and portal submission. Block cancellation outside the window with an actionable message and route to credit note. Add credit/debit note creation linked to the original IRN and invoice. Prevent editing a reported invoice’s fiscal fields; require a correction document. Persist portal acknowledgement for cancellation and notes. Provide a timeline in the UI. Do not implement “amendment” as mutation of an issued IRN.

**E. Testing strategy.** Unit: window calculation, reason validation, state guards. Integration: cancel success/rejection, credit note linked to IRN. API: cancellation and note creation. Authorization: roles. Negative: cancel after window; edit issued invoice; cancel twice. Regression: original invoice totals unchanged.

**F. Acceptance criteria.**
- [ ] Issued IRNs cannot be mutated.
- [ ] Cancellation enforces the window and allowed reasons.
- [ ] Credit/debit notes link to the original IRN and preserve totals.
- [ ] Portal acknowledgements are stored for cancellations and notes.
- [ ] A timeline shows every state change with actor and time.

**G. Evidence and reporting.** Report state model, statutory rules used, sandbox evidence, and any rule requiring CA confirmation.

---

<a id="einv-07"></a>

### EINV-07 — Classify IRP errors and apply safe retry policies

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **EINV-01, EINV-05** · External **sandbox** · Wave **3**

**B. Context and repository investigation.** Inspect `lib/engine/filing/errors.ts`, `irp.ts` response parsing, and the e-invoicing route error handling. Determine whether portal error codes/messages are preserved or flattened into a generic 500. Check retry logic and audit logging.

**C. Problem definition.** Portal errors have different remedies: invalid GSTIN, duplicate IRN, auth failure, throttling, schema error, portal downtime. Treating them alike causes futile retries or hides the fix. Expected behaviour: a stable taxonomy, actionable messages and retry only where safe.

**D. Implementation instructions.** Define error classes with stable internal codes mapped to portal codes/messages. Preserve the raw portal response hash and code. Map to HTTP status and user action (`fix_invoice`, `reauthenticate`, `retry_later`, `contact_portal`, `manual_review`). Retry only throttling/network/5xx with bounded exponential backoff and jitter; never retry validation or duplicate. Add error metrics by class. Ensure no PAN/GSTIN/token leakage in messages.

**E. Testing strategy.** Unit: mapping table, redaction, retry eligibility. Integration: stub each class. API: status and message shape. Negative: unknown code maps to `unknown` with raw code retained. Recovery: 429 then success. Regression: existing error envelope.

**F. Acceptance criteria.**
- [ ] Every portal error is mapped to a documented class and user action.
- [ ] Unsafe errors are never retried.
- [ ] Raw portal code/message is retained for support without leaking secrets.
- [ ] Metrics count errors by class.
- [ ] Unknown errors are visible, not swallowed.

**G. Evidence and reporting.** Report taxonomy, mapping source, retry matrix, test results, and unknown codes encountered.

---

<a id="einv-08"></a>

### EINV-08 — Prove production readiness with conformance, canary and kill switch

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **EINV-01…07** · External **sandbox + production approval** · Wave **3**

**B. Context and repository investigation.** Inspect `scripts/filing-conformance.mts`, `scripts/filing-canary.mts`, `lib/engine/filing/go-live.ts`, `lib/server/filing-golive.ts`, and `docs/gstn-irp-sandbox-onboarding.md`. Determine what “go-live” currently checks and whether e-invoicing is included.

**C. Problem definition.** Switching to production cannot be a code change or a hopeful config edit. Expected behaviour: a documented, testable go-live gate with conformance evidence, canary, rollback and an operator checklist.

**D. Implementation instructions.** Extend conformance to e-invoice generate/cancel/credit-note with at least 20 fixtures. Add a canary that submits a designated sandbox invoice per release and records evidence. Add a production preflight that verifies credentials, GSTIN registration, IRP base URL, key availability and certificate validity. Add an emergency kill switch forcing `internal` mode; test it. Publish a go-live runbook with named approvers. Do not mark production-ready without stored sandbox evidence.

**E. Testing strategy.** Unit: preflight checks. Integration: canary against stub; kill switch. CI: conformance offline. Manual: sandbox run with credentials. Negative: production URL with sandbox key; kill switch leaves no portal call. Rollback test.

**F. Acceptance criteria.**
- [ ] Conformance covers generate, cancel and credit note.
- [ ] Production preflight fails on any missing/invalid prerequisite.
- [ ] Kill switch is tested and documented.
- [ ] Go-live requires stored sandbox evidence and named approval.
- [ ] Rollback to `internal` is proven.
- [ ] No claim of production certification is made from local mocks.

**G. Evidence and reporting.** Report conformance results, canary evidence, preflight output, approval record, and explicit unproven items.

---

<a id="einv-09"></a>

### EINV-09 — Persist an auditable e-invoice evidence record

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **ARCH-09, EINV-03, EINV-04** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect the `GstInvoice` model, audit chain usage in `issueEInvoice`, `lib/server/audit-chain.ts`, and the e-invoice status route. Determine what is persisted today: `irn`, `irnDate` only, with no ack, QR, request/response hashes or provider metadata.

**C. Problem definition.** An IRN without its portal response, signed QR and request hash cannot be defended in an audit or a dispute. Expected behaviour: a complete, immutable evidence record per e-invoice action.

**D. Implementation instructions.** Persist request hash, response hash, IRN, ack number/date, signed invoice, signed QR, verification result, provider, environment, actor, timestamp and idempotency key. Chain the evidence into the existing book audit trail. Add an export (JSON/PDF) and a verification endpoint that recomputes hashes. Backfill historical rows as `unverified` with a note; never invent missing portal data.

**E. Testing strategy.** Unit: hash chain and verification. Integration: issue → export → verify. API: export authorization. Negative: altered evidence fails verification; legacy row is labelled incomplete. Authorization: cross-tenant denied.

**F. Acceptance criteria.**
- [ ] Every new e-invoice action stores complete evidence.
- [ ] Legacy rows are honestly marked incomplete.
- [ ] Export verifies after download.
- [ ] Evidence is immutable and linked to the audit chain.
- [ ] No fabricated acknowledgement is created during backfill.

**G. Evidence and reporting.** Report fields added, backfill counts, verification output, and retention implications.

---

<a id="einv-10"></a>

### EINV-10 — Make e-invoice status unambiguous in API and UI

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **ARCH-04, EINV-01** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `resolveEInvoiceStatus`, the status route, invoice detail UI and PDF rendering. Check every place the word “IRN”, “generated”, “valid” or a QR is displayed. Confirm current UI language distinguishes an internal reference.

**C. Problem definition.** A user can currently see an “IRN” that is not a government IRN. In a sales demo this becomes a false compliance claim. Expected behaviour: status, QR and PDFs state exactly what was issued, by whom, and whether the portal accepted it.

**D. Implementation instructions.** Define a single status enum: `not_generated`, `internal_reference`, `submitted`, `gstn_issued`, `cancelled`, `failed`, `verification_failed`. Return provider, environment, ack, verification and a human explanation. Update the invoice list/detail, PDF and export to show the label. Disable “download e-invoice” for internal references or watermark it “Internal reference — not a GSTN IRN”. Add an API test that no internal reference can serialize as `gstn-issued`.

**E. Testing strategy.** Unit: status derivation. Component: labels, watermark, accessible text. API: every status shape. Snapshot: PDF and UI. Negative: internal reference cannot show ack or verified QR. Regression: existing consumers still receive `irn`/`irnDate`.

**F. Acceptance criteria.**
- [ ] No screen or PDF calls an internal hash an IRN.
- [ ] `gstn-issued` requires a validated portal response and verified QR.
- [ ] Cancelled/failed/verification-failed states are distinct.
- [ ] Existing API fields remain available.
- [ ] A sales demo cannot accidentally present a simulation as real.

**G. Evidence and reporting.** Report status model, UI/PDF changes, tests, and any stale copy found elsewhere.
