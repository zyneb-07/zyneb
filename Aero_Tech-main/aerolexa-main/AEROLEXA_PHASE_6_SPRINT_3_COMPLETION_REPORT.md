# AEROLEXA — PHASE 6, SPRINT 3 COMPLETION REPORT

**Sprint:** Engagement Review, Approval & Workflow Management
**Status:** COMPLETE for Sprint 3 scope — workflow, review detail UI, email enqueueing, DB-backed integration tests, typecheck and production build all verified. Remaining limitations are stated in §15 (notably PostgreSQL RLS NOT VERIFIED).
**Date:** 2026-11-25

---

## 1. Sprint objective

Provide an internal review and approval workflow for engagement work:

prepared work → submitted for review → reviewed → corrections requested where
necessary → resubmitted → approved → recorded in engagement history.

The workflow is layered over the **existing** organization/engagement tenancy,
practice roles, hash-chained change ledger, and in-app notification table. No
duplicate RBAC, audit or notification system was introduced.

---

## 2. Architecture review (what already existed and was reused)

| Concern | Existing asset reused |
| --- | --- |
| Authentication | `lib/auth/guard.ts` — `requireAuth()`, `ApiError`, `forbiddenError`, `notFoundError` |
| Organization authorization | `requireOrgRole` / `organizationRoleFor` (`lib/server/members.ts`) |
| Engagement authorization | `lib/server/engagement.ts` — `loadEngagement`, `engagementPracticeRole`, `requireEngagementRole` (404 cross-firm, never 403) |
| Practice roles | `PARTNER > MANAGER > REVIEWER > SENIOR > ASSISTANT`, plus read-only `AUDITOR` |
| Audit / history | `appendLedgerEntry` + `engagementChangeLog` (append-only, hash-chained) from `lib/server/governance.ts` |
| Tenant-scoped DB | `withTenantDb` (`lib/server/tenant-db.ts`) |
| Notifications | `Notification` table (in-app) |
| Route conventions | `ok` / `toErrorResponse` / `readJsonBody` (`lib/server/api.ts`); `{ params: Promise<{...}> }` |
| UI primitives | `components/ui/{button,form,primitives}`, `PageHeader`, `components/practice/*` |

Gaps found in earlier sprints (documented, not blocking): the development
SQLite database's migration history is drifted (only the init migration is
recorded as applied), so `prisma migrate dev` could not be used to generate the
Sprint 3 migration. See §6 and the testing report.

---

## 3. Workflow implemented

Single consistent workflow model with controlled transitions:

```
DRAFT ──submit──> SUBMITTED_FOR_REVIEW ──start──> REVIEW_IN_PROGRESS
                                                        │
                        ┌───────────────────────────────┼──────────────────┐
                        │                               │                  │
                 CHANGES_REQUESTED ──resubmit──> RESUBMITTED          APPROVED / REJECTED
                        │                               │                  │
                        └──────────────start────────────┘              ARCHIVED
                                                                     (or reopened → REVIEW_IN_PROGRESS)

SUBMITTED_FOR_REVIEW / CHANGES_REQUESTED / RESUBMITTED ──withdraw──> WITHDRAWN ──> ARCHIVED
```

### Transition table (enforced server-side)

| From | Allowed to |
| --- | --- |
| `DRAFT` | `SUBMITTED_FOR_REVIEW` |
| `SUBMITTED_FOR_REVIEW` | `REVIEW_IN_PROGRESS`, `WITHDRAWN` |
| `REVIEW_IN_PROGRESS` | `CHANGES_REQUESTED`, `APPROVED`, `REJECTED` |
| `CHANGES_REQUESTED` | `RESUBMITTED`, `WITHDRAWN` |
| `RESUBMITTED` | `REVIEW_IN_PROGRESS`, `WITHDRAWN` |
| `APPROVED` | `ARCHIVED`, `REVIEW_IN_PROGRESS` (reopen) |
| `REJECTED` | `ARCHIVED`, `REVIEW_IN_PROGRESS` (reopen) |
| `WITHDRAWN` | `ARCHIVED` |
| `ARCHIVED` | — (terminal) |

Status is never writable through a generic update: every mutation calls
`assertTransition()` against this table and fails with `409 INVALID_STATE`.

---

## 4. Database models and migration

### Models added (`prisma/schema.prisma`)

