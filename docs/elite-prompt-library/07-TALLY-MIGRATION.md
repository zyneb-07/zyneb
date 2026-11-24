# Domain 7 — Tally Migration and Data Import

**Verified baseline.** `scripts/import-tally.mts` (507 lines) claims support for Tally ERP 9 XML, voucher mapping, duplicate detection, preview, reconciliation and idempotency. Connector code exists in `lib/engine/connectors/tally.ts`, `lib/engine/tally-connector.ts`, and `lib/server/coa-mapping.ts`. `lib/server/migration-contract.ts` and `__tests__/unit/migration-contract.test.ts` exist. End-to-end migration with real firm data is **not proven** in the repository.

Migration is the strongest switching-cost argument against Tally. Every task must preserve the ability to roll back without touching the customer’s source data.

---

<a id="tal-01"></a>

### TAL-01 — Harden the Tally XML parser against real-world exports

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **—** · External **anonymised real Tally exports** · Wave **1**

**B. Context and repository investigation.** Read `scripts/import-tally.mts` parsing section, `lib/engine/connectors/tally.ts`, `lib/engine/tally-connector.ts`, and any fixtures under `__tests__`/`data`. Determine how namespaces, nested `LEDGERENTRIES.LIST`, `ALLLEDGERENTRIES.LIST`, `BILLALLOCATIONS`, dates (`YYYYMMDD`), amounts (negative conventions), Unicode/company names and malformed XML are handled.

**C. Problem definition.** A parser that works on a sample can fail on a firm’s five-year export due to namespace variants, encoding, missing fields or unexpected voucher types. Expected behaviour: a strict, streaming, well-diagnosed parser that never silently drops a record.

**D. Implementation instructions.** Implement a streaming parser with explicit schema per element, support TallyPrime and ERP 9 variants, handle UTF-8/UTF-16 and BOM, normalise dates and signed amounts, and preserve unknown elements in a raw bag for diagnosis. Enforce size limits and entity-expansion protection. Produce a parse report: records seen, accepted, rejected with reason and source location. Never infer a missing amount as zero. Add a fixture suite of anonymised snippets.

**E. Testing strategy.** Unit: namespaces, nested entries, signs, dates, Unicode, malformed XML, truncated file, duplicate elements, unknown voucher type. Fuzz/property: random truncation does not crash. Performance: 100 MB / 1M vouchers under a stated budget. Negative: XXE/entity expansion blocked. Regression: existing parser tests.

**F. Acceptance criteria.**
- [ ] Every source voucher is accepted or reported with a reason; none silently dropped.
- [ ] Dates and debit/credit signs are correct for all fixtures.
- [ ] Malformed XML produces a precise error and location.
- [ ] Entity expansion/XXE is blocked.
- [ ] Parse report is persisted with counts and hashes.
- [ ] 1M-voucher import meets the measured budget.

**G. Evidence and reporting.** Report parser design, fixtures, performance measurement, and formats not covered.

---

<a id="tal-02"></a>

### TAL-02 — Make ledger mapping deterministic, reviewable and reversible

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **TAL-01** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `lib/server/coa-mapping.ts`, `coa-hierarchy.ts`, Tally ledger extraction, and the chart-of-accounts models. Determine how ledger names are normalised, how groups/parents are mapped, and whether unmatched ledgers are surfaced.

**C. Problem definition.** Ledger mapping errors silently distort every downstream statement. Automatic fuzzy mapping can look confident and be wrong. Expected behaviour: suggested mappings with confidence, mandatory review for ambiguous accounts, and a reversible mapping version.

**D. Implementation instructions.** Build a mapping workspace: normalise names (case, punctuation, suffixes), match to existing COA by exact/alias/fuzzy score, show parent group and opening balance, and require explicit confirmation for anything below a high threshold. Store mapping version, actor and timestamp. Allow bulk mapping by group with preview. Preserve unmapped ledgers as a blocked state. Support re-mapping without re-importing. Never merge two ledgers with different balances unless the user confirms.

**E. Testing strategy.** Unit: normalisation, aliases, ambiguous names, duplicate names, unmapped. Integration: mapping preview → apply → reverse. API: save/version. Negative: low-confidence auto-apply; merging unequal balances. Regression: existing COA mapping.

