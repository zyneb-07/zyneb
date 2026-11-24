# Domain 6 — Accounting and Financial Management

**Verified baseline.** `lib/server/books.ts` exposes `trialBalance`; `subledger.ts`, `period-locks.ts`, `closing-entries.ts`, `finance-validation.ts`, `trial.ts`, `bank-feeds.ts`, `bank-match.ts`, and `lib/engine/bank-recon.ts` exist. Currency/`ExchangeRate` models are present in `prisma/schema.prisma`, but no `lib/server/multi-currency.ts` file exists (verified). Entity models were added in migration `20261121170000_add_ledger_coa_and_entity_models`.

Ledger integrity is a P0 invariant: if debits and credits can diverge, every downstream compliance output is suspect. Prefer integer paise and explicit rounding over floats.

---

<a id="acc-01"></a>

### ACC-01 — Build multi-currency accounting with revaluation and realised/unrealised FX

**A. Identity.** Priority **P1** · Complexity **XL** · Depends on **ACC-02** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `prisma/schema.prisma` for `Currency`, `ExchangeRate`, `Entity`; `lib/server/books.ts`, `subledger.ts`, `lib/engine/accounting.ts`, and `app/coa/onboarding/step-by-step.tsx`. Verify whether foreign-currency invoices store both transaction and base amounts, and how gains/losses are posted. Search for any existing multi-currency service before adding one.

**C. Problem definition.** Currency models exist but there is no verified automatic conversion or revaluation path; manual overrides only are unsafe at scale. Expected behaviour: every foreign-currency transaction stores original currency/amount, rate, rate date, base amount, and posts realised/unrealised FX correctly.

**D. Implementation instructions.** Add a multi-currency service: resolve rate by date and currency pair, convert with documented rounding, store `{currency, amountMinor, rate, rateDate, baseAmountMinor, rateSource}`. Implement realised FX on settlement and unrealised revaluation at period end with reversal on the next period. Post FX differences to configured gain/loss accounts. Support triangulation via INR only where the rate source requires it. Never overwrite historical rates. Add a base-currency invariant per book.

**E. Testing strategy.** Unit: conversion rounding, inverse pair, triangulation, settlement gain/loss, revaluation and reversal, missing rate. Integration: invoice → payment → close. DB: amounts and rates persisted. Negative: rate date outside tolerance, zero/negative rate. Regression: INR-only books unchanged.

**F. Acceptance criteria.**
- [ ] Every FX transaction stores original amount, rate, date, source and base amount.
- [ ] Realised and unrealised FX post to the correct accounts.
- [ ] Revaluation reverses correctly in the next period.
- [ ] Historical rates are immutable.
- [ ] Missing/stale rates block posting with a remedy.
- [ ] INR-only behaviour is unchanged.

**G. Evidence and reporting.** Report data model, rate policy, postings, fixtures, and accounting-policy choices needing a CA.

---

<a id="acc-02"></a>

### ACC-02 — Integrate an exchange-rate provider with caching, fallback and audit

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **—** · External **exchange-rate API key** · Wave **3**

**B. Context and repository investigation.** Inspect the `ExchangeRate` model, any rate route (`app/api/currency/rates` may not exist; verify), `.env.example` for a rate key, and `lib/server/url-guard.ts` for SSRF patterns. Check whether rates are manually entered today.

**C. Problem definition.** Manual rates do not scale and are easy to backdate incorrectly. Expected behaviour: a provider-backed rate feed with provenance, a manual override path, and a clear stale-rate failure.

**D. Implementation instructions.** Add a provider adapter (single interface, no vendor lock-in) with API key from env, timeouts, retries and SSRF guards. Cache per pair/date; store source, fetchedAt and provider. Provide an admin manual override with actor and reason. Never silently use a stale rate beyond a configured tolerance. Add a scheduled refresh for supported pairs. Expose rate history for audit. Do not log the API key.

**E. Testing strategy.** Unit: parsing, inverse/triangulation, cache, staleness. Integration: stub provider success/failure/429/malformed. API: rates endpoint auth. Negative: stale rate blocks posting. Security: key redaction; SSRF. Regression: manual rates still work.

**F. Acceptance criteria.**
- [ ] Rates carry provider, timestamp and source.
- [ ] Stale/unavailable rates fail visibly with an override path.
- [ ] Manual overrides are audited.
- [ ] Provider failures do not corrupt cached history.
- [ ] No API key appears in logs or responses.
- [ ] A single adapter can be replaced without touching accounting code.

**G. Evidence and reporting.** Report provider chosen, env vars, cache policy, fixtures, and operational fallback.

---

<a id="acc-03"></a>

### ACC-03 — Implement bank feed ingestion with consent and statement provenance

