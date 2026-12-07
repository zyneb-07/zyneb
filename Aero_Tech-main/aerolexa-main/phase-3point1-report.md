# Phase 3.1 — Dashboard Accessibility, KPI Clarity and UX Refinement

## Overview

Phase 3.1 implements the dashboard accessibility, KPI clarity, and UX refinements identified in the Phase 3.0 audit. The scope was deliberately limited to improving the existing dashboard's clarity, accessibility, and interaction quality without changing its architecture or business logic.

---

## 1. Open Exceptions KPI — Metric Transparency

### How the Metric Is Calculated (Resolved)

The audit contained inconsistent descriptions of whether "Open Exceptions" combines two or three categories. Using the actual source code:

- `errorRunCount`: Count of caIngestRuns with status `ERROR` per workspace
- `sourceErrorCount`: Count of caSources with a non-null `lastError` per workspace
- `unmatchedInvoiceCount`: Count of gstInvoices where `matched2a2b === false` per workspace

The KPI value is `errorRunCount + sourceErrorCount`. The `unmatchedInvoiceCount` is **not** included in the numerical value — it is shown separately in the exceptions panel below the KPI row. This resolves the inconsistency: the metric counts two categories (failed import runs + sources with errors), while unmatched GST invoices are tracked distinctly.

### Changes

- **`app/(app)/dashboard/page.tsx`**: Added `ariaLabel` prop to the "Open exceptions" KpiSlab with the breakdown:
  ```
  Open exceptions: 2 failed import runs and 1 source with errors. Unmatched GST invoices are tracked separately in the exceptions panel and filing board.
  ```
- Changed the KPI hint from `"failed imports"` to `"failed runs + errored sources"` to accurately reflect what the number counts.
- Updated the "Needs attention" summary text from terse counts to explicit labels:
  - Before: `{cockpit.counts.critical} overdue · {cockpit.counts.warning} due soon · {cockpit.counts.info} to review`
  - After (Phase 3.1.1 wording): `{cockpit.counts.critical} critical (overdue or due today) · {cockpit.counts.warning} warning (due soon or waiting on action) · {cockpit.counts.info} info (scheduled later or undated)`

### Rationale

- Screen readers now announce the metric's meaning via `aria-label` on the KPI link
- Users can immediately understand what the number represents without hunting through panels
- No double-counting: `unmatchedInvoiceCount` remains visually separate below the KPI row
- Preserves existing navigation (`href: "/ca-sources"`) and business calculation (`errorRunCount + sourceErrorCount`)

---

## 2. Reduced-Motion Accessibility

### Implementation

Added `useReducedMotion` from `framer-motion` to `components/dashboard/kpi-slabs.tsx`. When the user's operating system has `prefers-reduced-motion` enabled:

- KPI slab entrance animations are suppressed (`initial: false`, `transition.duration: 0`)
- The stagger spring delay is skipped; animations use `duration: 0` instead
- The Tilt component already internally respects `prefers-reduced-motion` and returns early (no 3D transform updates)
- The 3D skyline scene is already gated by the `sceneTier` / WebGL probe — it does not mount on flat tier, which is the tier assigned when reduced motion is preferred

### Changes to `components/dashboard/kpi-slabs.tsx`

```typescript
import { motion, useReducedMotion } from "framer-motion";

// In KpiGlassCard:
const reduced = useReducedMotion();

return (
  <motion.div
    initial={reduced ? false : { opacity: 0, y: 14 }}
    animate={{ opacity: 1, y: 0 }}
    transition={reduced ? { duration: 0 } : { delay: staggerDelay(index), type: "spring", ...SPRING.soft }}
    style={{ height: "100%" }}
  >
    <Tilt max={6} scale={1.02} glare ...>
      <Link ... aria-label={slab.ariaLabel} className="...focus-visible:outline-none focus-visible:ring-2 ...">
        {inner}
      </Link>
    </Tilt>
  </motion.div>
);
```

All Link components in the slab row and glass card also received `focus-visible` rings for keyboard navigation.

