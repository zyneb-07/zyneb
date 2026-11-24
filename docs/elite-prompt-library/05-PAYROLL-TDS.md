# Domain 5 — Payroll, TDS and Tax

**Verified baseline.** `lib/server/payroll-calculator.ts`, `payroll.ts`, `payroll-api.ts`, `lib/server/form16-pdf.ts` (explicitly **Part B** only), `lib/server/tds.ts`, and Prisma models `PayrollEmployee`, `PayrollSalaryStructure`, `PayrollRun`, `PayrollRunEmployee`, `TdsEntry`. A quarterly return engine exists at `lib/engine/tds-returns.ts` and is reached through `app/api/ca/compute/route.ts`, but there is no dedicated 24Q/26Q/27Q filing workflow or FVU output. `POST /api/payroll/calculate` and `POST /api/tax/form-16` exist.

Statutory payroll is high-liability. Every rule must be versioned by financial year and effective date; no hard-coded slab may silently apply to the wrong year.

---

<a id="pay-01"></a>

### PAY-01 — Harden the payroll calculation engine with versioned statutory rules

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **—** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `lib/server/payroll-calculator.ts`, `payroll.ts`, `payroll-api.ts`, `app/api/payroll/calculate/route.ts`, `app/api/payroll/route.ts`, and `__tests__/unit/payroll*.test.ts`. Trace one employee from salary structure to gross, statutory deductions, TDS and net. Identify hard-coded percentages, flat amounts and slabs.

**C. Problem definition.** Payroll v1 covers gross-to-net with EPF/ESI percentages and a flat professional tax, but rules are not clearly versioned by FY/state and edge cases (mid-month join, loss of pay, arrears, rounding) can produce an indefensible payslip. Expected behaviour: deterministic, rule-versioned calculations with an audit trail per component.

**D. Implementation instructions.** Move statutory parameters into a versioned rule set keyed by financial year, state and effective date. Support mid-month proration, loss of pay, salary revision effective mid-month, arrears, rounding policy (round-half-up at the employee level), and per-component ceilings. Compute EPF/ESI/PT/TDS with explicit bases and show each component’s rule ID. Use integer paise internally. Persist the rule version used on every payroll run. Do not change existing API fields; add detail.

**E. Testing strategy.** Unit: each component, ceiling boundaries, proration, LOP, rounding, mid-year revision, zero salary, negative adjustments. Oracle fixtures per FY. Integration: run payroll for a mixed employee set. API: calculation response matches persisted run. Negative: unknown state/FY rejects, not defaults. Regression: existing payroll tests.

**F. Acceptance criteria.**
- [ ] Every statutory amount cites a rule ID and version.
- [ ] Mid-month and LOP cases match hand-computed fixtures.
- [ ] No hard-coded percentage/slab is applied without a version.
- [ ] Money is integer paise; totals reconcile exactly.
- [ ] An unknown FY/state fails with an actionable error.
- [ ] Existing payroll endpoints remain compatible.

**G. Evidence and reporting.** Report rules extracted, fixtures, edge cases covered, and any statutory interpretation requiring a CA.

---

<a id="pay-02"></a>

### PAY-02 — Implement Form 16 Part A with quarterly TDS and challan evidence

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **PAY-01, PAY-04** · External **none** (TRACES data may be imported) · Wave **3**

**B. Context and repository investigation.** Inspect `lib/server/form16-pdf.ts` (Part B only, verified), `app/api/tax/form-16/route.ts`, `TdsEntry`, payroll models, and any challan model. Determine whether employer TAN, employee PAN, quarterly deduction totals, challan serial, deposit date and section 192 details are stored.

**C. Problem definition.** A Form 16 without Part A is not a valid certificate; employees and assessees need the quarterly TDS/challan summary. Expected behaviour: Part A generated from reconciled payroll/TDS data with challan linkage, or an explicit “not available” when evidence is missing.

