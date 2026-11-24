# Domain 8 — Document Ingestion, OCR and AI

**Verified baseline.** There is no bundled OCR engine. `lib/server/mobile-capture.ts` parses OCR text supplied by the device, is deliberately conservative, reports missing fields and a confidence score, and rejects a photo without text with HTTP 422. Scanned/image-only PDFs are refused by `lib/file/parse.ts` with an actionable message. Text-layer bank PDFs are supported through `lib/engine/connectors/bank-statement.ts`. `app/api/mobile/invoice-capture/route.ts` creates a draft GST invoice from `ocrText`.

Any third-party OCR/LLM transfer is a data-protection decision. It must be opt-in, disclosed, contracted and recorded — never a hidden default.

---

<a id="ocr-01"></a>

### OCR-01 — Add an opt-in server OCR pipeline behind a vendor-neutral adapter

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **OCR-09** · External **OCR vendor account** · Wave **3**

**B. Context and repository investigation.** Inspect `lib/file/parse.ts` scanned-PDF rejection, `lib/server/mobile-capture.ts`, `lib/server/storage/`, upload routes, and any image handling. Confirm there is no image OCR dependency in `package.json`. Identify where a scanned PDF enters the system and what the user sees today.

**C. Problem definition.** The most common client artefact — a phone photo or scanned bill — cannot enter automatically, so CAs re-key. Expected behaviour: an explicitly enabled OCR path that turns a scanned document into text with page-level confidence, while preserving the honest refusal when OCR is disabled.

**D. Implementation instructions.** Define an `OcrProvider` port (`extract(buffer, mime, options) → pages[] with text, blocks, confidence`). Implement at least one adapter behind env configuration; do not hard-code a vendor. Add pre-processing (rotation, deskew, DPI), page limits, file-size limits and timeouts. Persist raw OCR text, page count, provider, model/version, language and confidence; never overwrite the original file. Gate the feature by tenant consent and env. When disabled, keep the current 422 with the same actionable message. Do not send documents to a provider without a recorded consent decision.

**E. Testing strategy.** Unit: adapter contract, page mapping, limits, confidence aggregation. Integration: stub provider success/failure/timeout/partial pages. API: OCR enabled/disabled. Security: no document leaves without consent; logs redact content. Negative: encrypted/corrupt PDF, oversized file, zero-text scan. Regression: text-layer PDF path unchanged.

**F. Acceptance criteria.**
- [ ] OCR is off by default and requires explicit tenant consent.
- [ ] The provider is replaceable through one adapter.
- [ ] Original files are preserved; OCR output is separate and provenance-stamped.
- [ ] Disabled OCR preserves the current honest 422.
- [ ] Limits prevent resource exhaustion.
- [ ] No document is sent externally without an auditable consent record.

**G. Evidence and reporting.** Report provider, data flow, consent gate, fixtures, and privacy review items.

---

<a id="ocr-02"></a>

### OCR-02 — Extract invoice header fields from images with measurable accuracy

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **OCR-01** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `mobile-capture.ts` (`ExtractedInvoiceValues`, regex patterns, `amountOnLine`, date parsing), `gst-invoice-capture.ts`, and `gst-invoices.ts`. Determine which header fields are extracted, how ambiguity is handled, and what happens when a total does not equal taxable value plus tax.

**C. Problem definition.** Regex-only extraction works on clean text but fails on real layouts, multi-column invoices and tax summaries. Expected behaviour: field extraction with per-field confidence, arithmetic validation and explicit “needs review” instead of a wrong draft.

**D. Implementation instructions.** Build a layered extractor: layout-aware text blocks, labelled-field candidates, vendor templates, then generic regex. Extract invoice number, date, supplier/recipient GSTIN, taxable value, CGST/SGST/IGST/cess, total, HSN/SAC, vendor name and place of supply. Validate arithmetic (`taxable + taxes = total` within rounding) and GSTIN checksum. Return per-field confidence and issues. Never choose the first number on a line when multiple candidates exist without a reason. Keep deterministic behaviour for the same text.

**E. Testing strategy.** Unit: labelled layouts, multi-column, tax summary, discount, round-off, missing fields, multiple GSTINs, date formats. Oracle fixtures with expected fields. Negative: arithmetic mismatch must lower confidence and flag review. Regression: existing mobile capture tests.

**F. Acceptance criteria.**
- [ ] Each extracted field has a value, confidence and source span.
- [ ] Arithmetic mismatch is detected and routed to review.
- [ ] GSTIN checksum is validated.
- [ ] Ambiguous candidates are not silently chosen.
- [ ] Same text yields the same extraction.
- [ ] Accuracy is measured on the benchmark from OCR-10.