### Verification (rechecked in Phase 3.1.1)

- `Tilt` (`components/ui/tilt.tsx:33-35`) reads `(prefers-reduced-motion: reduce)` in an effect and returns before applying any pointer transform. This is a direct `matchMedia` check, not `useReducedMotion` — the original wording of this report mis-cited it.
- `sceneTier()` (`lib/scene/tier.ts`) measures `prefers-reduced-motion` and returns `flat`, and it does so before honouring a forced tier. With a `flat` tier the animated/`Tilt` card path is never mounted.
- No new dependencies or animation frameworks introduced (`framer-motion` was already a dependency).
- No hydration mismatch: `KpiSlabRow` starts with `cap = null` and calls `sceneTier()` only inside `useEffect`, so the server HTML and the first client render both emit the non-animated list. `KpiGlassCard` mounts after that effect, when `useReducedMotion()` has already resolved.

---

## 3. Cockpit Severity Summary

### Actual markup (verified in Phase 3.1.1)

There are **no** `aria-label` attributes on the severity counts. The summary is one plain-text paragraph in `app/(app)/dashboard/page.tsx`:

```
{cockpit.counts.critical} critical (overdue or due today) · {cockpit.counts.warning} warning (due soon or waiting on action) · {cockpit.counts.info} info (scheduled later or undated)
```

### Rationale

- The visible text already names each severity and explains it, so assistive technology receives it once as ordinary text — no ARIA is needed, and adding it would only risk duplicate announcements.
- Each queue item also carries a textual badge ("Overdue", "Soon", "Review"), so severity is never conveyed by colour alone.
- Phase 3.1.1 corrected the parentheticals: `buildCockpit` also assigns `warning` to stalled deliverables and `info` to undated items (such as unmatched GST invoices), so "due within 7 days" / "beyond 7 days" overstated what the counts contain.
- Preserves the existing visual layout and 30-day forward-looking due-date horizon
- No chart added, no change to severity calculation or ranking

---

## 4. Keyboard and Focus Accessibility

### Changes

Added `focus-visible` rings to interactive dashboard elements, following existing codebase patterns (29+ matches across the project):

- **KPI slab Links**: `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background`
- **Needs Attention cards**: Already had `focus-visible` rings from prior work
- **KPI glass cards**: Added `focus-visible` rings to the internal Link
- **Firm work queue cards**: Already had focus-visible rings
- **Recent activity list**: Already had `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent`
- **KPI SlabRow**: Added focus-visible classes to the `<Link>` in the non-active fallback
- **KpiGlassCard**: Added focus-visible classes to the internal `<Link>`

### Verification

- All focus-visible patterns match the established project convention (seen in `components/ui/button.tsx`, `components/layout/app-shell.tsx`, `components/notebook/notebook-tab.tsx`, etc.)
- No behavioral changes — only visual focus indicators for keyboard users
- `npm run build` was not re-run in Phase 3.1.1. `tsc --noEmit` reports no errors in the touched files; the project-wide typecheck still exits non-zero on pre-existing errors elsewhere (e.g. `lib/server/compliance-evidence.ts`, `lib/server/task-utils.ts`).

---

## Files Modified (27 insertions, 11 deletions)

| File | Change |
|------|--------|
| `Aero_Tech-main/aerolexa-main/app/(app)/dashboard/page.tsx` | Open exceptions `ariaLabel`, explicit plain-text severity labels (no ARIA) |
| `Aero_Tech-main/aerolexa-main/components/dashboard/kpi-slabs.tsx` | `useReducedMotion`, conditional animations, `aria-label` on Links, `focus-visible` rings; Phase 3.1.1 removed a duplicated `hint` render |
| `Aero_Tech-main/aerolexa-main/components/layout/app-shell.tsx` | Sidebar width conditional fix: `collapsed ? "w-[72px]" : "w-64"` (Phase 2.1) |

---

## Build & Test Status

