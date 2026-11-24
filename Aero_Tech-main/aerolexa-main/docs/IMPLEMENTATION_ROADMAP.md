# Implementation Roadmap — Ledgerly / Aerolexa

## Overview
This roadmap translates every recorded drawback (P1‑P8, M1‑M3, T1‑T4, G1‑G3) into concrete delivery phases. Work is grouped by **Product**, **Market**, **Technical**, and **Go‑to‑Market** streams. Each phase has a clear exit criterion so the program can move to the next only when the previous is validated.

---
## Phase 0 – Market Validation (Weeks 1‑4)
| Goal | Activities | Exit Criteria |
|---|---|---|
| Verify that Indian CA firms / SME finance heads need RLS‑enforced isolation + audit receipts. | • Conduct 5‑8 discovery interviews (guide in `drawbacks-and-roadmap/phase0-interview-guide.md`).<br>• Onboard 2‑3 pilot firms, give Docker‑compose sandbox (Mailpit + worker).<br>• Run `npm run tenancy-audit --strict` and `npm run drill:backup`.<br>• Distribute Van Westendorp price‑sensitivity survey (questionnaire in `phase0-survey-van-westendorp.md`). | ≥ 4 interviewees rate “RLS isolation + audit receipt” pain ≥ 4/5 **AND** ≥ 2 pilots report ≥ 3 hrs/week saved **AND** ≥ 60 % of survey respondents fall inside the acceptable price band (e.g., ₹1 200‑₹2 500 / month). |
| Deliverables | `DRAWBACK_TRACKER.md`, `pilot-results.json`, `interview-notes.md`, `survey-results.json`. | All three criteria met. |

*If exit criteria are **not** met, the team holds a debrief, captures the main objections, and either re‑runs a smaller interview set or pivots the value proposition before proceeding.*

---
## Phase 1 – Core Compliance Add‑Ons (Weeks 5‑12)
| Deliverable | Key Tasks | Owner | Acceptance |
|---|---|---|---|
| **P1 – GST Return JSON Generator** | • Create `lib/server/gst-return-generator.ts`.<br>• Add `POST /api/gst/return` route.<br>• Extend Prisma view `gst_return_view`.<br>• Write unit test for JSON shape. | Backend team | `curl` returns valid GSTR‑1/3B JSON matching zod schema. |
| **P2 – Bank‑Statement Auto‑Match** | • Implement `lib/server/bank-match.ts` with per‑bank parsers.<br>• Add `POST /api/bank/match` endpoint.<br>• Write integration test with sample HDFC CSV. | Backend team | Endpoint returns matched/in‑matched array; ≥ 80 % match rate on test data. |
| **P3 – DSC‑Embedded PDF Signing** | • Add stub `lib/server/dsc-signer.ts`.<br>• Expose `POST /api/dsc/sign`.<br>• Add test that returns mock signed PDF + metadata. | Backend team | JSON contains `signedPdfBase64` and `metadata.signatureHash`. |
| **P4 – Inter‑Company Consolidation** | • Build `lib/server/consolidation.ts`.<br>• Expose `POST /api/consolidate`.<br>• Simple test with two workspaces. | Backend team | JSON aggregates totals across workspace IDs. |
| **P5 – Role‑Based Sign‑Off Workflow** | • Implement state‑machine `lib/server/signoff-workflow.ts`.<br>• Add `POST /api/signoff/transition` with role checks.<br>• End‑to‑end test that enforces ordered transitions. | Backend team | Out‑of‑order transition returns 403; ordered sequence persists sign‑off. |
| **P6 – Customisable CoA Hierarchy** | • Add `parentId` self‑relation to `ChartOfAccounts`.<br>• Recursive resolver, `GET /api/coa/tree`.<br>• Test with sample tree. | Backend team | Endpoint returns nested JSON tree. |
| **P7 – PDF Audit‑Trail Export** | • Create `lib/server/audit-export.ts`.<br>• Add `GET /api/audit/export`.<br>• Generate PDF with `pdfkit` summarising change‑log entries. | Backend team | PDF contains engagement ID, date range, event list. |
| **P8 – Multi‑Currency Support** | • Add `currency` field to Invoice, Project, etc.<br>• Implement `GET /api/currency/rates` (mocked).<br>• Conversion endpoint `POST /api/invoice/convert`. | Backend team | Rate endpoint returns numeric rate; conversion uses latest rate. |

*All Phase 1 items are independent; the team may parallelise work. A shared “code‑freeze” window occurs after week 12 to prepare for integration testing.*

