# Domain 16 — Commercial and Billing

**Verified baseline.** `lib/server/billing.ts` supports `manual` and `razorpay` rails with server-created orders, HMAC signature verification and idempotent webhook processing. `lib/server/entitlements.ts`, `trial.ts`, `partner-dashboard.ts`, `channel-partner.ts`, `practice-payments.ts`, and pricing UI exist. Razorpay is env-gated (`RAZORPAY_KEY_ID/SECRET`). Plan prices are hard-coded in places; willingness-to-pay research is not in the repository.

Billing mistakes are revenue and compliance incidents. Idempotency, webhook verification and GST invoice correctness are non-negotiable.

---

<a id="bil-01"></a>

### BIL-01 — Make pricing and packaging configuration-driven

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **ARCH-03** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `app/pricing/page.tsx`, `lib/server/billing.ts`, `entitlements.ts`, plan models, and any hard-coded prices/limits. Determine the source of truth for plan names, prices, features and trial length. Check whether marketing copy and billing logic can diverge.

**C. Problem definition.** Hard-coded prices and feature lists drift between UI, billing and entitlements. Expected behaviour: one versioned plan catalogue that drives pricing UI, checkout, entitlements and invoices.

**D. Implementation instructions.** Create a plan catalogue with `id`, name, price (INR paise), interval, features, limits, trial days, effective dates and status. Serve it to the pricing page and checkout. Version changes; never silently alter an existing subscriber’s price. Add display copy separate from billing identifiers. Support annual/monthly and per-client/per-filing options without code changes. Add a validation test that every advertised feature maps to an entitlement.

**E. Testing strategy.** Unit: catalogue validation, effective dates, price formatting. API: plans endpoint. UI: pricing matches catalogue. Regression: existing subscriptions keep price. Negative: unknown plan, overlapping effective dates.

**F. Acceptance criteria.**
- [ ] One catalogue drives prices, features, limits and trials.
- [ ] Advertised features map to real entitlements.
- [ ] Existing subscriber prices never change silently.
- [ ] Effective dates and versions are supported.
- [ ] Pricing UI and checkout agree.
- [ ] No price is duplicated in UI code.

**G. Evidence and reporting.** Report catalogue, consumers migrated, versioning, and pricing decisions requiring validation.

---

<a id="bil-02"></a>

### BIL-02 — Harden subscription lifecycle and plan changes

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **BIL-01** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect subscription/plan models, `billing.ts`, `trial.ts`, webhook handlers, and entitlement checks. Determine current states (trialing, active, past_due, cancelled, expired) and how upgrades/downgrades/proration are handled.

**C. Problem definition.** Ambiguous lifecycle states cause revenue leakage or wrongful lockout. Expected behaviour: a single state machine with explicit transitions, proration, cancellation and reactivation.

**D. Implementation instructions.** Define states and allowed transitions with actor/timestamp. Implement upgrade/downgrade at period boundaries with proration rules; cancellation at period end with immediate option; grace period; reactivation; trial conversion. Ensure entitlements derive from state. Persist a lifecycle event log. Block invalid transitions (e.g. paying for a cancelled plan). Handle org deletion.

**E. Testing strategy.** Unit: transition matrix, proration, trial expiry, grace. Integration: Razorpay webhook → state. API: subscribe/change/cancel. Negative: invalid transition, double upgrade. Regression: existing billing tests.

**F. Acceptance criteria.**
- [ ] One state machine owns subscription status.
- [ ] Proration and period boundaries are deterministic and tested.
- [ ] Entitlements always derive from state.
- [ ] Invalid transitions are rejected.
- [ ] Every transition is audited.
- [ ] Cancellation does not silently delete data.

**G. Evidence and reporting.** Report state machine, proration rules, tests, and commercial policy decisions.

---

<a id="bil-03"></a>

### BIL-03 — Harden Razorpay checkout and webhook processing

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **—** · External **Razorpay production/sandbox keys** · Wave **1**

**B. Context and repository investigation.** Inspect `billing.ts` order creation, signature verification, `WebhookEvent`, webhook route, and env validation. Verify HMAC comparison is timing-safe, webhooks are idempotent, and amount/currency/order are validated. Check replay handling and failure responses.

