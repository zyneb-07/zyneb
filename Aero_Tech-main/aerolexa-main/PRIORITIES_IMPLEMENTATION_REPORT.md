# CA practice priorities — implementation coverage

Date: 12 December 2026
Scope: all eleven problems in the four priority tiers, including every sub-task.
Money is in paise. Engines are pure functions. The CA makes the judgement; the product shows the rule, the difference and the evidence.

## 1. What this change added

The repository already had most of P2, P3 and P4. This change fills the gaps that had no engine or no route:

| Gap                                                                     | New code                                                                                                                                                                                             |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Debtor, creditor and intercompany reconciliation                        | `lib/engine/party-recon.ts`, `/api/ca/party-recon`, `__tests__/unit/party-recon.test.ts`                                                                                                             |
| Trial balance, balance sheet, P&L, cash-flow and cross-statement checks | `lib/engine/statement-verification.ts`, `/api/ca/statement-verification`, `__tests__/unit/statement-verification.test.ts`                                                                            |
| Document classification and missing-document checklist                  | `lib/engine/document-checklist.ts`, `/api/ca/document-checklist`, `__tests__/unit/document-checklist.test.ts`                                                                                        |
| Duplicate invoice, classification and unexpected-movement anomaly rules | extended `lib/engine/ledger-anomaly.ts` and its route; four new tests                                                                                                                                |
| Firm expense analytics and net profit                                   | `PracticeExpense` model, `lib/server/practice-expenses.ts`, `/api/organization/practice/expenses`, `lib/server/firm-profitability.ts`, expense panel in `components/ca/firm-profitability-panel.tsx` |
| One screen for the three new checks                                     | `app/(app)/assurance/page.tsx`, `components/ca/assurance-workspace.tsx`, nav entry "Assurance Checks"                                                                                                |
| Open exceptions on the partner cockpit                                  | `lib/server/firm-cockpit.ts` now ranks due-dated open exceptions with the owner                                                                                                                      |

The three earlier gaps (shared exception record, ledger anomaly engine, firm profitability) are unchanged and still covered by `THREE_GAPS_IMPLEMENTATION_REPORT.md`.

## 2. Coverage by priority

### P1 — Financial accuracy and risk

| Sub-task                           | Where                                                                                                           | State                     |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Bank vs ledger reconciliation      | `lib/engine/bank-recon.ts`, `/ca-sources` imports                                                               | Existing                  |
| GSTR-2B vs purchase register       | `lib/engine/gstr-2b-itc.ts`, `/gst-recon`                                                                       | Existing                  |
| GSTR-3B vs books                   | `reconcileGstr3bWithGstr1` in `lib/engine/gst-returns.ts`                                                       | Existing                  |
| TDS vs 26AS / AIS                  | `lib/engine/tds-credit-recon.ts`, `/tds-recon`                                                                  | Existing                  |
| Debtor and creditor reconciliation | `lib/engine/party-recon.ts`                                                                                     | **New**                   |
| Intercompany reconciliation        | `party-recon.ts` (`kind: "intercompany"`)                                                                       | **New**                   |
| Duplicate invoices and payments    | `ledger-anomaly.ts` rules `duplicate-invoice`, `duplicate-payment`                                              | Existing + new rule       |
| Unusual journals                   | `backdated-entry`, `round-sum-journal`, `period-end-clustering`, `after-hours-posting`                          | Existing                  |
| Suspicious transactions            | round-sum and movement rules, with voucher evidence                                                             | Existing                  |
| Unexpected movements               | `unexpected-movement` compares a voucher with the account's period average                                      | **New rule**              |
| Classification errors              | `classification-inconsistency` checks the same party against its usual account                                  | **New rule**              |
| Unusual balances and variances     | statement checks in `statement-verification.ts`; ratio and variance analysis in `ca-financial-analysis-base.ts` | Existing + **new checks** |
| Trial balance validation           | `statement-verification.ts` (`tb-balanced`, `tb-mapped`)                                                        | **New**                   |
| Balance sheet checks               | `bs-balanced`, `bs-retained-earnings`                                                                           | **New**                   |
| P&L analysis                       | `pl-net-profit` plus existing `analyzeStatements`                                                               | **New + existing**        |
| Cash-flow validation               | `cf-ties`, `cf-closing-cash`                                                                                    | **New**                   |
| Cross-statement consistency        | `cross-profit`, `cross-cash`                                                                                    | **New**                   |

Statement verification returns `pass`, `fail` or `skip` for each check. A skipped check means the input did not supply the needed figures; it is never reported as a pass.

### P2 — Audit intelligence