**A. Identity.** Priority **P2** · Complexity **L** · Depends on **ACC-04** · External **bank feed aggregator / bank API** · Wave **4**

**B. Context and repository investigation.** Inspect `lib/server/bank-feeds.ts`, `lib/engine/bank-statement-csv.ts`, `lib/engine/indian-banking.ts`, `app/api/bank/**`, and connector credential encryption. Determine whether feeds are live, file-based, or simulated, and what consent/expiry metadata exists.

**C. Problem definition.** Bank data is the highest-sensitivity input; a feed without consent tracking, provenance and deduplication is a liability. Expected behaviour: consent-based, idempotent ingestion with a complete audit trail.

**D. Implementation instructions.** Add a bank-feed provider adapter with consent record (grant, expiry, revoke), account identification, statement period, opening/closing balance and transaction fingerprint. Ingest idempotently; dedupe by account + date + amount + reference. Store raw payload hash and parsed rows. Support CSV fallback with the same normalized shape. Revoke and purge per consent/retention policy. Never store bank credentials in plaintext. Flag feed gaps and balance discontinuities.

**E. Testing strategy.** Unit: normalisation, dedupe, balance check, consent expiry. Integration: stub feed success/failure/partial. API: connect/revoke/ingest. Security: encrypted credentials, tenant isolation, no PII in logs. Negative: revoked consent, duplicate transaction, malformed feed. Regression: CSV import.

**F. Acceptance criteria.**
- [ ] Every feed connection has a consent record and expiry.
- [ ] Ingestion is idempotent and stores provenance.
- [ ] Balance continuity is checked and gaps flagged.
- [ ] Revocation stops ingestion and follows retention policy.
- [ ] Credentials are encrypted and never logged.
- [ ] CSV and API feeds produce the same normalized rows.

**G. Evidence and reporting.** Report provider, consent model, dedupe keys, fixtures, and regulatory/privacy review items.

---

<a id="acc-04"></a>

### ACC-04 — Build explainable automatic bank reconciliation

**A. Identity.** Priority **P2** · Complexity **L** · Depends on **ACC-03** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect `lib/engine/bank-recon.ts`, `lib/server/bank-match.ts`, `bank-feeds.ts`, and any reconciliation UI. Determine current matching rules (exact amount/date/reference), manual match flow, and whether confidence/evidence is persisted.

**C. Problem definition.** Manual bank reconciliation consumes hours per client and is error-prone. Expected behaviour: suggested matches with confidence and evidence, a fast review flow, and no auto-posting of low-confidence matches.

**D. Implementation instructions.** Implement a matching pipeline: exact reference/amount/date, tolerance windows, fuzzy narration/vendor matching, split/partial payments, bank charges, and many-to-one. Score every candidate and require human confirmation above a configurable risk threshold. Persist match rule, score and evidence. Support unmatch/undo with an audit trail. Auto-post only rules explicitly configured as safe, never low-confidence. Add a reconciliation summary (book vs bank, outstanding items).

**E. Testing strategy.** Unit: exact/fuzzy/split/charges/date tolerance/no match. Integration: statement → suggestions → confirm → ledger. API: suggest/match/unmatch. Authorization: roles/tenant. Negative: low-confidence auto-post attempt; duplicate match. Regression: existing bank-recon tests.

**F. Acceptance criteria.**
- [ ] Every suggestion has a score and evidence.
- [ ] Low-confidence matches require human confirmation.
- [ ] Unmatch/undo is audited and restores state.
- [ ] Summary reconciles book to bank with outstanding items.
- [ ] Split and charge cases are handled.
- [ ] No match is silently auto-posted outside configured safe rules.

**G. Evidence and reporting.** Report rules, thresholds, fixtures, false-positive measurement, and UI flow.

---

<a id="acc-05"></a>

### ACC-05 — Enforce ledger integrity invariants at the database and service layer

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **—** · External **none** · Wave **1**

**B. Context and repository investigation.** Inspect `lib/server/books.ts`, `subledger.ts`, `closing-entries.ts`, `finance-validation.ts`, and the journal/voucher models. Determine whether every posting is balanced, whether journals can be edited after posting, and whether there is a single posting service. Search for direct Prisma writes to ledger tables.

**C. Problem definition.** A ledger that can accept an unbalanced or mutated journal cannot support audit, GST or financial statements. Expected behaviour: every posting is balanced, immutable after posting, and traceable to a source document.

**D. Implementation instructions.** Create one posting service with invariants: debits = credits per transaction, amount > 0 (or explicit reversal), valid accounts, open period, base-currency consistency, no direct mutation of posted rows. Enforce in the service and, where possible, with DB constraints/triggers. Corrections must be reversal + replacement, linked. Add a daily integrity job that scans for unbalanced transactions, orphan lines, duplicate postings and period violations. Store a hash chain per book.