**C. Problem definition.** A forged or replayed webhook can grant a paid plan; a missed webhook can deny a paying customer. Expected behaviour: verified, idempotent, replay-safe webhook processing with reconciliation.

**D. Implementation instructions.** Use raw body for signature verification; timing-safe HMAC; validate `order_id`, amount, currency, plan and tenant. Persist event ID with a unique constraint before processing. Process in a transaction; return 2xx only after durable handling. Verify payment status via the Razorpay API when needed. Add a reconciliation job for paid-but-not-activated and activated-but-unpaid. Support refunds and disputes. Never trust client-supplied amounts.

**E. Testing strategy.** Unit: signature, amount/order mismatch, idempotency, replay. Integration: stub webhook success/failure/duplicate/out-of-order. API: checkout creation. Security: forged signature rejected. Recovery: missed webhook reconciled.

**F. Acceptance criteria.**
- [ ] Webhook signatures are verified with raw body and timing-safe compare.
- [ ] Duplicate events produce one effect.
- [ ] Amount/currency/order/tenant are validated.
- [ ] Missed events are reconciled.
- [ ] Refunds/disputes update entitlement correctly.
- [ ] Client cannot alter the amount.

**G. Evidence and reporting.** Report flow, security controls, tests, reconciliation, and Razorpay account requirements.

---

<a id="bil-04"></a>

### BIL-04 — Implement dunning, retries and graceful downgrade

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **BIL-03** · External **Razorpay** · Wave **3**

**B. Context and repository investigation.** Inspect payment failure handling, grace periods, notifications and entitlement downgrade. Determine whether failed payments immediately lock users out or retry silently.

**C. Problem definition.** Involuntary churn and support load rise when a card fails. Expected behaviour: a defined retry schedule, clear communication, grace access and a predictable downgrade.

**D. Implementation instructions.** Define retry schedule (e.g. day 1/3/7) with Razorpay-supported mechanisms, email/SMS notices, in-app banner, grace period, and downgrade at the end. Preserve data; restrict only plan features. Allow manual payment and support override with audit. Stop retries after success/cancel. Add metrics for recovery rate. Do not delete books on downgrade.

**E. Testing strategy.** Unit: schedule, state transitions, notification templates. Integration: failed payment → retries → recovery/downgrade. Negative: retry after cancel; duplicate notice. Regression: successful payment.

**F. Acceptance criteria.**
- [ ] Retry schedule and grace period are configurable and tested.
- [ ] Customers receive clear notices before restriction.
- [ ] Data is preserved after downgrade.
- [ ] Manual payment and override are audited.
- [ ] Recovery rate is measured.
- [ ] Retries stop on success/cancel.

**G. Evidence and reporting.** Report schedule, messaging, tests, recovery metrics, and policy choices.

---

<a id="bil-05"></a>

### BIL-05 — Generate GST-compliant subscription invoices and receipts

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **BIL-01, BIL-03** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `Invoice` model, billing invoice generation, `receipt-pdf.ts`, `gst-invoices.ts`, and tax fields. Determine whether SaaS invoices include GSTIN, place of supply, SAC, tax split, invoice series, and whether they reconcile to payments.

**C. Problem definition.** A payment receipt is not a tax invoice; wrong GST treatment creates input-credit problems for customers. Expected behaviour: sequential, GST-compliant invoices with correct tax treatment and a linked payment receipt.

**D. Implementation instructions.** Add invoice numbering per entity/FY, supplier GSTIN, customer GSTIN (if provided), place of supply, SAC, taxable value, CGST/SGST/IGST, total, and reverse-charge note. Determine tax treatment for Indian vs foreign customers; do not guess. Generate PDF with a verification hash. Link payment/refund. Support credit notes for adjustments. Reconcile invoices to Razorpay payments. Store an immutable snapshot.

**E. Testing strategy.** Unit: intra/inter-state, foreign, exempt, rounding, numbering sequence. Golden PDFs. Integration: payment → invoice → receipt. Negative: missing customer GSTIN where required. Regression: existing billing invoice.