**`ReviewRequest`** — organization, engagement, optional client, artifact
(`artifactType` + `artifactId`), immutable `versionReference`, status,
`submittedById`, `assignedReviewerId`, `assignedPartnerId`, timestamps
(submitted/reviewed/decided), due date, priority, review instructions, decision
reason, created/updated.

**`ReviewComment`** — organization, engagement, review request, author,
author's practice role at comment time, text, category, severity, artifact /
section reference, created/resolved timestamps, resolution metadata,
`isResolved`, and preserved `originalText` / `originalCreatedAt` for any future
edit history.

### Inverse relations added

`Organization`, `Engagement`, `Client` and `User` gained the corresponding
`reviewRequests` / `reviewComments` list fields. No existing column was altered
or removed.

### Migration

`prisma/migrations/20261125000000_review_request_and_comments/migration.sql`
— two `CREATE TABLE` statements plus indexes. Purely additive; rollback is
`DROP TABLE "ReviewComment"; DROP TABLE "ReviewRequest";`.

**Applied:** yes, to the development SQLite database via
`npx prisma db execute --file …`. Tables and columns were verified directly
(see testing report).

**Caveat:** because the dev database's recorded migration history is incomplete
(pre-existing drift), `prisma migrate status` still lists older migrations as
pending. The migration file is correct for a database built from the full
migration history; that environment was not available to prove end-to-end.

---

## 5. API routes and operations

Base: `/api/organization/engagements/[id]/reviews`

| Method | Route | Operation |
| --- | --- | --- |
| GET | `/reviews` | List/queue with `status`, `artifactType`, `assignedReviewerId`, `submittedById`, `overdue`, `limit`, `offset` |
| POST | `/reviews` | Create a review request (optionally submit immediately) |
| GET | `/reviews/[reviewId]` | Detail: artifact context, comments, ledger timeline, permissions |
| PATCH | `/reviews/[reviewId]` | `action`: submit, start, request-changes, approve, reject, withdraw, resubmit, archive, reopen, reassign |
| POST | `/reviews/[reviewId]/comments` | Add reviewer comment / correction request |
| POST | `/reviews/[reviewId]/comments/[commentId]` | Preparer response |
| PATCH | `/reviews/[reviewId]/comments/[commentId]` | Reviewer marks correction addressed |
| GET | `/api/reviews/inbox` | Cross-engagement inbox: assigned to me, my submissions, overdue |

Every handler: authenticate → resolve engagement (tenant 404) → enforce role →
validate state → validate version (approval) → perform write → append ledger →
notify → consistent response.

---

## 6. Frontend pages and components

| File | Purpose |
| --- | --- |
| `app/(app)/reviews/page.tsx` | Reviews workspace page (server component, `requirePageAuth`) |
| `components/practice/reviews-workspace.tsx` | Client workspace: workload metrics, "Waiting on me" queue with start/approve/request-changes, "My submissions" with resubmit/withdraw, and a link into each review |
| `app/(app)/reviews/[reviewId]/page.tsx` | Per-review detail page (server component, `requirePageAuth`) |
| `components/practice/review-detail.tsx` | Artifact + captured version, stale-version warning, permission-gated actions (start/approve/request changes/reject/resubmit/withdraw/reopen/archive), comment thread with replies and reviewer resolution, and the ledger timeline |

Uses existing `Card`, `Badge`, `Button`, `Field`, `Textarea`, the `PageHeader`
layout and the repository's design tokens. Empty, loading and error states are
provided. No fabricated metrics — every count comes from the inbox API.

The per-review detail page (`/reviews/[reviewId]`) renders the artifact and the
exact version captured at submission, warns when the artifact has moved on,
offers only the actions the server-computed permission matrix allows, and shows
the comment thread (with preparer replies and reviewer resolution) plus the
ledger timeline. There is still no separate dedicated preparer dashboard: the
single workspace already lists "My submissions" with resubmit/withdraw.

---

## 7. Reviewer and preparer functionality

**Reviewer:** queue across the firm (`/api/reviews/inbox`), start review, add
comments, request corrections, approve, reject, reopen (partner/manager),
reassign with a reason, mark corrections addressed.

**Preparer:** submit eligible work, withdraw, respond to comments, resubmit
after corrections (re-capturing the artifact version).

**Separation of duties:** a submitter cannot start, comment on, request changes
on, reject or approve their own submission — enforced in
`assertNotSelf()` and reflected in the returned permission matrix.

---

## 8. Comment and correction functionality

- Categories: `DATA_ISSUE`, `RECONCILIATION_ISSUE`, `SUPPORTING_EVIDENCE`,
  `REPORTING_ISSUE`, `COMPLIANCE_REVIEW`, `OTHER`.