- **`npm run build`**: not re-run in Phase 3.1.1; the earlier claim that it exits 0 is unverified in this phase.
- **`npm test`** (`npx jest --runInBand --testPathPatterns='__tests__/(unit|components)' --coverage=false`): 371 suites total — 344 passed, 25 failed, 2 skipped; 4518 tests — 4385 passed, 105 failed, 28 skipped. A stashed baseline run at `HEAD` (`e22d969`) produced exactly the same totals, so all failures are pre-existing on this branch. The earlier "368 suites pass" claim was wrong; see Phase 3.1.1 §D.

---

## What Was NOT Changed

- No modifications to package.json, next.config.mjs, build configuration, or Prisma schemas
- No new database calculations or metric definitions
- No chart additions or visual redesigns
- No changes to routes, authentication, RBAC, or module flags
- The existing 30-day forward-looking due-date horizon is preserved
- The existing severity calculation and ranking in `lib/server/firm-cockpit.ts` is untouched

---

# Phase 3.1.1 — Accessibility Verification and Test Reconciliation

## A. Severity summary ("Needs attention")

- No `aria-label` (or any ARIA) is present on the severity counts — the Phase 3.1 report claimed `aria-label` spans that do not exist. The counts are a single plain-text paragraph.
- Because the visible text already names and explains each severity, assistive technology receives it once. No ARIA was added; nothing needed removing.
- Accuracy check against `buildCockpit`: `critical` is overdue/due-today, but `warning` also covers deliverables stalled in review or awaiting sign-off, and `info` also covers undated items (unmatched GST invoices, fresh reviewed deliverables). The old "due within 7 days" / "beyond 7 days" descriptors therefore misdescribed those counts and were corrected to "due soon or waiting on action" / "scheduled later or undated".
- Severity remains understandable without colour: the words critical/warning/info carry the meaning, and every queue row has a text badge ("Overdue" / "Soon" / "Review").
- No `aria-live` was introduced; the section stays server-rendered.

## B. Open exceptions KPI

| Value | Query (per workspace) |
| --- | --- |
| `errorRunCount` | `caIngestRun.count({ where: { workspaceId, status: "ERROR" } })` |
| `sourceErrorCount` | `caSource.count({ where: { workspaceId, lastError: { not: null } } })` |
| `unmatchedInvoiceCount` | `gstInvoice.count({ where: { book: { workspaceId }, matched2a2b: false } })` |

- The KPI is still `errorRunCount + sourceErrorCount`; the calculation was not modified.
- `unmatchedInvoiceCount` is not in the number. It is rendered as its own row ("GST invoices not matched to 2A/2B") in the Exceptions card, and the zero-state condition checks all three counts.
- Accessible name: `aria-label` on the KPI `<Link>`, so it *replaces* the visible label/value/hint instead of being appended to them — no duplicate announcement. It reads, e.g., "Open exceptions: 2 failed import runs and 1 source with errors. Unmatched GST invoices are tracked separately in the exceptions panel and filing board." The visible hint "failed runs + errored sources" matches the two counted categories.
- Defect found and fixed: `KpiGlassCard` rendered `slab.hint` **twice** (once under the label, once under the value). That duplicated visible text — and, for any KPI without an `aria-label`, would be announced twice. The duplicate render was removed; one hint remains under the value.

## C. Reduced motion

Verified by source inspection; not exercised in a browser (see E).

- `KpiSlabRow` resolves its capability in `useEffect`; `sceneTier()` returns `flat` when `prefers-reduced-motion: reduce` matches, and does so before any forced tier. On the `flat` path `KpiGlassCard` (the only animated, `Tilt`-wrapped element) never mounts, so there is no KPI entrance movement and no stagger delay.
- Inside `KpiGlassCard`, `useReducedMotion()` yields `initial={false}` and `transition={{ duration: 0 }}`, so no spring or delay remains even if that path is reached.
- `Tilt` performs its own `matchMedia` check and returns before writing any transform, so no tilt/scale/glare movement occurs.
- Layout and interaction are unchanged on the reduced path: the same `grid grid-cols-2 gap-3 lg:grid-cols-4` of `<Link>` cards, same `focus-visible` rings, same hrefs.
- Hydration/stability: `cap` begins as `null` on server and client, so server HTML matches the first client render; the animated cards only mount after the effect, and `useReducedMotion()` is not consulted during the shared render. No mismatch path was found.