**G. Evidence and reporting.** Report extractor design, field coverage, benchmark results, and layouts not supported.

---

<a id="ocr-03"></a>

### OCR-03 — Validate GSTIN structurally and against the portal where permitted

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **OCR-02** · External **GSTN validation API/GSP** · Wave **3**

**B. Context and repository investigation.** Inspect `app/api/gst/suppliers/validate-gstin/route.ts`, `lib/engine/gst-rate-validation.ts`, GSTIN regexes in `mobile-capture.ts`, supplier onboarding, and any GSTIN checksum utility. Determine whether validation is regex-only and whether the legal name/status is fetched.

**C. Problem definition.** A regex-valid GSTIN can be cancelled, inactive or belong to a different legal entity. Expected behaviour: structural checksum validation plus an optional portal lookup with provenance, and a clear “unverified” state offline.

**D. Implementation instructions.** Implement the GSTIN checksum algorithm and state-code validation with fixtures. Add an optional portal verification adapter that returns legal name, trade name, status, registration date and jurisdiction, with consent and rate limits. Treat “active”, “cancelled”, “suspended”, “not found” and “unavailable” distinctly. Cache with a short TTL and record the source/time. Never mark a GSTIN verified from a regex alone. Flag mismatches between extracted name and portal legal name.

**E. Testing strategy.** Unit: checksum valid/invalid, state codes, length, characters, cancelled/suspended/not-found responses. Integration: stub portal success/failure. API: validation route. Negative: regex-only must not return `verified`. Security: no bulk scraping; rate limit.

**F. Acceptance criteria.**
- [ ] Checksum and state code are validated locally.
- [ ] Portal status is distinguished from structural validity.
- [ ] Unverified/unavailable states are explicit.
- [ ] Verification carries source and timestamp.
- [ ] Name mismatch is surfaced, not auto-corrected.
- [ ] Portal calls are consented, rate-limited and audited.

**G. Evidence and reporting.** Report checksum fixtures, portal contract, cache policy, and external API constraints.

---

<a id="ocr-04"></a>

### OCR-04 — Identify vendors and reconcile them to master data

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **OCR-02** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect supplier/vendor models, `supplier-reconciliation.ts`, `gst-suppliers` onboarding routes, and `mobile-capture.ts` vendor name extraction. Determine whether aliases, GSTIN, bank details and address are used for matching.

**C. Problem definition.** Free-text vendor names create duplicate suppliers and break 2B reconciliation. Expected behaviour: deterministic vendor resolution with confidence, alias learning and manual confirmation for ambiguity.

**D. Implementation instructions.** Build a resolver that scores candidate vendors by GSTIN exact match, normalised name, alias, address, bank account and prior invoice history. Return ranked candidates with reasons. Auto-link only exact GSTIN or high-confidence unique matches; otherwise require review. Allow alias creation with actor. Do not merge vendors automatically. Persist the resolution decision on the invoice.

**E. Testing strategy.** Unit: GSTIN match, exact/fuzzy name, alias, abbreviation, multiple candidates, no candidate. Integration: invoice capture → vendor resolution. API: confirm/link. Negative: ambiguous auto-link. Regression: existing supplier flows.

**F. Acceptance criteria.**
- [ ] Exact GSTIN match links deterministically.
- [ ] Ambiguous names require confirmation.
- [ ] Alias learning is audited.
- [ ] No automatic vendor merge occurs.
- [ ] Resolution reasons are stored with the invoice.
- [ ] Duplicate vendor creation is reduced and measured.

**G. Evidence and reporting.** Report scoring, thresholds, fixtures, and duplicate-rate measurement.

---

<a id="ocr-05"></a>

### OCR-05 — Extract line items and allocate tax correctly

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **OCR-02** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `GstInvoice` line-item models, `gst-invoices.ts`, `mobile-capture.ts` (currently single-line assumptions), and the e-invoice payload mapping which uses HSN `000000` and one item. Determine whether the schema supports multiple lines and per-line tax.

**C. Problem definition.** A header-only draft cannot support HSN-wise reporting, e-invoicing or input tax allocation. Expected behaviour: line extraction with quantity, rate, taxable value, tax rate/amount and HSN, reconciling to the header.

**D. Implementation instructions.** Add table extraction for line items with row grouping and column inference. Support description, HSN/SAC, quantity, UQC, rate, discount, taxable value, GST rate and tax amount. Validate `sum(lines) = header taxable/tax` within rounding; if not, flag the invoice for review rather than forcing a plug. Preserve raw table text as evidence. Allow manual correction with audit. Keep single-line legacy input working.