**E. Testing strategy.** Unit: balanced/unbalanced, rounding, invalid account, closed period, reversal. Integration: posting under transaction failure. DB: constraint test. Job: seeded corruption detected. Security: cross-tenant posting denied. Regression: existing books tests.

**F. Acceptance criteria.**
- [ ] No code path can post an unbalanced journal.
- [ ] Posted journals are immutable; corrections are linked reversals.
- [ ] DB-level protections exist where feasible.
- [ ] Integrity scan detects seeded corruption.
- [ ] Every posting is traceable to a source document and actor.
- [ ] Cross-tenant posting is denied.

**G. Evidence and reporting.** Report invariants, enforcement layers, seeded-corruption results, and any legacy rows that fail.

---

<a id="acc-06"></a>

### ACC-06 — Validate trial balance and map it to financial statements

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **ACC-05** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `trialBalance` in `lib/server/books.ts`, `lib/engine/accounting.ts`, `lib/server/coa-hierarchy.ts`, `coa-mapping.ts`, and any statement generation. Determine whether the trial balance includes opening balances, period movements and closing, and whether mapping to Schedule III groups exists.

**C. Problem definition.** A trial balance that balances arithmetically can still be mapped incorrectly to statements, hiding misclassification. Expected behaviour: a validated trial balance with an explicit mapping to balance sheet and P&L lines, and a reconciliation from TB to statements.

**D. Implementation instructions.** Build a trial-balance service for a date range with opening, debit, credit and closing columns, ensuring Dr=Cr. Add a mapping layer from ledger accounts to Schedule III groups with unmapped-account detection. Generate a mapping report and a TB→statement reconciliation. Require unmapped accounts to be resolved before statement finalisation. Support comparatives. Use integer paise.

**E. Testing strategy.** Unit: opening/movement/closing, Dr=Cr, unmapped account, contra accounts, comparative periods. Integration: TB → statements. API: TB JSON/CSV. Negative: out-of-balance TB blocks statements. Regression: existing trial balance.

**F. Acceptance criteria.**
- [ ] TB always shows Dr=Cr or fails with the exact difference.
- [ ] Every account maps to a statement group or is flagged.
- [ ] TB→statement reconciliation is zero.
- [ ] Comparatives use the same mapping version.
- [ ] Export matches the on-screen figures.
- [ ] No floating-point money.

**G. Evidence and reporting.** Report mapping coverage, reconciliation, fixtures, and unmapped accounts.

---

<a id="acc-07"></a>

### ACC-07 — Generate Schedule III financial statements with notes and comparatives

**A. Identity.** Priority **P1** · Complexity **XL** · Depends on **ACC-06** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `lib/engine/accounting.ts`, `ca-financial-analysis.ts`, `lib/server/deliverable-render.ts`, `pdf-document.ts`, and any existing statement UI. Determine whether financial statements are currently generated or only analytics. Check the entity/consolidation models.

**C. Problem definition.** CAs need defensible statements, not dashboards. Expected behaviour: balance sheet, P&L, cash flow and notes generated from the mapped TB, with comparatives and an audit trail.

**D. Implementation instructions.** Implement statement generation for a book/entity and period: Schedule III balance sheet and P&L, cash flow (indirect method), notes (share capital, reserves, borrowings, fixed assets, related party where data exists), and comparatives. Derive every line from mapped TB accounts; no manual totals. Add rounding and “figures in ₹ lakh” options with disclosure. Provide PDF/XLSX with a source-account appendix. Require partner approval before issue.

**E. Testing strategy.** Unit: each line, comparatives, rounding, negative balances, cash-flow reconciliation. Oracle fixtures. Integration: TB → statements. API: generate/approve. Negative: unmapped/out-of-balance blocks. PDF: text extraction and totals. Regression: existing accounting engines.

**F. Acceptance criteria.**
- [ ] Every statement line traces to mapped accounts.
- [ ] Cash flow reconciles to opening/closing cash.
- [ ] Comparatives and rounding disclosures are correct.
- [ ] Statements cannot be issued without approval.
- [ ] PDF/XLSX totals match the API.
- [ ] Unmapped accounts block finalisation.

**G. Evidence and reporting.** Report statement coverage, fixtures, reconciliation, and notes still requiring manual input.

---

<a id="acc-08"></a>

### ACC-08 — Implement multi-entity consolidation with eliminations

**A. Identity.** Priority **P2** · Complexity **XL** · Depends on **ACC-07** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect `prisma/schema.prisma` entity/ledger/COA models added by migration `20261121170000_add_ledger_coa_and_entity_models`, `lib/server/coa-hierarchy.ts`, and `app/api/gst/entities/route.ts`. Verify whether consolidation and elimination entries actually exist; the roadmap claims they do. Do not assume.