**F. Acceptance criteria.**
- [ ] Every Tally ledger is mapped or explicitly unresolved.
- [ ] Ambiguous mappings require human confirmation.
- [ ] Mapping is versioned and reversible.
- [ ] Ledgers with different balances are never silently merged.
- [ ] The preview shows the resulting COA and opening totals.
- [ ] Mapping changes are audited.

**G. Evidence and reporting.** Report mapping algorithm, thresholds, coverage on fixtures, and unresolved ledgers.

---

<a id="tal-03"></a>

### TAL-03 — Map every Tally voucher type and tax ledger correctly

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **TAL-01, TAL-02** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect voucher mapping in `scripts/import-tally.mts`, `lib/engine/tally-connector.ts`, the Prisma journal/voucher models, and GST invoice models. Inventory voucher types: Sales, Purchase, Payment, Receipt, Contra, Journal, Credit/Debit Note, Delivery Note, Rejection, Stock Journal, Physical Stock. Identify tax ledger handling (CGST/SGST/IGST/cess), round-off, discounts and RCM.

**C. Problem definition.** Voucher mapping that ignores tax ledgers or round-off produces a trial balance that balances but a GST return that is wrong. Expected behaviour: each voucher maps to a typed document with tax components and a source reference.

**D. Implementation instructions.** Implement a voucher mapping table with required fields per type, tax-ledger detection, party/GSTIN resolution, invoice numbering, place of supply, HSN where available, round-off posting, and bill allocations. Preserve the original voucher number/date/guid as source keys. Handle negative/return vouchers. Reject unsupported types explicitly rather than importing a journal guess. Add a per-type count and value summary.

**E. Testing strategy.** Unit: each voucher type, tax split, round-off, discount, RCM, returns, missing party. Golden mapping fixtures. Integration: voucher set → journals + invoices. Negative: unsupported type; tax total mismatch. Regression: trial balance totals.

**F. Acceptance criteria.**
- [ ] Every supported voucher type maps to a typed document.
- [ ] Tax ledgers produce correct GST components.
- [ ] Round-off is posted and disclosed.
- [ ] Unsupported types are rejected with a reason, not guessed.
- [ ] Source voucher identity is preserved.
- [ ] Per-type summaries reconcile to source totals.

**G. Evidence and reporting.** Report mapping table, type coverage, fixtures, and types intentionally unsupported.

---

<a id="tal-04"></a>

### TAL-04 — Support multi-year historical migration with incremental re-import

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **TAL-03** · External **real historical exports** · Wave **3**

**B. Context and repository investigation.** Inspect the import script’s company/period handling, `migration-contract.ts`, period locks, and any watermark/changelog logic. Determine whether multi-year data, opening balances and re-imports are supported without duplication.

**C. Problem definition.** Firms switch with three to five years of history; a single-year importer forces parallel systems. Expected behaviour: ordered, incremental migration that preserves history and can resume safely.

**D. Implementation instructions.** Add migration batches by company/FY with deterministic source IDs. Import masters first, then opening balances, then vouchers in date order. Enforce period order and lock imported periods. Support incremental re-import using source GUID + content hash; skip unchanged, update changed with a version, flag deletions. Persist a migration manifest. Never import future-dated vouchers into a locked period without explicit handling.

**E. Testing strategy.** Unit: ordering, duplicates, changed voucher, deleted voucher, multi-year. Integration: three-year fixture. Recovery: interrupt and resume. Negative: out-of-order period, overlapping batch. Regression: single-year import.

**F. Acceptance criteria.**
- [ ] Multi-year import preserves chronological order and period locks.
- [ ] Re-import is idempotent; changes produce versions.
- [ ] A migration manifest lists every batch and hash.
- [ ] Interrupted migration resumes without duplication.
- [ ] Deletions are flagged, not silently ignored.
- [ ] Trial balance remains stable after re-import.

**G. Evidence and reporting.** Report batching, source keys, resume test, and manifest format.

---

<a id="tal-05"></a>

### TAL-05 — Validate opening balances before any voucher import

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **TAL-02** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect opening-balance handling in the import script, `lib/server/books.ts`, `finance-validation.ts`, and the COA models. Determine whether Tally’s opening balances are extracted per ledger and whether Dr=Cr is enforced before vouchers are applied.

**C. Problem definition.** A wrong opening balance corrupts every subsequent report even if vouchers are perfect. Expected behaviour: a hard opening-balance gate with per-ledger comparison and an explicit override path.