**D. Implementation instructions.** Extend the Form 16 statement with Part A: employer name/address/TAN, employee name/PAN, FY/AY, quarterly TDS deducted and deposited, challan serial and date, section, and total. Reconcile TDS payable from payroll against challans paid; block issuance if a quarter is unreconciled unless an authorised override with reason is recorded. Generate Part A and Part B in one PDF or two clearly labelled documents. Include a verification hash. Do not fabricate challan data.

**E. Testing strategy.** Unit: quarter aggregation, challan matching, mismatches, missing PAN/TAN, revised payroll. Integration: payroll → TDS → challan → Part A. API: generate with/without challans. Negative: unreconciled quarter cannot silently issue. Regression: Part B unchanged.

**F. Acceptance criteria.**
- [ ] Part A contains all statutory fields and quarterly totals.
- [ ] Each quarter links to a challan or is marked unreconciled.
- [ ] Issuance is blocked on material mismatch unless overridden with an audit trail.
- [ ] Part B output remains unchanged.
- [ ] The PDF includes a verification hash and issue date.
- [ ] No invented challan or TDS data exists.

**G. Evidence and reporting.** Report fields, reconciliation rules, fixtures, and evidence required from TRACES/26AS.

---

<a id="pay-03"></a>

### PAY-03 — Complete Form 16 Part B: exemptions, Chapter VI-A and rebate

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **PAY-01** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `buildForm16Statement`, `buildForm16Blocks`, `form16Totals` and `__tests__/unit/form16-pdf.test.ts`. Determine which allowances/exemptions, standard deduction, Chapter VI-A, rebate 87A, surcharge and cess are represented, and whether the chosen tax regime is recorded.

**C. Problem definition.** Part B currently reflects payroll totals but may not present the statutory computation an assessee needs, especially under the old vs new regime. Expected behaviour: a complete, regime-aware Part B whose totals reconcile to payroll and Form 24Q.

**D. Implementation instructions.** Add regime selection (old/new) with the option comparison, standard deduction, HRA/LTA and other exempt allowances, Chapter VI-A deductions, rebate, surcharge, cess, relief and final tax. Show the computation line by line with rule IDs. Reconcile total tax deducted to payroll TDS and 24Q. Include a disclaimer where employee declarations are unverified. Keep the existing statement JSON backward compatible by adding fields.

**E. Testing strategy.** Unit: each deduction, regime comparison, rebate boundary, surcharge boundary, cess, zero tax, negative taxable income. Oracle fixtures per FY. Integration: payroll → Part B totals. Negative: invalid PAN/regime; declaration mismatch. Regression: existing PDF snapshot.

**F. Acceptance criteria.**
- [ ] Part B shows a complete computation with rule IDs.
- [ ] Old/new regime comparison is correct for fixtures.
- [ ] Total tax reconciles to payroll and 24Q.
- [ ] Unverified declarations are disclosed.
- [ ] PDF text is extractable and accessible.
- [ ] Existing API fields remain valid.

**G. Evidence and reporting.** Report computation coverage, fixtures, reconciliation output, and any rule requiring legal review.

---

<a id="pay-04"></a>

### PAY-04 — Build a dedicated Form 24Q return workflow with FVU-compatible output

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **PAY-01, PAY-02** · External **NSDL/RPU validation tools for certification** · Wave **3**

**B. Context and repository investigation.** Inspect `lib/engine/tds-returns.ts` (`prepareTdsReturn`, `TdsForm`, 24Q/26Q/27Q shape), `app/api/ca/compute/route.ts`, `__tests__/unit/tds-returns.test.ts`, and `lib/server/tds.ts`. Determine whether the engine produces a filing-shaped dataset only or a validated FVU-compatible file. Check whether 24Q has a persisted return, acknowledgement and correction flow.

**C. Problem definition.** An engine reachable only through a generic compute route is not a filing workflow. Expected behaviour: prepare, validate, review, generate the statutory file, file, and store the acknowledgement and correction history.

**D. Implementation instructions.** Add a `TdsReturn`/`TdsReturnVersion` model and a 24Q workflow: select FY/quarter/TAN, aggregate deductee rows (PAN, section 192, salary, TDS), validate PAN/TAN formats and duplicates, produce the prescribed statement file, and store a hash. Add validations for challan totals, deductor details and employee counts. Provide a review diff against the prior quarter. Support original and revised returns with versioning. Add a filing gateway integration only when credentials exist; until then label the output `prepared-not-filed`. Do not claim FVU acceptance without running the official validator.