**C. Problem definition.** Groups need consolidated statements, but naive summation double-counts intercompany balances. Expected behaviour: a consolidation workspace with entity scope, ownership, currency translation, eliminations and a locked audit trail.

**D. Implementation instructions.** Build a consolidation run: select entities/period, validate same FY/accounting policy, translate foreign entities, aggregate, compute and post eliminations for intercompany balances/transactions/unrealised profit where configured, and produce consolidated statements plus a consolidation worksheet. Enforce a single consolidation currency. Require elimination approval. Store run inputs, mapping version and output hash. Support minority interest only if ownership data exists; otherwise omit and disclose.

**E. Testing strategy.** Unit: aggregation, intercompany elimination, FX translation, minority interest (if implemented), mismatched periods. Integration: two entities → consolidated. API: run/read/approve. Authorization: entity scope. Negative: unbalanced elimination, cross-tenant entity. Regression: single-entity statements unchanged.

**F. Acceptance criteria.**
- [ ] Consolidated totals equal sum minus approved eliminations.
- [ ] Intercompany balances eliminate to zero or the residual is explained.
- [ ] Each run stores inputs, mapping version and output hash.
- [ ] Entity scope is authorization-enforced.
- [ ] Unsupported ownership/minority cases are disclosed, not guessed.
- [ ] Single-entity output is unchanged.

**G. Evidence and reporting.** Report consolidation model, eliminations, fixtures, and accounting policies requiring confirmation.

---

<a id="acc-09"></a>

### ACC-09 — Enforce accounting period controls and closing entries

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **ACC-05** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `lib/server/period-locks.ts`, `closing-entries.ts`, `carry-forward.ts`, `adjustment-journals.ts`, and any period UI. Determine whether locks are enforced at the posting service, whether reopening is audited, and whether closing entries are reversible.

**C. Problem definition.** Backdated postings after a period is reported invalidate filed returns and signed statements. Expected behaviour: hard period locks, controlled reopening, and closing entries with reversal.

**D. Implementation instructions.** Add period states `open`, `soft-closed`, `hard-closed`, `reopened`. Enforce in the posting service and DB where possible. Require an authorised actor and reason to reopen; notify affected stakeholders. Generate closing entries (P&L to retained earnings, carry-forward) idempotently and reversibly. Prevent editing closing entries directly. Add a period calendar UI and audit events. Ensure GST/filing reads the locked state.

**E. Testing strategy.** Unit: state transitions, posting into each state, closing entry generation/reversal, carry-forward. Integration: close → reopen → adjust → reclose. API: lock/reopen with roles. Negative: unauthorised reopen; duplicate closing. Regression: existing period tests.

**F. Acceptance criteria.**
- [ ] Hard-closed periods reject all postings.
- [ ] Reopening requires role, reason and audit event.
- [ ] Closing entries are idempotent and reversible.
- [ ] Filing/reconciliation respects the period state.
- [ ] Every state change has an actor and timestamp.
- [ ] Legacy periods can be migrated without changing balances.

**G. Evidence and reporting.** Report state machine, enforcement points, fixtures, and any posting path that bypasses locks.

---

<a id="acc-10"></a>

### ACC-10 — Produce a financial audit evidence pack with source traceability

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **ACC-05, ACC-07, ARCH-09** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `lib/server/audit-trail-export.ts`, `lib/server/deliverable-render.ts`, working-paper routes, `app/api/organization/engagements/[id]/deliverables/[versionId]/working-paper-trace/route.ts`, and provenance modules. Determine what an auditor currently receives.

**C. Problem definition.** Statements without the underlying ledger, mapping, adjustments and approvals are not auditable. Expected behaviour: a pack that lets an auditor trace every material figure to source documents and approvals.

**D. Implementation instructions.** Generate a pack with: trial balance, mapping, adjusting journals, statements, notes, account ledgers, sample vouching, approval chain, integrity-scan result, period-lock state and hash manifest. Allow figure-level drill-down to ledger and source document. Include a “what changed since prior version” diff. Redact unrelated tenants. Log generation. Provide JSON + PDF + CSV. State limitations (e.g. documents not uploaded).

**E. Testing strategy.** Unit: manifest, drill-down mapping, diff. Integration: full period pack. API: auth and tenant. Negative: missing document is disclosed, not omitted silently. Verification: re-hash files. Performance: large ledger pack within budget.

**F. Acceptance criteria.**
- [ ] Every material figure traces to ledger and source evidence or is marked missing.
- [ ] The pack includes approvals, integrity result and period state.
- [ ] Hash manifest verifies after download.
- [ ] Prior-version diff is available.
- [ ] Cross-tenant access is denied.
- [ ] Generation is audited.

**G. Evidence and reporting.** Report pack contents, trace coverage, verification output, and evidence gaps.