| Sub-task          | Where                                                                                                                                      | State    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| Audit workspace   | `/working-papers`, `lib/engine/ca-audit-fieldwork.ts`, `ca-audit-assurance.ts` (workpapers, notes, review, file assembly)                  | Existing |
| Risk assessment   | `assessRiskOfMaterialMisstatement`, `assessFraudRisk`, `evaluateInternalControls`, `assessEngagementAcceptance` in `ca-audit-assurance.ts` | Existing |
| Report assistance | `draftAuditReport`, `formOpinion`, `computeMateriality`, `draftManagementLetter` in `ca-audit-opinion.ts` and `ca-audit-assurance.ts`      | Existing |

### P3 — Client and compliance

| Sub-task                                 | Where                                                                                   | State                             |
| ---------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------- |
| Document upload and register             | `lib/engine/ca-documents.ts`, `/document-requests`                                      | Existing                          |
| Document classification                  | `lib/engine/document-checklist.ts` (file name, MIME type, extracted text)               | **New**                           |
| Missing-document detection and checklist | `document-checklist.ts` + `/api/ca/document-checklist`                                  | **New**                           |
| Reminders and follow-ups                 | document request queue with due dates; the checklist returns `followUps` with days late | Existing + **new follow-up list** |
| Compliance deadlines                     | `lib/engine/compliance-calendar.ts`, `/compliance`, `/compliance/filings`               | Existing                          |
| CA workflow                              | engagements, tasks, review and sign-off routes                                          | Existing                          |
| Client portal                            | `buildClientPortalView` in `ca-documents.ts`                                            | Existing                          |

### P4 — Firm business intelligence

| Sub-task                              | Where                                                         | State                                    |
| ------------------------------------- | ------------------------------------------------------------- | ---------------------------------------- |
| Client profitability                  | `lib/server/firm-profitability.ts`, `/operations`             | Existing + **net profit after expenses** |
| Employee productivity and utilisation | `firm-profitability.ts`, `practice-economics.ts`              | Existing                                 |
| Outstanding fees                      | `partner-dashboard.ts`, `/operations`                         | Existing                                 |
| Engagement status                     | `firm-cockpit.ts`, `/operations`                              | Existing                                 |
| Resource utilisation                  | `firm-profitability.ts`                                       | Existing                                 |
| Revenue analytics                     | `practice-economics.ts`                                       | Existing                                 |
| Expense analytics                     | `practice-expenses.ts`, `/api/organization/practice/expenses` | **New**                                  |
| AI assistant                          | `/copilot`, `lib/ai/tools`                                    | Existing                                 |

## 3. Data and migrations

- `PracticeExpense`: organization, category, description, amount, date, payee, creator. Indexed by `(organizationId, expenseDate)`, `(organizationId, category)` and `createdById`.
- Migrations: `prisma/migrations/20261212010000_add_practice_expense` (PostgreSQL) and `prisma/migrations-sqlite/20261212010000_add_practice_expense` (SQLite).
- Both SQL files applied to an empty in-memory SQLite database without error, including all three indexes.

## 4. Verification run

| Check                    | Result                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`      | Pass: 0 errors in 2,447 files                                                                                 |
| New unit tests           | Pass: 52 tests in 6 suites                                                                                    |
| Firm cockpit tests       | Pass: 10 tests, including the new exception case                                                              |
| Prisma client generation | Pass                                                                                                          |
| SQLite migration apply   | Pass for both new migrations                                                                                  |
| Prisma schema lint       | No new violation. The 13 reported violations are the pre-existing Task/Review schema debt.                    |
| Feature registry         | Only the five pre-existing missing documentation paths fail. `/assurance` and the new routes map to features. |

## 5. Limits

- I did not open the new `/assurance` page or the expense panel in a browser. The code typechecks; layout and behaviour are not visually checked.
- No migration ran against a live or development database. Only an in-memory SQLite apply was tested.
- Party matching pairs a document number first, then equal amounts on the same date. A different document number with the same amount is not matched.
- Document classification is keyword based. It does not read PDF or image content; pass extracted text to improve it.
- The unexpected-movement rule compares a voucher with the account's own average. It is a review trigger, not proof of error.

## 6. How to use

1. Open **CA Practice → Assurance Checks**.
2. Paste ledger and party statement rows, or intercompany links, and run the reconciliation.
3. Paste statement figures and run verification. Read every failed or skipped check.
4. Classify a client file and build the checklist with the due date.
5. Record firm expenses in **Firm Operations** to see net profit after costs.
6. Work open exceptions from the partner cockpit or the GST reconciliation queue.