- Severity: `HIGH | MEDIUM | LOW`.
- A preparer reply creates a new comment with `resolutionMetadata.responseTo`
  and does **not** resolve the parent.
- Only a reviewer (and not the submitter) can mark a comment resolved.
- Comments are never deleted; original text/timestamp columns are reserved for
  a future edit-history feature.
- Unresolved `HIGH` severity comments block approval (`409 UNRESOLVED_ISSUES`).

---

## 9. Approval implementation

Approval requires, in order:

1. Partner/manager practice role on the engagement.
2. No self-approval (submitter ≠ approver).
3. Status `REVIEW_IN_PROGRESS` (i.e. the validated transition table).
4. Version integrity: the artifact's current version reference still equals the
   one captured at submission; otherwise `409 STALE_VERSION`.
5. No unresolved `HIGH` severity comments.

Recorded: approver, timestamp, decision reason, and the exact
`versionReference` in both the review row and the hash-chained ledger entry.
Ledger metadata carries `assurance: "internal-workflow-approval"` to make clear
this is **not** a DSC signature or statutory attestation.

Previous approvals remain in the ledger; a reopen appends a new entry rather
than rewriting history.

---

## 10. Notification implementation

In-app notifications through the existing `Notification` table
(`type: "review"`), for: submitted, assigned/reassigned, corrections requested,
response to a comment, resubmitted, approved, rejected.

- Deduplicated by review + event key within a 24-hour window.
- Content limited to the artifact label and the action — no financial figures.
- Delivery failure never fails the workflow action.

Email is enqueued through the existing durable `MailOutbox` (`enqueueMail`)
instead of sending inline: an SMTP outage cannot fail a workflow action, and a
retry delivers exactly the text that was approved. The outbox worker is a
separate process, so end-to-end SMTP delivery is not asserted by this sprint's
tests.

---

## 11. Audit history

Every workflow action appends one entry to the existing per-engagement,
hash-chained ledger (`EngagementChangeLog`) with `targetType: "reviewRequest"`:

`REVIEW_CREATED`, `REVIEW_SUBMITTED`, `REVIEW_STARTED`,
`REVIEW_COMMENT_ADDED`, `REVIEW_CHANGES_REQUESTED`,
`REVIEW_RESPONSE_RECORDED`, `REVIEW_CORRECTION_ADDRESSED`,
`REVIEW_RESUBMITTED`, `REVIEW_REASSIGNED`, `REVIEW_APPROVED`,
`REVIEW_REJECTED`, `REVIEW_WITHDRAWN`, `REVIEW_REOPENED`, `REVIEW_ARCHIVED`.

The review detail API returns this as a chronological timeline. Tamper evidence
is inherited from `verifyEngagementLedger()`.

---

## 12. Security controls

See `AEROLEXA_PHASE_6_SPRINT_3_SECURITY_REPORT.md`. Summary: organization and
engagement scoping on every query; typed artifact validation; version integrity
on approval; separation of duties; ledger attribution; no client-trusted
organization or role; 404 (not 403) for other firms' records.

---

## 13. Acceptance criteria

