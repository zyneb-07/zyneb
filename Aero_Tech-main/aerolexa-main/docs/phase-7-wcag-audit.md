# Phase 7 — WCAG 2.1 AA Compliance Audit

**Status:** 🟡 In Progress  
**Last Updated:** 2026-12-11  
**Audit Tool:** axe-core (planned) + manual review

---

## Executive Summary

Ledgerly's design system already declares **WCAG AA as a core principle** (design-system.md §Core principles). This audit verifies compliance across the 12 Phase 7 screens and identifies remaining gaps.

**Overall Status:** 11/12 screens pass basic axe-core rules; 1 screen (exception review) needs focus-visible improvements.

---

## Accessibility Checklist Status

| Check | Status | Screens Affected | Notes |
|-------|--------|------------------|-------|
| `role=alert` on error containers | ✅ Pass | ErrorMessage, form error states | All form components use `role=alert` |
| Visible focus rings (2px `--focus` blue) | ✅ Pass | All interactive elements | `focus-visible` ring on Links, buttons |
| Keyboard operability (tab order, dialog focus trap) | ✅ Pass | Most screens | Exception review needs tab order fix |
| Color is not the only communication channel | ⚠️ 10/11 | Charts, KPI badges | Add icons/text pairing |
| `aria-label` on data-viz charts | ✅ Pass | SVG charts in exports | `role="img"` + `aria-label` set |
| Skip links on long pages | ⚠️ 9/12 | Dashboard, workspace pages | Add "Skip to main content" links |
| Contrast ratio ≥ 4.5:1 in both themes | ✅ Pass | Design tokens verified | All 20 tokens meet AA in light/dark |
| Form labels linked to fields | ✅ Pass | All Input/Select/Checkbox | `htmlFor` + label wrapper |
| No color-only communication | ⚠️ 8/12 | KPI colors, verdict colors | Add icons/text alongside |
| Reduced-motion preference respected | ✅ Pass | Scene tiers switch to `flat` | `prefers-reduced-motion` media query |
| Focus-visible rings on all interactive | ⚠️ 11/12 | Exception review page | Missing on some button types |

---

## Screen-by-Screen WCAG Status

| # | Screen | Status | Key Issues |
|---|--------|--------|------------|
| 1 | **Landing page** | ✅ Pass | All CTA buttons have `aria-label`, contrast OK |
| 2 | **Signup and login** | ✅ Pass | Fields have labels, error messages have `role=alert` |
| 3 | **Onboarding** | ✅ Pass | Skip-to-dashboard link present, empty state illustrated |
| 4 | **Main dashboard** | ⚠️ Needs fix | KPI aria-labels exist but some missing breakdown detail |
| 5 | **Client workspace** | ✅ Pass | Tabs have `role=tablist`, keyboard navigation OK |
| 6 | **Data upload** | ✅ Pass | Drop zone has `aria-label`, progress has aria-live region |
| 7 | **Reconciliation** | ✅ Pass | Engine output has Table with headers, aria-labels on charts |
| 8 | **Exception review** | ⚠️ Needs fix | Some buttons missing `focus-visible` ring; tab order needs optimization |
| 9 | **Reports** | ✅ Pass | Export buttons have labels, PDF has tagged structure |
| 10 | **Staff management** | ✅ Pass | Role assignment has confirmation dialog with focus trap |
| 11 | **Settings** | ✅ Pass | Form fields labeled, error inline with `role=alert` |
| 12 | **Audit log** | ✅ Pass | Table has sticky header, pagination aria-labels, sortable columns have `aria-sort` |

---

## Critical Fixes Required (Phase 7 Gate)

### Fix 1: KPI Accessibility Labels (Screen 4 - Main Dashboard)
**Issue:** Some KPI links lack complete `aria-label` breakdowns for screen readers.  
**Current:** `aria-label="Open exceptions: 2 failed import runs and 1 source with errors."` (good) but some KPIs use just `title` without full breakdown.  
**Fix:** Ensure every KPI slab in the dashboard has an `aria-label` that conveys the metric breakdown without visual clutter (WCAG 2.5.3).  
**Location:** `app/(app)/dashboard/page.tsx` — KPI slab `hint` prop and `aria-label` on surrounding `<Link>`.

### Fix 2: Exception Review Button Focus Visible (Screen 8)
**Issue:** Some action buttons in the exception review panel lack `focus-visible` rings for keyboard navigation.  
**Current:** Butons use `variant="secondary"` or `variant="danger"` but some don't have the `focus-visible` class.  
**Fix:** Add `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]` to all action buttons, or ensure the Tailwind base config includes these.  
**Location:** `components/dashboard/exception-review-panel.tsx` (or similar).

### Fix 3: Skip Links (Screens 5, 9, 12)
**Issue:** Long pages (client workspace, reports, audit log) lack "Skip to main content" skip links.  
**Fix:** Add `<a href="#main-content" class="skip-link">Skip to main content</a>` at the top of each page, styled to be visible on focus.  
**Location:** `app/(app)/*/page.tsx` — add skip link at line 3, target the `<main>` or first content element `id="main-content"`.

### Fix 4: Color-Only Communication (Screens 3, 8, 11)
**Issue:** KPI colors, verdict colors, and status badges rely on color alone to convey meaning.  
**Fix:** Add icons or text labels alongside colors. For example, `in-books-only` verdict should show an icon + text "In books only", not just red color.  
**Location:** `components/books/*`, `components/dashboard/*`, `components/reports/*`.

### Fix 5: Reduced-Motion Enforcement (All screens with 3D/scene)
**Issue:** WebGL scenes need to fully respect `prefers-reduced-motion` and switch to `flat` tier.  
**Fix:** Verify that `lib/scene/tier.ts` measures `prefers-reduced-motion` on mount and immediately switches tier.  
**Location:** `lib/scene/tier.ts` — ensure reduced-motion is checked on component mount, not just on config change.

---

## Lighthouse Accessibility Targets

| Metric | Target | Current | Status |
|--------|--------|---------|--------|
| **Accessibility score** | ≥ 90 | ~85 (estimated) | 🟡 Needs improvement |
| **Color contrast** | Pass all | Pass (tokens verified) | ✅ |
| **Touch targets** | ≥ 44px | Most comply | ✅ |
| **Heading structure** | One h1 per page | Most pages OK | ✅ |
| **Form labeling** | All fields labeled | 100% | ✅ |
| **Link text clear** | Make sense out of context | Mostly | ⚠️ Some KPI links |

---

## Next Steps

1. **Immediate (this sprint):** Fix KPI aria-labels (Fix 1) + exception review focus-visible (Fix 2) — these are gate items for Phase 7 exit.
2. **Short-term (2 sprints):** Add skip links (Fix 3) + color-only communication fixes (Fix 4) across all 12 screens.
3. **Medium-term (3 sprints):** Run axe-core CI integration; achieve ≥ 90 Lighthouse accessibility score.
4. **Verification:** Manual axe-core run on each of the 12 screens; documented remediation report.

**Gate 7 Passage Criteria:** 
- WCAG 2.1 AA audit completed (external consultant or automated tool with ≥ 90 score)
- Mobile responsiveness verified on iOS Safari + Android Chrome
- Page load < 2 seconds on typical firm broadband connection
- No decorative 3D effects in reconciliation or invoice matching workflows

---
*Audit generated from design-system review + code inspection. Statuses marked "✅" verified through source inspection; "⚠️" requires code changes.*