**E. Testing strategy.** Unit: 1/3/10-line tables, merged cells, multi-page, discount, cess, rounding, missing HSN. Oracle fixtures. Integration: capture → draft with lines. Negative: line sum mismatch. Regression: existing single-line capture/API.

**F. Acceptance criteria.**
- [ ] Multi-line invoices preserve every line and reconcile to header totals.
- [ ] HSN/SAC, quantity and tax rate are captured where present.
- [ ] Mismatch routes to review, never a silent plug.
- [ ] Manual corrections are audited.
- [ ] Single-line legacy path remains valid.
- [ ] Raw table evidence is retained.

**G. Evidence and reporting.** Report table model, fixtures, reconciliation results, and layouts not supported.

---

<a id="ocr-06"></a>

### OCR-06 — Calibrate confidence scoring and thresholds per field

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **OCR-02, OCR-03** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect the `confidence` calculation in `mobile-capture.ts` and any threshold usage in draft creation. Determine whether confidence is a simple count of found fields and whether it is calibrated against correctness.

**C. Problem definition.** A confidence number that is not calibrated gives false assurance and lets wrong drafts auto-post. Expected behaviour: per-field confidence with measured calibration and conservative auto-accept thresholds.

**D. Implementation instructions.** Produce per-field confidence from OCR confidence, pattern strength, agreement between candidates, checksum validity and arithmetic consistency. Calibrate on the labelled benchmark (reliability curve / precision at threshold). Set auto-accept only for fields meeting a measured precision target; everything else goes to review. Expose the reasons for the score. Recalibrate when the provider/model changes and version the calibration.

**E. Testing strategy.** Unit: score composition, monotonicity, missing fields. Calibration: precision/recall at thresholds on the benchmark. Integration: auto-accept vs review routing. Negative: a high OCR confidence with failed checksum must not auto-accept. Regression: existing capture.

**F. Acceptance criteria.**
- [ ] Confidence is per field and explainable.
- [ ] Calibration is measured and documented.
- [ ] Auto-accept meets a stated precision target.
- [ ] Failed checksum/arithmetic cannot auto-accept.
- [ ] Model/provider changes trigger recalibration.
- [ ] Thresholds are configurable per tenant with audit.

**G. Evidence and reporting.** Report scoring, calibration curve, thresholds, and false-accept measurement.

---

<a id="ocr-07"></a>

### OCR-07 — Build the human review queue for low-confidence drafts

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **OCR-06** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect draft invoice creation, review states, `app/(app)/operations`, `document-requests`, and any approval flow. Determine whether a low-confidence draft is currently created silently or rejected.

**C. Problem definition.** Without a review queue, low-confidence extraction either pollutes the ledger or is thrown away. Expected behaviour: every uncertain document becomes a review task with the image, extracted fields, reasons and one-click correction.

**D. Implementation instructions.** Add a `DocumentReviewTask` model: source file, extraction, field issues, assignee, status, resolution. Route low-confidence or arithmetic-mismatch drafts to the queue; do not post them to the ledger. Build a side-by-side review UI (image/text vs fields) with keyboard-first correction. Capture corrections as labelled data for calibration. Support bulk assign, SLA and audit. On approval, create the invoice with provenance linking back to the task.

**E. Testing strategy.** Unit: routing rules, task state machine. Component: review UI, keyboard. Integration: capture → task → approve → invoice. API: list/assign/resolve. Authorization: roles/tenant. Negative: approval without required fields. Regression: high-confidence auto-draft.

**F. Acceptance criteria.**
- [ ] Low-confidence documents never post automatically.
- [ ] Every task shows source, extracted fields and reasons.
- [ ] Approval creates an invoice linked to the task and source.
- [ ] Corrections are stored as labelled data.
- [ ] Queue is filterable, assignable and audited.
- [ ] SLA/age is visible.

**G. Evidence and reporting.** Report routing rules, task model, UI flow, and correction data captured.

---

<a id="ocr-08"></a>

### OCR-08 — Detect duplicate documents and duplicate invoices

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **OCR-02** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect invoice uniqueness constraints, `mobile-capture.ts` dedupe (if any), upload storage keys, and `gst-invoices.ts`. Determine whether duplicate detection uses file hash, perceptual hash, invoice identity or both.

**C. Problem definition.** The same bill photographed twice creates duplicate ITC claims and vendor balances. Expected behaviour: duplicate detection at file and invoice identity level, with a review path for near-duplicates.