**D. Implementation instructions.** Extract opening balances per ledger and group, compare to the target COA, enforce Dr=Cr and mapping completeness, and present a difference report before import. Block voucher import until the gate passes or an authorised override with reason is recorded. Store opening balances as a distinct migration event with a hash. Support a later correction that adjusts opening without rewriting history.

**E. Testing strategy.** Unit: balanced/unbalanced openings, unmapped ledger, sign convention, suspense. Integration: gate blocks import. API: preview/override. Negative: override without role/reason. Regression: existing opening balance logic.

**F. Acceptance criteria.**
- [ ] Opening balances reconcile Dr=Cr before vouchers import.
- [ ] Per-ledger differences are visible.
- [ ] Unmapped opening ledgers block the import.
- [ ] Overrides require role, reason and audit event.
- [ ] Opening balances are a distinct, hashed event.
- [ ] Corrections do not rewrite historical vouchers.

**G. Evidence and reporting.** Report extraction, reconciliation, override flow, and fixture results.

---

<a id="tal-06"></a>

### TAL-06 — Prove trial-balance reconciliation from source to destination

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **TAL-03, TAL-05** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `scripts/import-tally.mts` reconciliation section, `lib/server/migration-contract.ts`, and existing trial-balance code. Determine whether reconciliation compares ledger closing balances, group totals and voucher counts, or only a single total.

**C. Problem definition.** A matching grand total can hide offsetting errors at ledger level. Expected behaviour: reconciliation at ledger, group and voucher-count level to the paisa, with an explainable difference report.

**D. Implementation instructions.** Build a reconciliation report: per ledger opening + movements = closing, source vs destination; per group; voucher counts and totals by type; GST tax totals. Classify differences as round-off, mapping, missing voucher, duplicate, or unexplained. Require zero unexplained differences (or an approved exception) before migration sign-off. Export CSV/PDF with source hashes.

**E. Testing strategy.** Unit: exact match, round-off, one missing voucher, mapping error, duplicate. Integration: full fixture. API: report generation. Negative: unexplained difference blocks sign-off. Regression: existing TB.

**F. Acceptance criteria.**
- [ ] Reconciliation is at ledger and group level, not just grand total.
- [ ] Every difference is classified.
- [ ] Unexplained differences block sign-off.
- [ ] Voucher counts/totals match by type.
- [ ] Export is deterministic and hash-verifiable.
- [ ] Results are stored with the migration manifest.

**G. Evidence and reporting.** Report reconciliation dimensions, fixture differences, and exceptions approved.

---

<a id="tal-07"></a>

### TAL-07 — Build a migration preview and dry-run workspace

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **TAL-01…06** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect any import UI/API, `app/(app)/operations`, and the import script’s CLI flow. Determine whether a user can see the outcome before committing data.

**C. Problem definition.** CAs will not risk production books on an opaque import. Expected behaviour: a complete dry run showing mappings, counts, balances, exceptions and the exact commit plan, with no writes to live books.

**D. Implementation instructions.** Add a staged workspace: upload → parse → map → preview → approve → commit. The preview must show ledger mapping, voucher counts by type, opening and closing TB, GST impact, exceptions, and a diff against an existing import. Use a staging schema/tenant or uncommitted transaction. Provide a downloadable preview report. Require explicit approval with actor. Do not write to live books during preview.

**E. Testing strategy.** Unit: preview composition, no-write guarantee. Integration: preview → commit. API: authorization and tenant. Negative: preview must not create journals even on failure. Performance: 1M vouchers. Regression: direct CLI import.

**F. Acceptance criteria.**
- [ ] Preview writes nothing to live books.
- [ ] Preview shows mappings, balances, exceptions and GST impact.
- [ ] Commit requires explicit approval and produces a manifest.
- [ ] Preview and commit totals agree.
- [ ] A failed preview leaves no residue.
- [ ] Large preview meets the measured budget.

**G. Evidence and reporting.** Report preview contents, no-write proof, performance, and user flow.

---

<a id="tal-08"></a>

### TAL-08 — Make migration atomic with a tested rollback path

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **TAL-01** · External **none** · Wave **1**

**B. Context and repository investigation.** Inspect import transaction boundaries, `migration-contract.ts`, backup scripts, and any staging/tenant model. Determine whether a partial failure can leave half-imported books.

**C. Problem definition.** A failed migration that leaves partial data is worse than no migration. Expected behaviour: all-or-nothing commit, or a resumable staged import that can be discarded cleanly.

