# Domain 14 — UX, Accessibility and Onboarding

**Verified baseline.** There are 80 `page.tsx` files, a marketing 3D hero, an onboarding route, a COA onboarding flow, and a compliance wedge spread across `/gst-recon`, `/compliance`, `/books`, `/deliverables`, `/coa/*`. `axe-core` and `@axe-core/playwright` are devDependencies; an accessibility gate is not evidenced as required in CI. The blueprint reports setup-heavy onboarding and no funnel instrumentation.

The activation event is **first reconciled GST period**, not signup. Design backwards from that.

---

<a id="ux-01"></a>

### UX-01 — Deliver a measured ten-minute onboarding to first reconciliation

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **UX-03, UX-04** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `app/onboarding`, `app/coa/onboarding`, `app/signup`, auth flows, and the first-run dashboard. Identify mandatory steps (email verification, firm creation, book setup, chart of accounts, import). Measure the current path manually with a new account. Check where a user can get stuck without support.

**C. Problem definition.** Trials stall before value because setup is built for self-host completeness. Expected behaviour: a new firm reaches a reconciled period in under ten minutes, with deferrable setup clearly deferred.

**D. Implementation instructions.** Design a linear first-run path: create firm → sample or import book → add 20 invoices → run reconciliation → see the result → export evidence. Defer mail/worker/connector setup. Persist progress and allow resume. Provide inline explanations of GST terms. Add a visible “time to first value” marker and a skip-to-demo option. Do not require a credit card. Instrument each step.

**E. Testing strategy.** Usability test with 5 target users; measure completion/time. E2E: new account → first reconciliation. Negative: abandoned step can resume. Accessibility: keyboard-only completion. Regression: existing onboarding routes.

**F. Acceptance criteria.**
- [ ] A new user can reach first reconciliation in ≤10 minutes median in testing.
- [ ] No deferrable setup blocks the path.
- [ ] Progress persists and resumes.
- [ ] The demo path is available without data.
- [ ] Each step emits an activation event.
- [ ] Keyboard-only completion is possible.

**G. Evidence and reporting.** Report path, timings, drop-off points, usability findings, and changes.

---

<a id="ux-02"></a>

### UX-02 — Build guided firm setup with sensible Indian defaults

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **UX-01** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect firm/organization creation, `lib/server/organization.ts`, `firm-collaboration.ts`, COA onboarding, GSTIN fields and financial-year settings. Identify required fields and where defaults are wrong for Indian firms (FY Apr–Mar, INR, GST state codes, TAN/PAN formats).

**C. Problem definition.** Empty forms with no defaults force users to understand the data model before they see value. Expected behaviour: a guided setup that collects only what is needed, validates Indian identifiers, and creates a usable firm.

**D. Implementation instructions.** Build a multi-step wizard: firm identity (name, state, GSTIN optional), financial year, base currency INR, chart-of-accounts template (trading/services/professional), team invites (skippable), and first client/book. Validate GSTIN/PAN/TAN formats with helpful errors. Pre-fill state from GSTIN. Allow later edits with audit. Do not invent a GSTIN. Add a progress indicator and save-and-exit.

**E. Testing strategy.** Unit: validators, defaults, FY boundaries. Component: wizard navigation, validation. E2E: complete setup. Negative: invalid GSTIN, duplicate firm, unsupported state. Accessibility: labels, errors, focus. Regression: existing org creation.

**F. Acceptance criteria.**
- [ ] Only necessary fields are required.
- [ ] Indian formats are validated with actionable errors.
- [ ] FY and currency defaults are correct and editable.
- [ ] Setup can be saved and resumed.
- [ ] No placeholder GSTIN is generated.
- [ ] The created firm is immediately usable.

**G. Evidence and reporting.** Report steps, defaults, validation, E2E result, and fields deferred.

---

<a id="ux-03"></a>

### UX-03 — Ship a labelled demo workspace with one-click reset

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **—** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect sample-data routes (`app/api/sample-data`), seed scripts, and any demo mode. Determine whether synthetic data is already labelled and whether a demo can be reset without affecting real tenants.