---
## Phase 2 – Technical Debt & Ops Hardening (Weeks 13‑20)
| Deliverable | Tasks | Owner | Acceptance |
|---|---|---|---|
| **T1 – OOM Fix** | • Set `NODE_OPTIONS=--max-old-space-size=3072` in all test‑related scripts.<br>• Verify `npm run test` completes without memory crash.<br>• Add monitoring alert in CI. | DevOps | Test suite runs to completion on a 3 GiB runner. |
| **T2 – CI/CD Pipeline** | • Create `.github/workflows/ci-deploy.yml` that runs lint → test → build → docker build → helm lint → helm upgrade (dry‑run).<br>• Add step to run `npm run tenancy-audit --strict`. | CI team | Pipeline green on `main` push; final job shows `helm status` dry‑run successful. |
| **T3 – Helm Chart & Ansible Role** | • Scaffold `charts/ledgerly/`.<br>• Add `values.yaml` with defaults for `MAIL_TRANSPORT=smtp`, `AUTH_REQUIRE_EMAIL_VERIFY=true`, `RLS_ENABLED=true`.<br>• Create `ansible/ledgerly.yml` that runs `docker-compose up -d`. | Platform team | `helm install ledgerly charts/ledgerly --dry-run --debug` exits 0; ansible playbook brings up containers. |
| **T4 – Onboarding Guide** | • Write `docs/ONBOARDING.md` with prerequisite list, `docker-compose up`, `npm run db:migrate`, `npm run dev`.<br>• Add short video links (Loom). | Docs lead | New teammate can get `http://localhost:3000` running after following the doc. |

---
## Phase 3 – Go‑to‑Market (Weeks 21‑24)
| Deliverable | Tasks | Owner | Acceptance |
|---|---|---|---|
| **G1 – Tiered Pricing Page** | • Create `data/pricing.ts` with feature‑matrix.<br>• Add `app/pricing/page.tsx` (Next.js 15 App Router).<br>• Wire “Start Free Trial” → Stripe test checkout (amount ₹0). | Marketing / Front‑end | Page renders; checkout session created with `amount=0`. |
| **G2 – Case‑Study Template + First Case** | • Write `docs/case-study-template.md`.<br>• Fill `drawbacks-and-roadmap/case-study-xyz.md` with hypothetical outcomes for “XYZ Chartered Accountants”. | Marketing | markdown renders on GitHub; contains ≥ 3 quantified results (e.g., “saved 12 hrs/week”). |
| **G3 – Stripe Mock** | • Spin up `stripe-mock/server.ts`.<br>• Implement `POST /create-checkout-session` that returns a test URL.<br>• Add webhook handler that returns `200` without side‑effects. | DevOps | Mock server runs; developer can test checkout flow locally without live charges. |

---
## Phase 4 – Polish & Scale (Weeks 25‑30)
| Objective | Actions |
|---|---|
| **Security Hardening** | • Clean CSP directives (remove `unsafe-inline`).<br>• Run `npm run verify:csp` and fix any violations.<br>• Ensure all new RLS policies are added for any new tables (pre‑commit hook). |
| **Performance** | • Profile worker memory usage; adjust `max-old-space-size` if needed.<br>• Add query‑level caching for frequently‑read GST aggregates. |
| **Observability** | • Integrate simple request‑id tracing (middleware adds `X-Request-Id`).<br>• Emit structured logs to stdout (JSON) for Loki/Papertrail ingestion. |
| **Release** | • Tag `v0.7.0` after all Phase 3 exit criteria met.<br>• Publish Helm chart to internal repo.<br>• Announce pilot results and pricing page to early‑access list. |

---
## Cross‑Cutting Notes
- **Feature toggles** use environment variables (`RLS_ENABLED`, `AUTH_REQUIRE_EMAIL_VERIFY`, `SCHEDULER_ENABLED`) so old behaviour can be kept while new code lands.
- **Branch strategy**: all new work lands on feature branches named after the drawback (e.g., `feature/p1-gst-return`). Pull requests must pass `npm run typecheck`, `npm run lint`, and the relevant test subset.
- **Rollback plan**: each new API route is versioned (`/api/.../v1`) and behind a feature flag; if a regression is found, the flag can be flipped off without affecting `v0` users.

---
*Roadmap owned by the Product Lead; weekly stand‑up reviews of exit criteria. Completion of Phase 0 is the gate to Phase 1, and so on.*

---
*End of IMPLEMENTATION_ROADMAP.md*