**D. Implementation instructions.** Define a migration batch ID and write all imported rows with it. Commit in a transaction where size permits; for large imports, use a staging area and an atomic publish step. Provide `rollback(batchId)` that removes only that batch’s rows (including journals, invoices, audit artefacts) and restores pre-import state. Verify no orphan rows. Require a pre-import snapshot/checksum. Test rollback after partial failure and after success.

**E. Testing strategy.** Unit: batch tagging, rollback scope. Integration: failure mid-import → zero live rows. Recovery: resume or rollback. DB: FK/cascade behaviour. Negative: rollback cannot touch another batch or tenant. Regression: successful import unaffected.

**F. Acceptance criteria.**
- [ ] A failed import leaves no partial live data.
- [ ] Rollback removes exactly one batch and no unrelated rows.
- [ ] Pre-import checksum is recorded.
- [ ] Orphan-row scan is clean after rollback.
- [ ] Cross-tenant rollback is impossible.
- [ ] Rollback is tested after success and failure.

**G. Evidence and reporting.** Report transaction/staging design, rollback tests, orphan scan, and residual risks.

---

<a id="tal-09"></a>

### TAL-09 — Build actionable migration error reporting and resume

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **TAL-01, TAL-08** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect current `console`/error handling in `scripts/import-tally.mts` and any import API. Determine whether errors identify the source voucher, field and remedy, and whether a failed run can continue.

**C. Problem definition.** “Import failed” with no location forces the CA to guess and re-run blindly. Expected behaviour: a downloadable error file with source row, reason and suggested fix, and a resume that skips resolved errors.

**D. Implementation instructions.** Define error codes (`PARSE_*`, `MAP_*`, `VALIDATION_*`, `DUPLICATE_*`, `DB_*`) with source location and remedy. Persist errors per batch. Provide CSV download and an in-app worklist. Allow correcting a mapping and retrying only failed records. Cap error volume with sampling plus full file. Never drop a failed record silently.

**E. Testing strategy.** Unit: error classification, source location. Integration: mixed-validity file → partial success with errors. API: download. Recovery: fix mapping → retry failed only. Negative: retry duplicates a successful record. Regression: clean import.

**F. Acceptance criteria.**
- [ ] Every failure has a code, source location and remedy.
- [ ] Errors are downloadable and persisted per batch.
- [ ] Retry processes only failed records.
- [ ] Successful records are never duplicated.
- [ ] Error volume is bounded with a full export available.
- [ ] No silent drop exists.

**G. Evidence and reporting.** Report taxonomy, error fixtures, retry test, and usability of the remedy text.

---

<a id="tal-10"></a>

### TAL-10 — Certify end-to-end Tally migration on real firm data

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **TAL-01…09** · External **3 anonymised firm datasets; firm sign-off** · Wave **4**

**B. Context and repository investigation.** Inspect the complete import path, `scripts/import-tally.mts`, `migration-contract.ts`, tests, and any pilot docs. Confirm there is no end-to-end fixture with a real export and no evidence of trial-balance parity.

**C. Problem definition.** The migration claim is unproven. Expected behaviour: a repeatable certification protocol with three real datasets, paisa-level parity, rollback proof and a signed acceptance record.

**D. Implementation instructions.** Create `docs/tally-migration-certification.md` with a protocol: dataset description/anonymisation, source hashes, mapping version, import manifest, TB parity, GST totals, voucher counts, exceptions, rollback result, operator, date. Add automated acceptance scripts that consume the protocol and fail on any unexplained difference. Obtain written firm acceptance. Record limitations. Do not include customer-identifying data.

**E. Testing strategy.** End-to-end: three datasets through preview → commit → reconcile → rollback. Regression: rerun is idempotent. Negative: a deliberately corrupted dataset must fail parity. Performance: measure duration per 100k vouchers. Security: anonymisation check.

**F. Acceptance criteria.**
- [ ] Three real anonymised datasets migrate with paisa-level TB parity.
- [ ] GST totals and voucher counts reconcile.
- [ ] Rollback is proven on each dataset.
- [ ] A signed acceptance record exists.
- [ ] Rerun is idempotent.
- [ ] No customer-identifying data is stored in the repo.

**G. Evidence and reporting.** Report protocol, dataset hashes, parity results, duration, acceptance record, and limitations that prevent certification.