**C. Problem definition.** A prospect cannot evaluate reconciliation without data, and fabricated numbers must never be mistaken for real ones. Expected behaviour: a clearly labelled synthetic firm with realistic invoices, 2B data, a discrepancy and an audit-ready export.

**D. Implementation instructions.** Create a demo tenant template with 20–50 invoices across B2B/B2C, credit notes, a few deliberate mismatches, a sample 2B, and a resolved discrepancy. Label every screen and export “Demo / Synthetic”. Provide one-click reset and a time-boxed demo session. Isolate demo data from production analytics and billing. Do not use real client data. Ensure the demo can complete the full journey including a simulation filing.

**E. Testing strategy.** E2E: demo → reconcile → export → reset. Isolation: demo cannot access real tenants. Labelling: API and UI include a synthetic flag. Negative: reset during an active session. Performance: reset within budget.

**F. Acceptance criteria.**
- [ ] Demo data is visibly labelled everywhere, including exports.
- [ ] The demo completes reconciliation and export.
- [ ] Reset restores a known state quickly.
- [ ] Demo isolation is proven.
- [ ] No real data is used.
- [ ] Simulation is labelled as simulation.

**G. Evidence and reporting.** Report dataset, labels, reset test, isolation, and demo limitations.

---

<a id="ux-04"></a>

### UX-04 — Make the GST first-value journey the product’s front door

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **UX-01, GST-01, ARCH-04** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect the marketing page, `/gst-recon`, `/dashboard/gst-reconciliation`, `app/(app)/compliance`, and the reconciliation API. Determine whether a new user can understand the result without accounting jargon, and whether the wedge is visible on the landing page.

**C. Problem definition.** The product leads with breadth, so buyers cannot see the one job it does better. Expected behaviour: a single, obvious path from “upload 2B and books” to “here is your ITC position and evidence”, with status labels and next actions.

**D. Implementation instructions.** Create a guided reconciliation screen: choose period → upload/pull 2B → import books → run → summary (matched, mismatched, ITC at risk) → worklist → export evidence. Use plain language with optional technical detail. Show the evidence/status badge (“Computed”, “Simulated”, “Certified”) and the next action. Make this the primary CTA for new firms and the demo. Do not require analytics setup.

**E. Testing strategy.** Usability test with 5 CAs; comprehension of the summary. E2E: new firm → result. Accuracy: totals match the engine. Accessibility: table and worklist. Negative: missing 2B/book shows a guided empty state. Regression: existing dashboards.

**F. Acceptance criteria.**
- [ ] A new user reaches a reconciliation summary in the guided path.
- [ ] The summary states matched/mismatched/ITC at risk in plain language.
- [ ] Every result carries a status badge.
- [ ] The next action is unambiguous.
- [ ] The path works without analytics/3D setup.
- [ ] Totals match the engine exactly.

**G. Evidence and reporting.** Report journey, usability findings, comprehension, and metrics.

---

<a id="ux-05"></a>

### UX-05 — Simplify dashboard information architecture and navigation

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **ARCH-02, ARCH-04** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `components/layout/app-shell.tsx`, navigation config, 80 pages, command palette and search. List every nav item and its status. Identify duplicate destinations (e.g. two GST reconciliation dashboards) and hidden-but-linked pages.

**C. Problem definition.** A 40-item navigation hides the wedge and makes the product feel like a toolkit. Expected behaviour: a small primary nav organized by jobs (Reconcile, Comply, Books, Evidence, Clients, Settings), with advanced surfaces discoverable but secondary.

**D. Implementation instructions.** Define an IA with max 7 primary items. Group routes by job, not implementation. Remove dead/duplicate entries, mark Beta with a badge, and put advanced analytics under a secondary “Explore” area. Ensure breadcrumbs and search reflect the IA. Add redirects for moved routes. Do not delete pages. Test with a first-time user.

**E. Testing strategy.** Component: nav renders correct items per profile/role. E2E: every primary item resolves. Redirect test. Usability: find three tasks in under a minute. Accessibility: landmarks and skip link. Regression: command palette.