**E. Testing strategy.** Unit: aggregation, duplicate PAN, missing PAN, section mismatch, quarter boundaries, rounding. Golden files for a full FY. Integration: payroll → 24Q. API: prepare/validate/revise. Negative: challan mismatch, wrong TAN, duplicate return. Regression: existing `prepareTdsReturn` tests.

**F. Acceptance criteria.**
- [ ] 24Q is a persisted, versioned workflow, not a stateless compute call.
- [ ] Output follows the prescribed statement structure and passes structural validation.
- [ ] Duplicate/missing PAN and section errors block filing.
- [ ] Revised returns preserve the original and diff.
- [ ] The UI states clearly whether the file was validated/filed.
- [ ] No FVU acceptance is claimed without official validation evidence.

**G. Evidence and reporting.** Report schema, golden files, validation performed, filing status, and external validation still required.

---

<a id="pay-05"></a>

### PAY-05 — Build the Form 26Q return workflow for non-salary TDS

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **PAY-04** · External **RPU/FVU validation** · Wave **3**

**B. Context and repository investigation.** Inspect `prepareTdsReturn` handling of 26Q, `NON_RESIDENT_SECTIONS`, `lib/engine/tds-sections.ts`, `lib/server/tds.ts`, and the `TdsEntry` model. Determine whether non-salary deductions (contractor, professional, rent, interest) are captured with the required section, PAN, payment date and challan linkage.

**C. Problem definition.** 26Q covers most vendor TDS and is a common source of notices. There is no dedicated workflow, and section/date/challan errors are easy to make. Expected behaviour: a validated 26Q with deductor/deductee/challan reconciliation and correction support.

**D. Implementation instructions.** Add 26Q preparation: select FY/quarter/TAN, aggregate non-salary deductions by section and deductee, validate that section 192 is excluded and non-resident sections are flagged for 27Q, validate PAN and lower/nil deduction certificates, reconcile challans, and generate the statement file. Support original/revised versions. Add a worklist for missing PAN and threshold exceptions. Link to vendor master data where available.

**E. Testing strategy.** Unit: section routing, threshold, lower-deduction certificate, missing PAN, duplicate deductee, rounding. Golden files. Integration: books/vendor TDS → 26Q. API: prepare/validate/revise. Negative: salary row in 26Q, non-resident row misplaced. Regression: 24Q unaffected.

**F. Acceptance criteria.**
- [ ] 26Q excludes salary and routes non-resident sections to 27Q with a warning.
- [ ] Challan totals reconcile to deductions.
- [ ] Missing PAN and certificate exceptions are explicit.
- [ ] Revised returns are versioned and diffable.
- [ ] Structural validation passes on golden files.
- [ ] No acceptance claim without official validation.

**G. Evidence and reporting.** Report rules, fixtures, reconciliation, and unresolved statutory questions.

---

<a id="pay-06"></a>

### PAY-06 — Build the Form 27Q workflow for payments to non-residents

**A. Identity.** Priority **P2** · Complexity **L** · Depends on **PAY-05** · External **RPU/FVU; DTAA references** · Wave **4**

**B. Context and repository investigation.** Inspect `NON_RESIDENT_SECTIONS` in `lib/engine/tds-returns.ts`, any DTAA/treaty data, `TdsEntry`, and vendor/counterparty models. Determine whether country, tax residency, TRC, Form 15CA/15CB and beneficial-owner data are captured.

**C. Problem definition.** 27Q has different deductee fields and higher penalty exposure; using 26Q semantics produces invalid returns. Expected behaviour: a dedicated 27Q with country, residency, treaty rate and documentary evidence.