**F. Acceptance criteria.**
- [ ] Invoices are sequential per entity/FY with no gaps or duplicates.
- [ ] GST treatment and place of supply are explicit.
- [ ] SAC and tax splits are correct.
- [ ] Credit notes and refunds are linked.
- [ ] PDF has a verification hash and matches the DB.
- [ ] Invoices reconcile to payments.

**G. Evidence and reporting.** Report fields, numbering, tax rules, golden files, and unresolved tax advice.

---

<a id="bil-06"></a>

### BIL-06 — Enforce plan limits and entitlements server-side

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **BIL-01, BIL-02** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `entitlements.ts`, feature flags, route guards, and UI gating. Determine whether limits (clients, users, filings, connectors, exports) are enforced in the API or only hidden in UI. Check grace/overage behaviour.

**C. Problem definition.** UI-only limits are trivially bypassed and create unfair usage. Expected behaviour: server-side enforcement with clear errors, usage visibility and an upgrade path.

**D. Implementation instructions.** Define entitlement keys and limits per plan. Enforce in the service layer before the action, with a standard `ENTITLEMENT_REQUIRED` error including current usage and limit. Count usage from authoritative records, not client input. Provide a usage endpoint and UI. Allow configured overage or soft-limit behaviour. Admin overrides are audited and time-boxed. Test every gated action.

**E. Testing strategy.** Unit: entitlement evaluation, limits, overage. API: each gated action at/over limit. Negative: bypass via direct API/alternate route. UI: upgrade prompt matches server. Regression: unlimited/free plans.

**F. Acceptance criteria.**
- [ ] Every paid feature is enforced server-side.
- [ ] Errors state current usage and limit.
- [ ] Usage is computed from authoritative records.
- [ ] Overrides are audited and expire.
- [ ] UI gating matches API enforcement.
- [ ] No alternate route bypasses a limit.

**G. Evidence and reporting.** Report entitlement matrix, enforcement points, tests, and features still UI-only.

---

<a id="bil-07"></a>

### BIL-07 — Support usage-based billing for filings and clients

**A. Identity.** Priority **P2** · Complexity **L** · Depends on **BIL-06** · External **Razorpay** · Wave **4**

**B. Context and repository investigation.** Inspect billing models, filing/practice usage records, and any metering. Determine whether usage is already recorded per tenant/book/period and whether invoices can include metered lines.

**C. Problem definition.** A flat price can undercharge heavy filers and overcharge small firms. Expected behaviour: transparent metering, a price per unit, a preview before charge, and a dispute path.

**D. Implementation instructions.** Define metered units (per filing, per active client, per e-invoice). Record usage idempotently with source IDs and period. Compute a draft charge with a breakdown and caps. Show the preview to the tenant before invoicing. Add included allowances, overage rates and annual commitments. Reconcile meter to source records. Support credits/disputes with audit. Do not double-count retries.

**E. Testing strategy.** Unit: metering, allowances, caps, rounding. Integration: action → meter → invoice. Negative: retry/double count, negative usage. Regression: flat plans.

**F. Acceptance criteria.**
- [ ] Usage is metered idempotently from source records.
- [ ] Charges are previewable with a breakdown.
- [ ] Included allowances and overage are applied correctly.
- [ ] Retries do not double-charge.
- [ ] Disputes/credits are audited.
- [ ] Meter reconciles to source.

**G. Evidence and reporting.** Report units, metering, pricing, tests, and customer-communication needs.

---

<a id="bil-08"></a>

### BIL-08 — Implement partner commissions and payouts

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **BIL-03** · External **payout rail** · Wave **4**

**B. Context and repository investigation.** Inspect `channel-partner.ts`, `partner-dashboard.ts`, `lib/partner/partner-tiers.ts`, and any commission models. Determine whether attribution, commission rates, approval and payout are implemented or only displayed.

**C. Problem definition.** Partner-driven distribution needs trustworthy attribution and timely payouts, or partners stop referring. Expected behaviour: auditable attribution, commission calculation, approval and payout records.