**D. Implementation instructions.** Compute a content hash and a perceptual hash for images; compare against existing documents per tenant. Separately detect invoice identity (supplier GSTIN + invoice number + date + amount). Block exact duplicates with an actionable message; flag near-duplicates for review. Do not merge documents automatically. Store the matched document references. Handle legitimate repeated invoices with the same number across FYs via date/period.

**E. Testing strategy.** Unit: exact file, resized/rotated image, same identity different file, same number different supplier, credit note vs invoice. Integration: capture duplicate. API: duplicate response. Negative: false positive on a legitimate repeat. Performance: index lookup at scale.

**F. Acceptance criteria.**
- [ ] Exact duplicates are blocked with a reference to the original.
- [ ] Near-duplicates are flagged, not blocked silently.
- [ ] Identity matching uses supplier + number + date + amount.
- [ ] Legitimate repeats are not falsely blocked.
- [ ] Matches are stored and auditable.
- [ ] Lookup performance is measured.

**G. Evidence and reporting.** Report hashing, thresholds, fixtures, false-positive/negative results, and indexes.

---

<a id="ocr-09"></a>

### OCR-09 — Make AI/OCR data processing private, consented and documented

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **—** · External **DPDP review** · Wave **1**

**B. Context and repository investigation.** Inspect `lib/server/dpdp.ts`, consent models, `lib/llm/providers.ts`, OCR provider configuration, `docs/privacy-and-compliance.md`, and retention code. Determine what data would leave the deployment for OCR/LLM, under which contract, and whether consent is recorded per tenant.

**C. Problem definition.** Uploading client invoices to a third party without consent violates DPDP and the product’s own privacy posture. Expected behaviour: explicit opt-in, data minimisation, retention limits, subprocessor disclosure and a no-training guarantee.

**D. Implementation instructions.** Add a tenant-level OCR/AI consent record with purpose, provider, data categories, retention, cross-border transfer and revocation. Default to local/no-transfer. Send only the minimum necessary (e.g. cropped page, redacted fields where feasible). Enforce retention and deletion. Add a provider registry with DPA/subprocessor status. Document in the privacy policy and trust page. Add a runtime guard: no external call without an active consent. Provide an audit log of transfers (metadata only).

**E. Testing strategy.** Unit: consent gate, expiry/revocation, data minimisation. Integration: external call blocked without consent; allowed with it. API: consent read/update. Security: no content in logs. Negative: revoked consent; provider not approved. Documentation review.

**F. Acceptance criteria.**
- [ ] No OCR/LLM data leaves the deployment without an active tenant consent.
- [ ] Consent covers purpose, provider, data, retention and cross-border transfer.
- [ ] Only the minimum data is sent.
- [ ] Revocation stops future transfers and triggers retention handling.
- [ ] Subprocessors are disclosed.
- [ ] Transfers are auditable without storing content.

**G. Evidence and reporting.** Report data flow, consent model, provider terms, retention, and legal review items.

---

<a id="ocr-10"></a>

### OCR-10 — Benchmark OCR and extraction accuracy on a labelled corpus

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **OCR-02, OCR-05, OCR-06** · External **200 anonymised invoices** · Wave **4**

**B. Context and repository investigation.** Inspect existing test fixtures and any accuracy claims in docs. Determine whether there is a labelled invoice corpus, a ground-truth schema and a repeatable evaluation script.

**C. Problem definition.** Accuracy claims without a benchmark are marketing. Expected behaviour: a reproducible benchmark reporting field-level precision/recall and end-to-end draft correctness, with failures classified.

**D. Implementation instructions.** Create an anonymised corpus of at least 200 invoices across formats (printed, phone photo, scan, multi-page, regional language where supported). Define ground truth for header fields and lines. Build `scripts/benchmark-ocr.mts` that runs extraction, computes exact/normalised match, per-field precision/recall/F1, line-item accuracy, arithmetic pass rate and review-routing rate. Publish results with provider/model/version and date. Never commit real customer data. Track regressions per release.

**E. Testing strategy.** Benchmark determinism, corpus integrity, anonymisation scan. Unit: metric calculations against synthetic ground truth. CI: a small labelled subset runs per PR; full benchmark on release. Negative: fabricated result file rejected by hash.

**F. Acceptance criteria.**
- [ ] At least 200 labelled, anonymised invoices exist.
- [ ] Metrics are reproducible and versioned.
- [ ] Amount and GSTIN accuracy targets are stated and measured.
- [ ] Failures are classified by layout/quality/language.
- [ ] Results include provider/version/date.
- [ ] No customer-identifying data is committed.

**G. Evidence and reporting.** Report corpus composition, metrics, failure analysis, and claims that can/cannot be supported.