**D. Implementation instructions.** Add 27Q preparation with country code, tax residency, DTAA article/rate, beneficial owner, gross-up, surcharge/cess and PAN/unique identification. Validate that only non-resident payments are included. Capture TRC/Form 15CA/15CB references as evidence. Reconcile challans. Support revisions. Flag missing treaty documentation before filing. Do not compute a treaty rate without a documented source and effective date.

**E. Testing strategy.** Unit: country/rate mapping, no-PAN case, gross-up, surcharge, treaty missing, domestic row rejected. Golden files. Integration: vendor payment → 27Q. API: prepare/validate. Negative: resident section in 27Q. Regression: 26Q unaffected.

**F. Acceptance criteria.**
- [ ] 27Q includes residency, country and treaty fields.
- [ ] Domestic payments cannot enter 27Q.
- [ ] Missing treaty evidence blocks filing or requires an override.
- [ ] Rates cite a source and effective date.
- [ ] Challans reconcile.
- [ ] Structural output passes validation.

**G. Evidence and reporting.** Report data model, treaty source, fixtures, and legal-review needs.

---

<a id="pay-07"></a>

### PAY-07 — Implement EPF and ESI statutory files, challans and reconciliation

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **PAY-01** · External **EPFO/ESIC portal sandbox for acceptance** · Wave **3**

**B. Context and repository investigation.** Inspect `payroll-calculator.ts` EPF/ESI computation, `PayrollRunEmployee`, any ECR/challan references, and `lib/engine/ca-payroll-operations.ts`. Determine whether ECR/ESI contribution files are generated and whether employer/employee shares, ceilings and EPS diversion are modelled.

**C. Problem definition.** Calculating deductions is not filing. Firms still re-key ECR/ESI data, creating mismatch and penalty risk. Expected behaviour: generated statutory files, challan tracking, and reconciliation to payroll.

**D. Implementation instructions.** Add EPF ECR and ESI contribution file generation with prescribed formats, employee UAN/IP/ESI numbers, wages, contributions and EPS diversion. Validate missing identifiers and duplicate UAN/IP. Track challan generation, payment and reconciliation to payroll. Add month/period locking. Store file hash and acknowledgement. Provide an exception report for employees with missing identifiers. Do not claim portal acceptance without a sandbox receipt.

**E. Testing strategy.** Unit: ceiling, EPS split, employer/employee share, round-off, missing UAN/IP, zero wage, new joiner/exit. Golden files. Integration: payroll run → files → challan → reconciliation. API: generate/download with authorization. Negative: duplicate UAN, period mismatch. Regression: payroll totals.

**F. Acceptance criteria.**
- [ ] EPF ECR and ESI files match payroll totals to the paisa.
- [ ] Missing identifiers produce an actionable exception, not a silent omission.
- [ ] Challan payment and reconciliation state are tracked.
- [ ] Period lock prevents retroactive changes without an adjustment.
- [ ] File hashes and acknowledgements are stored.
- [ ] No portal acceptance is claimed without evidence.

**G. Evidence and reporting.** Report formats used, fixtures, reconciliation, and external portal steps.

---

<a id="pay-08"></a>

### PAY-08 — Model state-wise professional tax with effective dates

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **PAY-01** · External **state notifications** · Wave **4**

**B. Context and repository investigation.** Inspect the professional tax logic in `payroll-calculator.ts` and `lib/engine/ca-payroll-operations.ts`. Determine whether it is a flat amount, which states are covered, and whether effective dates and slab changes are modelled. Check `lib/server/statutes.ts` / `statute-drift.ts` for a pattern to reuse.

**C. Problem definition.** A flat PT amount is wrong for most states and can create short deductions and interest. Expected behaviour: configurable, effective-dated state rules with exemptions and slab logic.

**D. Implementation instructions.** Add a PT rule table keyed by state, FY, effective date and employee category, with slabs, exemptions, month caps and special cases. Apply the rule effective on the payment date. Show the rule ID on the payslip. Add a coverage report of supported vs unsupported states; unsupported states must require explicit configuration, not silently default. Version rules and provide a diff when changed.

**E. Testing strategy.** Unit: at least five states with boundary salaries, exemptions, month caps, mid-year change. Integration: multi-state payroll. Negative: unsupported state fails clearly. Regression: existing PT tests.