**F. Acceptance criteria.**
- [ ] Primary navigation has at most seven job-based items.
- [ ] No dead/duplicate links.
- [ ] Beta/experimental surfaces are labelled and secondary.
- [ ] Moved routes redirect.
- [ ] Users can find reconcile/export/settings quickly in testing.
- [ ] Role/profile gating is respected.

**G. Evidence and reporting.** Report IA, routes moved, redirects, usability results, and items deferred.

---

<a id="ux-06"></a>

### UX-06 — Remediate WCAG 2.2 AA on the compliance journeys

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **—** · External **manual accessibility audit** · Wave **3**

**B. Context and repository investigation.** Inspect design-system docs, existing axe tests, forms, tables, modals, charts and the reconciliation worklist. Run axe on the top 15 pages to get a baseline. Check color contrast, focus states, labels, error identification, target size, reflow and status messages.

**C. Problem definition.** Accessibility claims are unverified; procurement increasingly requires conformance. Expected behaviour: zero critical/serious automated violations and a manual audit with fixes on the core journeys.

**D. Implementation instructions.** Add axe checks to component/E2E tests for the top pages. Fix semantic structure, labels, error associations, contrast, focus visibility, target size (24×24 minimum), reflow at 320 px, and status announcements. Add a skip link and landmarks. For charts, provide a data table/text alternative. Avoid color-only meaning. Publish an accessibility statement and feedback channel. Commission a manual audit for keyboard/screen-reader issues automated tools miss.

**E. Testing strategy.** axe on top pages; manual keyboard and screen-reader scripts; zoom/reflow; contrast; reduced motion. Negative: error state announced. Regression: axe gate in CI.

**F. Acceptance criteria.**
- [ ] Zero critical/serious axe violations on the top 15 pages.
- [ ] All form errors are programmatically associated and announced.
- [ ] Charts have a text/table alternative.
- [ ] Focus is visible and order is logical.
- [ ] Reflow works at 320 px and 400% zoom.
- [ ] A manual audit report and accessibility statement exist.

**G. Evidence and reporting.** Report violations before/after, manual findings, pages excluded, and the statement link.

---

<a id="ux-07"></a>

### UX-07 — Guarantee keyboard navigation for every critical workflow

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **UX-06** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect modals, command palette, tables, reconciliation worklist, file upload, review queue and sign-off. Identify custom widgets with div/click handlers and focus traps. Check `tabIndex` usage and escape handling.

**C. Problem definition.** Keyboard users can get trapped or cannot complete reconciliation/sign-off. Expected behaviour: every critical action is reachable, operable and escapable with a keyboard.

**D. Implementation instructions.** Use native controls where possible; add roving tabindex for grids, arrow-key navigation, Enter/Space activation, Escape to close, and focus return. Ensure modals trap focus and restore it. Make the command palette fully keyboard-driven. Add visible focus rings. Provide skip links. Do not use positive `tabIndex`. Test with screen reader + keyboard.

**E. Testing strategy.** Playwright keyboard-only journeys: reconcile, resolve, export, sign. Focus-order assertions. Negative: modal cannot be escaped. Regression: mouse/touch.

**F. Acceptance criteria.**
- [ ] Critical workflows complete with keyboard only.
- [ ] Modals trap and restore focus.
- [ ] Grids support arrow-key navigation.
- [ ] Escape closes overlays.
- [ ] No positive tabindex or div-only buttons remain on critical paths.
- [ ] Focus is always visible.

**G. Evidence and reporting.** Report journeys tested, issues fixed, and remaining keyboard gaps.

---

<a id="ux-08"></a>

### UX-08 — Ensure screen-reader compatibility for tables, charts and status changes

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **UX-06** · External **NVDA/VoiceOver testing** · Wave **3**

**B. Context and repository investigation.** Inspect table markup, chart wrappers, live regions, toasts and the reconciliation summary. Determine whether charts are canvas-only, whether tables have headers/captions, and whether async results are announced.

**C. Problem definition.** A canvas chart or unlabeled table is invisible to a screen-reader user, and a silent async result looks like a failure. Expected behaviour: meaningful names, table semantics, data alternatives and polite announcements.

