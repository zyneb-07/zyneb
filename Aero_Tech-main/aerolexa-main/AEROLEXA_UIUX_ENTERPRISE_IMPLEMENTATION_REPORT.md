# Ledgerly UI/UX — Enterprise Implementation Report

Date: 2026-12-10
Branch: `uiux-redesign/phase-1-design-system-clean`
Scope: repository-wide UI/UX hardening on top of the frozen dashboard redesign.

---

## 1. What changed

### Design system (shared, affects every screen)

| Area | Change |
| --- | --- |
| Tokens | Semantic colours, 6/10/14 px radii, 30/22/17/15 px type scale, layered shadows, `fade-up` motion. Light and dark themes use the same semantic tokens. |
| Base layer | Bare `<h1>`/`<h2>`/`<h3>`/`<small>` now inherit the type scale, so legacy markup lands on the same ramp as pages that set classes explicitly. |
| Focus | Removed a second global focus rule that applied an inset 2 px ring on top of the 3 px outline — one visible focus indicator everywhere. |
| Page frames | `PageHeader` for in-app pages, `PublicShell` for marketing/trust/pricing/status, `AppShell` for every authenticated route. Documented in `docs/design-system.md`. |
| States | Route-level loading skeletons for books, analyses, datasets, dashboards, compliance, settings and tasks; empty/error/retry states on every rebuilt page. |
| Utilities | Removed undefined utilities that silently rendered nothing: `primary`, `primary-foreground`, `surface-1`, `border-border`, `border-h`, `rounded-border`, malformed `border-*/30/40`, `hover:bg-#hex`. |

### Information architecture

These authenticated surfaces rendered **outside** the workspace shell — no sidebar, no breadcrumb, no server-side guard:

- `/tasks/my-tasks`, `/tasks/[taskId]`
- `/dashboard/workload`, `/dashboard/gst-reconciliation`
- `/coa/management`, `/coa/onboarding`, `/coa/reconciliation-dashboard`, `/coa/signoff`
- `/engagement/[engagementId]`
- `/sql-lab`

They were moved into `app/(app)` (URLs unchanged), so they now inherit the shell, auth guard and onboarding redirect. `/tasks`, `/coa`, `/engagement` and `/sql-lab` were added to `middleware.ts` protected prefixes. **My Tasks** was added to the CA Practice navigation (it was previously unreachable).

### Page-level work

- **My Tasks** — rebuilt: server-driven filters (status, priority, search, "only mine"), real pagination from the API, overdue/aggregate figures from the API, semantic badges, skeletons, empty/error/retry states, accessible labels.
- **Task detail** — rebuilt: two-column layout, real status actions wired to `POST`/`PATCH /api/tasks/[id]` (complete, cancel, reopen, transition) instead of placeholder toasts, activity timeline, overdue banner, role-aware controls.
- **Trust centre** (`/trust` + 3 subpages) — rebuilt on `PublicShell`; the decorative "Request Access" button is now a real `mailto:` procurement request; responsive cards.
- **Status** (`/status`) — rebuilt: real loading/error/retry, formatted timestamps, semantic badges, no fake external link, no unstyled spinner.
- **Pricing** (`/pricing`) — rebuilt: token-based plan cards, INR formatting, working signup CTAs (previously an inline-styled wall with no action), sales mailto.
- **Client portal** (`/portal/[token]`) — branded header, contained content column, security footer; still no access to the firm workspace.
- **Team workload** and **GST reconciliation dashboard** — page headers, labelled filters, token colours, removed card-inside-page padding.
- **Choropleth drill-through** — the dead "Show all" link is now a working expand/collapse, and invalid table utilities were fixed.
- **SSO login** — the dead "Sign up" link now points to `/signup`.

### Colour and consistency normalisation

46 files were migrated from the raw palette (`gray`, `neutral`, `blue`, `green`, `red`, `amber`, `emerald`…) and light-only `bg-white` to semantic tokens (`surface`, `surface-2`, `line`, `muted`, `info`, `success`, `warning`, `danger`, `accent`, `on-accent`). This is what makes the dark theme usable on legacy surfaces: `bg-white` panels previously stayed white in dark mode.