**F. Acceptance criteria.**
- [ ] PT is computed from an effective-dated state rule, never a global flat amount.
- [ ] At least five states have fixtures covering slab boundaries.
- [ ] Unsupported states fail with a clear message.
- [ ] Rule changes are versioned and auditable.
- [ ] Payslips cite the rule used.
- [ ] Existing payroll output remains compatible.

**G. Evidence and reporting.** Report states covered, rule sources/dates, fixtures, and states intentionally unsupported.

---

<a id="pay-09"></a>

### PAY-09 — Support arrears, bonus, gratuity and full-and-final settlement

**A. Identity.** Priority **P2** · Complexity **L** · Depends on **PAY-01** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect payroll models and calculator for arrears, bonus, gratuity, notice pay, leave encashment and F&F. Check whether TDS sections and tax treatment differ (e.g. gratuity exemption, arrears relief u/s 89). Identify what is currently unsupported.

**C. Problem definition.** Real payroll cycles include revisions, bonuses and exits; a calculator that only handles a clean monthly run cannot replace incumbent payroll. Expected behaviour: these events are modelled with correct tax treatment and audit evidence.

**D. Implementation instructions.** Add event types: arrears (with prior-period allocation), bonus, commission, gratuity, leave encashment, notice pay, recovery and F&F. Compute tax per the applicable section with effective-dated rules; support Form 10E/89 relief data capture where applicable. Generate an F&F statement and payslip. Require approval for manual overrides. Persist the event and its tax basis. Do not net off recoveries without disclosing them.

**E. Testing strategy.** Unit: each event, tax exemption limits, arrears spread, negative recovery, zero/negative net, rounding. Integration: run containing multiple events. API: create/approve/settle. Negative: F&F without exit date; arrears without prior period. Regression: normal payroll unchanged.

**F. Acceptance criteria.**
- [ ] Each event type has a documented tax treatment and fixture.
- [ ] F&F statement itemises earnings, recoveries, statutory deductions and net.
- [ ] Manual overrides require approval and reason.
- [ ] Exemption/relief data is captured, not inferred.
- [ ] Normal payroll totals are unchanged.
- [ ] No negative net is silently paid.

**G. Evidence and reporting.** Report event model, tax treatment, fixtures, and items requiring legal confirmation.

---

<a id="pay-10"></a>

### PAY-10 — Reconcile payroll, TDS, challans and statutory returns end to end

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **PAY-01…07** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect payroll runs, `TdsEntry`, challan data, `form16-pdf`, `tds-returns`, and the audit/export modules. Determine whether there is a single reconciliation view proving gross-to-net, TDS payable vs deposited, and 24Q vs payroll.

**C. Problem definition.** Each payroll artefact can be individually plausible while disagreeing with the others; that is exactly what a notice exposes. Expected behaviour: one reconciliation report with explainable differences and sign-off.

**D. Implementation instructions.** Build a reconciliation service per org/FY/quarter: payroll gross and deductions vs payslips, TDS deducted vs deposited vs 24Q, EPF/ESI computed vs challans, and Form 16 totals vs payroll. Classify differences (timing, rounding, correction, error) and require resolution. Add a preparer/reviewer sign-off with evidence. Export PDF/CSV. Use integer paise and show the formula for each total.

**E. Testing strategy.** Unit: each reconciliation pair, timing difference, rounding, missing challan. Integration: full FY with a correction. API: run/read/sign-off. Authorization: roles and tenant. Negative: unresolved difference blocks sign-off. Regression: payroll totals.

**F. Acceptance criteria.**
- [ ] One report reconciles payroll, TDS, challans, 24Q and Form 16.
- [ ] Every difference has a class, amount and resolution.
- [ ] Sign-off requires a reviewer and stores evidence.
- [ ] Unresolved material differences block sign-off.
- [ ] Export is deterministic and auditable.
- [ ] No total is computed with floating-point money.

**G. Evidence and reporting.** Report reconciliation pairs, difference classes, fixture results, and unresolved items.