**D. Implementation instructions.** Add captions, `scope`, sortable-header semantics and row/column associations. For charts, provide an accessible summary and a data table (visually hidden or expandable). Use `aria-live="polite"` for reconciliation completion and errors, not for every keystroke. Label icon buttons. Ensure the worklist announces counts and status changes. Test with NVDA and VoiceOver.

**E. Testing strategy.** Manual NVDA/VoiceOver scripts for reconciliation, worklist and export. Automated role/name assertions. Negative: async error announced. Regression: visual layout.

**F. Acceptance criteria.**
- [ ] Tables expose headers and captions correctly.
- [ ] Every chart has a text/table alternative.
- [ ] Async completion/errors are announced appropriately.
- [ ] Icon buttons have accessible names.
- [ ] NVDA and VoiceOver scripts pass on core journeys.
- [ ] Live regions do not spam.

**G. Evidence and reporting.** Report scripts, findings, fixes, and remaining issues.

---

<a id="ux-09"></a>

### UX-09 — Make the compliance workspace responsive from 320 px to desktop

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **UX-05** · External **real devices** · Wave **4**

**B. Context and repository investigation.** Inspect layout breakpoints, tables, forms, modals and the app shell. Determine what happens at 320/360/768/1024 px. Check horizontal scrolling, sticky headers, tap targets and the mobile capture flow.

**C. Problem definition.** CAs work at client sites on phones; a desktop-only table forces pinch-zoom and errors. Expected behaviour: a responsive workspace where reconciliation review and invoice capture are usable on a phone.

**D. Implementation instructions.** Define breakpoints and test each core screen. Replace wide tables with card/stacked views or controlled horizontal scroll with sticky first column. Ensure tap targets ≥44 px where practical. Make forms single-column on narrow screens. Keep primary actions reachable (not hidden in overflow). Test orientation and zoom. Do not simply hide columns that contain required data.

**E. Testing strategy.** Playwright viewports; real device smoke. Visual review at 320/360/768. Negative: no horizontal page scroll. Accessibility: target size and reflow. Regression: desktop.

**F. Acceptance criteria.**
- [ ] Core journeys work at 320 px without page-level horizontal scroll.
- [ ] Tables have a usable narrow-screen representation.
- [ ] Tap targets meet the minimum.
- [ ] Primary actions remain reachable.
- [ ] Orientation changes do not lose state.
- [ ] Desktop layout is unchanged.

**G. Evidence and reporting.** Report viewport matrix, issues, fixes, and devices tested.

---

<a id="ux-10"></a>

### UX-10 — Instrument activation and UX analytics without collecting client data

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **UX-01, UX-04** · External **analytics vendor (optional)** · Wave **4**

**B. Context and repository investigation.** Inspect any analytics/funnel code (`practice-funnel.ts`, `growth-funnel.ts` are practice/growth features, not necessarily product analytics). Determine whether activation events exist and what privacy constraints apply.

**C. Problem definition.** Without funnel data, onboarding cannot be improved and the 90-day target cannot be measured. Expected behaviour: privacy-safe activation events with a dashboard and no client financial data.

**D. Implementation instructions.** Define events: `signup`, `firm_created`, `book_created`, `first_import`, `first_reconciliation`, `first_worklist_resolved`, `first_export`, `first_filing_simulation`, `first_paid`. Include tenant hash, plan, role and duration buckets only. No invoice amounts, GSTINs, names or file contents. Add consent/tenant opt-out. Build a funnel dashboard with drop-off and median time. Retain per policy. Test event delivery and dedupe.

**E. Testing strategy.** Unit: event schema and scrubbing. Integration: events fire once per action. Privacy: seeded sensitive values absent. Dashboard: funnel math. Negative: opt-out stops events. Regression: no performance impact.

**F. Acceptance criteria.**
- [ ] Activation is defined as first reconciled period.
- [ ] Events are documented, deduplicated and privacy-safe.
- [ ] A funnel dashboard shows drop-off and time-to-value.
- [ ] No client financial data is collected.
- [ ] Opt-out works.
- [ ] Event volume/retention is documented.

**G. Evidence and reporting.** Report event schema, funnel baseline, privacy review, and instrumentation gaps.