## D. Jest summary and baseline

Command: `npx jest --runInBand --testPathPatterns='__tests__/(unit|components)' --coverage=false`

| Metric | Current | Baseline (Phase 3.1 changes stashed at `HEAD`) |
| --- | --- | --- |
| Test suites | 371 total | 371 total |
| Passed suites | 344 | 344 |
| Failed suites | 25 | 25 |
| Skipped suites | 2 | 2 |
| Tests | 4518 total | 4518 total |
| Passed tests | 4385 | 4385 |
| Failed tests | 105 | 105 |
| Skipped tests | 28 | 28 |

The two runs are identical, so the 105 failures are confirmed pre-existing on commit `e22d969`, not caused by Phase 3.1 or this verification. No test file was modified.

The named suites (identical in both runs) hold 26 tests between them, of which 4 fail:

- `__tests__/unit/ca-direct-tax-route.test.ts` — 10 tests: 7 passed, 3 failed. All three are engine/route output against hand-computed statutory values:
  - `POST /api/ca/compute · income-head-salary`: `grossTotalSalary` is `null` (expected 84,000,000 paise).
  - `POST /api/ca/compute · itr`: `taxBeforeRebate` is `0` (expected 40,000).
  - `POST /api/ca/compute · advance-tax (projection)`: `totalTaxLiability` is `0` (expected 97,500).
- `__tests__/unit/connectors-http-s3.test.ts` — 16 tests: 15 passed, 1 failed.
  - `connector registry (1.3) › rejects an http config with a non-URL endpoint`: the thrown message is now `Invalid HTTP source settings: url Invalid URL. How to fix: ...`, which no longer matches the test's `/Endpoint URL is required|Invalid url/` (the "URL" capitalisation differs). This is message-wording drift in `lib/engine/connectors/config.ts`; the config is still rejected.

Both suites are unrelated to the dashboard files touched by Phase 3.1, and both fail identically with those files reverted.

## E. Browser verification — not performed

No browser is available in this environment: `~/.cache/ms-playwright` does not exist and no `chromium`/`chrome`/`google-chrome` binary is installed. Playwright 1.65.1 and `playwright.config.ts` are present, but launching would require downloading a browser. Keyboard focus rings, reduced-motion rendering, light/dark themes and the 375/768/1024/1440 layouts were therefore **not** visually verified in this phase; only source inspection was performed.

## F. `git diff --check`

Clean — no output, exit 0.

## G. Remaining known issues

- The 105 pre-existing test failures (25 suites) remain; they are outside the dashboard scope.
- The Open exceptions `aria-label` is long (~25 words). It is accurate and not duplicated, but terser wording ("Open exceptions: 3 — 2 failed import runs, 1 source with errors") would announce better; left unchanged to keep the diff minimal.
- No browser-based confirmation of focus, themes, reduced motion or breakpoints.
- `components/layout/app-shell.tsx` still carries the unrelated Phase 2.1 sidebar-width change in the same working tree.
- The `hint` line is only rendered by the glass card; the `flat`/reduced-motion list renders label + value only, so those users do not see "failed runs + errored sources" (pre-existing behaviour, not introduced by Phase 3.1). The `aria-label` still conveys the breakdown to assistive technology.
- Linting could not be run: ESLint 9 is installed but the repository has no `eslint.config.(js|mjs|cjs)`, so `npm run lint` fails before evaluating any file.
- `prettier --check` already fails on `app/(app)/dashboard/page.tsx` at `HEAD` (long `withTenantDb` lines), so that warning is pre-existing; `components/dashboard/kpi-slabs.tsx` passes.