**D. Implementation instructions.** Add partner/customer attribution with a signed referral code and first-touch/last-touch policy. Define commission rates by tier/plan/duration. Calculate on collected revenue, not invoiced. Handle refunds, chargebacks and clawbacks. Add monthly statements, approval and payout records. Prevent self-referral and duplicate attribution. Provide a partner dashboard. Audit all changes.

**E. Testing strategy.** Unit: attribution, rate tiers, refund/clawback, self-referral. Integration: payment → commission. API: statements. Negative: duplicate attribution. Regression: existing partner dashboard.

**F. Acceptance criteria.**
- [ ] Attribution is recorded and auditable.
- [ ] Commission uses collected revenue with refund handling.
- [ ] Self-referral and duplicates are blocked.
- [ ] Statements and payouts reconcile.
- [ ] Partner cannot alter rates.
- [ ] Clawbacks are supported.

**G. Evidence and reporting.** Report attribution model, rates, tests, payout process, and tax implications.

---

<a id="bil-09"></a>

### BIL-09 — Build revenue analytics: MRR, churn, expansion and collections

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **BIL-02, BIL-05** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect billing/subscription/invoice data and any existing reporting. Determine whether MRR, ARR, churn, net revenue retention and collections can be computed accurately, and whether plan changes/proration are reflected.

**C. Problem definition.** Revenue decisions without reliable metrics are guesses, and investor reporting needs defensible definitions. Expected behaviour: a documented metric glossary and a dashboard computed from billing events.

**D. Implementation instructions.** Define MRR (normalized monthly recurring), new/expansion/contraction/churn, gross vs net revenue retention, collections, outstanding, refunds and cohort retention. Compute from immutable billing events, not current state alone. Reconcile to invoices and Razorpay settlements. Provide monthly snapshots and cohort views. Document exclusions (one-time, taxes). Add export for finance.

**E. Testing strategy.** Unit: each metric with synthetic events, proration, mid-month changes, refunds. Integration: billing lifecycle → metrics. Reconciliation: MRR to invoices. Negative: duplicate events. Regression: historical snapshots stable.

**F. Acceptance criteria.**
- [ ] A metric glossary defines every calculation.
- [ ] MRR/churn/NRR reconcile to billing events/invoices.
- [ ] Plan changes and refunds are handled.
- [ ] Monthly snapshots are immutable.
- [ ] Finance export is available.
- [ ] No metric depends on mutable current state alone.

**G. Evidence and reporting.** Report definitions, reconciliation, dashboards, and data-quality gaps.

---

<a id="bil-10"></a>

### BIL-10 — Test the full subscription lifecycle end to end

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **BIL-02…07** · External **Razorpay sandbox** · Wave **4**

**B. Context and repository investigation.** Inspect existing billing tests and webhook fixtures. Determine coverage of trial, upgrade, downgrade, failure, retry, cancellation, refund, dispute and reactivation. Check whether tests use real webhook payload shapes.

**C. Problem definition.** Billing bugs are discovered by customers. Expected behaviour: an automated lifecycle suite covering money-in, entitlement, invoice and notification paths.

**D. Implementation instructions.** Build an E2E suite with a sandbox/stub: signup trial → convert → upgrade (proration) → payment failure → retry → recovery → downgrade → cancel → reactivate → refund. Assert state, entitlements, invoices, GST, notifications and audit. Include duplicate/out-of-order webhooks and signature failures. Use recorded payload fixtures. Run in CI with secrets gated.

**E. Testing strategy.** Full lifecycle, negative/security cases, idempotency. Verify no duplicate invoices/charges. Verify entitlements at each state. Verify emails/notifications. Regression: existing billing tests.

**F. Acceptance criteria.**
- [ ] The full lifecycle is automated end to end.
- [ ] Entitlements and invoices are asserted at each state.
- [ ] Duplicate/out-of-order/forged webhooks are covered.
- [ ] No duplicate charge or invoice occurs.
- [ ] Tests run in CI with gated secrets.
- [ ] Failures identify the exact transition.

**G. Evidence and reporting.** Report scenarios, pass/fail, fixtures, and commercial rules still untested.