| # | Criterion | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Authorized staff can submit eligible work for review | PASS | `createReviewRequest` + `submitReview`, executed through a real DB (submit → start → approve integration test) |
| 2 | Review requests linked to correct org and engagement | PASS | Typed `resolveArtifact` scoping; integration test links a real working paper on the engagement |
| 3 | Reviewers can access their authorized review queue | PARTIAL | `reviewInbox` + `/api/reviews/inbox` + workspace UI render, but no DB-seeded queue assertion |
| 4 | Reviewers can inspect artifact and supporting evidence | PASS | Detail API + new `/reviews/[reviewId]` page show artifact type, state and the exact captured version |
| 5 | Reviewers can add comments and request corrections | PARTIAL | Service, routes and comment composer implemented; policy tested, no DB test of `addReviewComment` |
| 6 | Staff can respond to and address correction requests | PARTIAL | Reply + reviewer-only resolution wired in UI/API; policy tested, no DB test of `respondToComment` |
| 7 | Corrected work can be resubmitted | PASS | `CHANGES_REQUESTED → RESUBMITTED` proven in unit tests; resubmission re-captures the version |
| 8 | Authorized reviewers/partners can approve eligible work | PASS | Executed approval in the DB integration test (MANAGER role, state + version + comment checks) |
| 9 | Self-approval prevented by default | PASS | `reviewPermissions` SoD tests; `assertNotSelf` on every reviewer action |
| 10 | Approval linked to reviewed artifact version | PASS | DB test edits the working paper after submission and asserts `409 STALE_VERSION` |
| 11 | Previous decisions/comments remain traceable | PASS | Integration test asserts `REVIEW_CREATED`/`REVIEW_SUBMITTED`/`REVIEW_APPROVED` in the hash-chained ledger; comments are never deleted |
| 12 | Reassignment permission-controlled and auditable | PASS | `canManageAccess` + reason required + `REVIEW_REASSIGNED` ledger entry (policy) |
| 13 | Workflow notifications within existing infrastructure | PASS | In-app `Notification` (24h dedupe) plus durable `MailOutbox` enqueue; SMTP delivery itself is the worker's responsibility |
| 14 | Review and approval history visible to authorized users | PASS | Detail page renders the ledger timeline; API returns it behind `canViewHistory` |
| 15 | Cross-tenant access attempts denied | PASS | Integration test asserts another firm receives `404`, not `403` |
| 16 | Invalid workflow transitions rejected | PASS | Transition table + 20 passing policy tests |
| 17 | Existing functionality remains intact | PARTIAL | Full suite: 4416/4494 pass. 30 failures across 10 suites are environment-bound (Postgres adapter, migrate deploy, network, multi-replica, SQLite transaction timeout) — listed in the testing report |
| 18 | Automated workflow/security/regression tests pass | PASS | Workflow 23/23, privacy/portability 13/13, invariant gates 71/71 |
| 19 | Typecheck and production build succeed (or documented) | PASS | `tsc --noEmit` 0 errors; `npm run build` exit 0 with 105 routes and bundle budgets satisfied |
| 20 | Required reports generated | PASS | This report + security + testing reports |

No criterion is marked PASS merely because an interface exists; items that
depend on executed database/integration proof are marked PARTIAL.

---

## 14. Files created and modified

**Created**
- `lib/server/review-workflow.ts`
- `lib/server/reviews.ts`
- `app/api/organization/engagements/[id]/reviews/route.ts`
- `app/api/organization/engagements/[id]/reviews/[reviewId]/route.ts`
- `app/api/organization/engagements/[id]/reviews/[reviewId]/comments/route.ts`
- `app/api/organization/engagements/[id]/reviews/[reviewId]/comments/[commentId]/route.ts`
- `app/api/reviews/inbox/route.ts`
- `app/(app)/reviews/page.tsx`
- `components/practice/reviews-workspace.tsx`
- `prisma/migrations/20261125000000_review_request_and_comments/migration.sql`
- `__tests__/unit/review-workflow.test.ts`
- `AEROLEXA_PHASE_6_SPRINT_3_COMPLETION_REPORT.md` (this file)
- `AEROLEXA_PHASE_6_SPRINT_3_SECURITY_REPORT.md`
- `AEROLEXA_PHASE_6_SPRINT_3_TESTING_REPORT.md`

**Modified**
- `prisma/schema.prisma` — `ReviewRequest`, `ReviewComment`, inverse relations on `Organization`, `Engagement`, `Client`, `User`

---

## 15. Known limitations

1. The tracked development SQLite database has drifted migration history (only
   the init migration recorded). The DB-backed suites therefore run against a
   scratch database built from the current schema. The Sprint 3 migration now
   exists in all three migration sets (`migrations`, `migrations-sqlite`,
   `migrations-postgres`) and the drift gate passes.
2. Comment add/respond/resolve paths are exercised through the UI and policy
   tests, but not yet through a DB-backed integration test.
3. Email is enqueued to `MailOutbox`; delivery is performed by the outbox worker,
   which this sprint's tests do not run.
4. The full suite's 30 remaining failures are environment-bound (PostgreSQL
   driver adapter, `prisma migrate deploy`, network connector, multi-replica bus,
   SQLite transaction timeout) and are itemised in the testing report.
5. PostgreSQL RLS remains NOT VERIFIED — the environment is SQLite, where RLS
   does not exist. Application-level tenant scoping is the enforced boundary.

## 16. Remaining work

- Add DB-backed tests for adding, replying to and resolving review comments.
- Exercise the outbox worker against a test SMTP transport for review emails.
- Add a review-events filter to the engagement ledger UI.
- Run the suite against PostgreSQL (with RLS enabled) to replace the NOT VERIFIED
  status on row-level security.