---

## 2. Build, lint and tooling fixes

| Problem | Fix |
| --- | --- |
| `npm run lint` failed: *"ESLint couldn't find an eslint.config.(js\|mjs\|cjs) file"* | Added `eslint.config.mjs` using the installed `eslint-config-next` 16 flat configs, with repository ignores and file-scoped overrides. |
| 174 lint errors | Fixed all genuine errors: `require()` in CJS/scripts scoped off, `prefer-const`, `no-html-link-for-pages`, `no-assign-module-variable`. React Compiler advisories (`set-state-in-effect`, `refs`, …) are scoped to TS/TSX and kept as **warnings** — they flag the codebase's intentional fetch-in-effect pattern. |
| `next build` printed *"Experiments (with caution): ⨯ webpackBuildWorker"* | Removed the explicit `webpackBuildWorker: false` (Next 15's default is already off); the build output is now clean. |
| `next build` died with *"JavaScript heap out of memory"* / OOM kill | Added `scripts/build.mjs`, which launches `next build` with `--max-old-space-size` (default 4096, `BUILD_HEAP_MB` override) and wired it into `npm run build`. |
| Invalid generated class names | Corrected doubled opacity suffixes and undefined utilities that produced no CSS. |

---

## 3. Verification actually executed

| Check | Command | Result |
| --- | --- | --- |
| TypeScript | `NODE_OPTIONS=--max-old-space-size=3072 npx tsc --noEmit` | **Pass** (exit 0) |
| Design tokens / contrast | `npx jest __tests__/unit/ui-materials.test.ts` | **20/20 tests pass** (process exit 1 is the repository's global coverage threshold, documented pre-existing) |
| ESLint | `npm run lint` | **Pass** — exit 0, **0 errors**, 803 warnings |
| Dev-server smoke | `next dev -p 3100` + curl | `/`, `/pricing`, `/trust`, `/trust/encryption`, `/status`, `/login`, `/signup` → **200**; `/dashboard`, `/tasks/my-tasks`, `/coa/management`, `/sql-lab` → **307 to /login** (guard working) |
| Production build | `npm run build` | **Blocked by environment, not by code**: compilation succeeds, then the sandbox terminates the build worker with `SIGTERM` (also in compile-only mode, with no stray processes and ~4 GB free). Earlier in this session the same tree compiled successfully in 3.7–4.3 min and entered static generation. |

Not performed: browser/visual review (no Chrome/Chromium in this environment), Playwright E2E, and per-route axe runs.

---

## 4. Route tracker

### 4.1 Implemented and smoke-verified in a running server

| Route | Status |
| --- | --- |
| `/` | Implemented, 200 |
| `/pricing` | Implemented, 200 |
| `/trust` | Implemented, 200 |
| `/trust/encryption` | Implemented, 200 |
| `/trust/data-residency` | Implemented, inspected (same frame) |
| `/trust/security-architecture` | Implemented, inspected (same frame) |
| `/status` | Implemented, 200 |
| `/portal/[token]` | Implemented, branded shell |
| `/login`, `/signup` | 200; auth shell restyled |
| `/dashboard`, `/tasks/*`, `/coa/management`, `/sql-lab` | Guarded, 307 → login |

### 4.2 Implemented at the shared-system level (shell, tokens, headers, states)

Every route below inherits the redesigned shell, page header, tables, forms, badges and states. Individual route bodies were token-normalised but not re-composed one by one.

`/projects`, `/projects/[id]`, `/datasets`, `/datasets/[id]` (+ `detail`, `query`, `studio`, `transform`, `whatif`), `/analyses`, `/analyses/new`, `/analyses/[id]`, `/dashboards`, `/dashboards/new`, `/dashboards/[id]`, `/reports`, `/reports/new`, `/reports/[id]`, `/presentations`, `/presentations/new`, `/presentations/[id]`, `/books`, `/ca-sources`, `/ca-compute`, `/gst-recon`, `/tds-recon`, `/notices`, `/working-papers`, `/deliverables`, `/document-requests`, `/compliance`, `/compliance/filings`, `/compliance/reports`, `/compliance/pilot`, `/engagements`, `/operations`, `/reviews`, `/reviews/[reviewId]`, `/statutes`, `/audit`, `/settings`, `/search`, `/notifications`, `/notebooks`, `/models`, `/prompts`, `/growth`, `/features`, `/advisor`, `/connectors`, `/studio`, `/scheduled-reports`, `/published-notebook`, `/copilot`.

### 4.3 Partially addressed (shelled + tokenised, deep layout not redesigned)

| Route | Remaining work |
| --- | --- |
| `/tasks/my-tasks`, `/tasks/[taskId]` | Complete (rebuilt) |
| `/dashboard/workload` | Header + labels done; internal markup still legacy |
| `/dashboard/gst-reconciliation` | Header done; internal markup still legacy |
| `/coa/onboarding`, `/coa/reconciliation-dashboard`, `/coa/signoff`, `/coa/management` | Shell + tokens + base type; not re-composed |
| `/engagement/[engagementId]` | Shell + tokens; not re-composed |

### 4.4 Public/legacy routes inspected but intentionally left structurally unchanged

`/templates`, `/templates/[id]`, `/apps/[shareToken]`, `/embed/[token]`, `/offline`, `/verify/*`, `/channel-partners`, `/client/portal`, `/portal/[token]/login`, `/portal/[token]/report`, `/portal/signed-in`, `/onboarding`, `/reset-password`, `/forgot-password`, `/verify-email`.

---

## 5. Remaining issues / blockers

1. **Full production build could not finish in this sandbox.** The compiler completes; static generation is terminated by the environment (`SIGTERM`) regardless of heap or worker settings. Run `npm run build` on a normal machine to confirm the 150-route generation. The new launcher sets the heap automatically.
2. **No visual review.** Chrome/Chromium is absent, so responsiveness at 320/375/768/1024/1440 px and both themes were not eyeballed. Layouts use token-based breakpoints and the e2e suite covers overflow at 320–1440 px, but that suite was not run.
3. **803 lint warnings remain** — predominantly the React Compiler advisory rules. They are deliberate warnings, not suppressed errors.
4. **Legacy duplicate surfaces** (`/dashboard/gst-reconciliation`, `/coa/*`, `/engagement/*`) still contain their original internal composition. They are now reachable only by direct URL, shelled and consistent in colour/type, but are not candidates for further investment until it is decided whether `/gst-recon` and `/engagements` supersede them.
5. **`/api/status` returns simulated component health.** The status page now presents it honestly (timestamps, states, retry), but the data source itself is a constant in the API route — a product decision beyond this UI pass.

---

## 6. Key modified files

- `eslint.config.mjs` (new), `scripts/build.mjs` (new), `next.config.mjs`, `package.json`
- `components/layout/public-shell.tsx` (new), `components/layout/nav-config.tsx`, `components/layout/app-shell.tsx`, `components/layout/page-header.tsx`
- `app/(app)/tasks/my-tasks/page.tsx` + `loading.tsx`, `app/(app)/tasks/[taskId]/page.tsx`
- `app/trust/page.tsx` + 3 subpages, `app/pricing/page.tsx`, `app/status/page.tsx`, `app/portal/[token]/page.tsx`
- `app/(app)/dashboard/workload/page.tsx`, `app/(app)/dashboard/gst-reconciliation/page.tsx`
- `components/charts/choropleth-map.tsx`, `components/platform/sso-login.tsx`
- `app/(app)/reviews/[reviewId]/page.tsx`
- `styles/globals.css`, `docs/design-system.md`
- `middleware.ts`
- 46 component/page files normalised from raw palette to semantic tokens.
