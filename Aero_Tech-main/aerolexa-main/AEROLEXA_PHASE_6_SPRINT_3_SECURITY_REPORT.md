# AEROLEXA — PHASE 6, SPRINT 3 SECURITY REPORT

**Scope:** Engagement review, approval and workflow management
**Environment:** development, SQLite (`data/aerolexa.db`)
**Date:** 2026-11-25

> This report distinguishes **application-level tenant authorization** (enforced
> in code and partially unit-tested) from **database-level RLS** (not verified).

---

## 1. Authentication review

All review endpoints call `requireAuth()` from `lib/auth/guard.ts`, which reads
the session JWT and loads the user, workspace and active organization. Anonymous
requests receive `401 UNAUTHENTICATED` before any business logic runs.

No review route accepts an organization id, role or reviewer identity from the
browser as authorization evidence. The request body may name an
`assignedReviewerId`, but that is treated as an *assignment target* which is
separately validated (§5) — never as a grant of authority.

**Status:** PASS (by code inspection).

---

## 2. Organization-level authorization

`reviewInbox()` scopes every query by `ctx.organization.id` — the organization
resolved from the session, not from the request.

`requireEngagementRole()` resolves the engagement through
`loadEngagement()`, which filters on both `id` and `organizationId`. A record in
another firm is therefore **not found** (`404`), so the API never reveals
whether it exists (no 403 oracle).

**Status:** PASS (code inspection). Cross-tenant execution tests: not run.

---

## 3. Engagement-level authorization

Authorization uses the existing practice-role ladder through
`engagementPracticeRole()`:

1. explicit `EngagementMember` row,
2. legacy `ProjectMember` row,
3. firm-wide `OrganizationMember` role fallback.

Review actions assert a minimum practice role:

| Action | Minimum role |
| --- | --- |
| Create / submit / resubmit / withdraw / respond | `ASSISTANT` (and not `AUDITOR`) |
| Start review / comment / request changes / resolve comment | `REVIEWER` |
| Approve / reject / reassign / archive / reopen | `MANAGER` (and `canSignOff`) |

A firm-level `ADMIN` does not bypass engagement access: the fallback mapping
gives `ADMIN → MANAGER` practice role only when the caller is actually a member
of that firm, and the engagement must still belong to that firm.

**Status:** PASS (code inspection). No executed role-matrix integration test.

---

## 4. Separation-of-duties controls

`reviewPermissions(role, isSubmitter)` encodes the policy, and
`assertNotSelf()` enforces it at every reviewer action:

- A preparer **cannot** start a review, comment as reviewer, request changes,
  reject, approve, or resolve a comment on their own submission.
- `reassignReviewer` additionally refuses to assign a review to its own
  submitter.
- The rules apply to a `PARTNER` who submitted the work — role seniority does
  not override four-eyes.

Unit tests covering this pass (see testing report): 7 separation-of-duties
assertions, including "a preparer cannot approve their own work, even as a
partner" and "an internal auditor can never prepare, review or approve".

**Status:** PASS (unit-tested).

---

## 5. Self-approval prevention

Two independent layers:

1. **Permission matrix** — `canApprove` / `canStartReview` are `false` whenever
   `isSubmitter` is true.
2. **Runtime guard** — `approveReview`, `rejectReview`, `startReview`,
   `requestChanges`, `addReviewComment` and `resolveComment` all call
   `assertNotSelf()` before writing.

There is no configuration flag enabling self-approval. No such exception was
introduced.

**Status:** PASS.

---

## 6. Artifact ownership and version validation

### Typed artifact resolution

`resolveArtifact(organizationId, engagementId, artifactType, artifactId)` is the
only way an artifact id enters the workflow. It accepts four explicit types and
queries the concrete model with `{ id, organizationId, engagementId }`:

| Type | Model |
| --- | --- |
| `workingPaper` | `WorkingPaper` |
| `deliverable` | `EngagementDeliverableVersion` |
| `complianceFiling` | `ComplianceFilingRun` |
| `engagementChangeRequest` | `EngagementChangeRequest` |

Unknown types are rejected with `400`. There is no generic "any table, any id"
relationship.

### Version reference

Submission stores an immutable reference composed from the artifact's own
version data:

- working paper → `v{version}:{contentHash}`
- deliverable → `r{revision}:{variant}:{bodyHash}`
- filing run → `{stage}:{proofDigest}`
- change request → `{state}:{updatedAt}`

`approveReview` recomputes the reference and compares. A mismatch returns
`409 STALE_VERSION` ("must be resubmitted before it can be approved"). A deleted
or unreadable artifact is treated as stale, so an approval can never ride on a
version nobody can verify.

**Status:** PASS (by design and code inspection). Stale-version behaviour is
**not** covered by an executed integration test.

---

## 7. Cross-tenant test results

**Not executed.** No automated cross-tenant test was run in this environment
because the dev database's migration history is drifted and no seeded fixture
was available.

What *is* verified statically:

- every review query includes `organizationId` and `engagementId`;
- `loadEngagement` returns 404 for a foreign engagement;
- `reviewInbox` filters on `ctx.organization.id`;
- comments are always queried with `reviewRequestId` **and** `engagementId`.

**Status:** PARTIAL — enforcement present, execution unproven. This is a
verification gap, not a known vulnerability.

---

## 8. Review and comment access controls

- Viewing requires `ASSISTANT` standing on the engagement.
- Comment creation requires `REVIEWER` and non-submitter.
- Resolving requires `REVIEWER` and non-submitter — a preparer reply never
  closes an issue (`respondToComment` sets `resolutionMetadata.responseTo` only).
- Comments are never deleted and `originalText` / `originalCreatedAt` are
  preserved for edit history.
- Comment queries are always scoped by engagement and review request, so a
  guessed comment id from another engagement or firm returns 404.

**Status:** PASS (code inspection).

---

## 9. Approval integrity

Approval is refused unless **all** hold:

1. caller holds `MANAGER`+ and `canSignOff`;
2. caller is not the submitter;
3. status transition `REVIEW_IN_PROGRESS → APPROVED` is legal;
4. artifact version matches the submitted reference;
5. no unresolved `HIGH` severity comments.

The approval writes approver, timestamp, decision reason and version reference,
then appends a hash-chained ledger entry with
`assurance: "internal-workflow-approval"` to prevent the record being read as a
statutory attestation. Ledger entries are never updated or deleted; reopening
appends a new entry.

**Status:** PASS (code inspection); integration proof outstanding.

---

## 10. Notification access controls

Notifications are written to the existing `Notification` table keyed by the
recipient's `userId` only. They are deduplicated by review + event within a
24-hour window, contain no financial values, and are only sent to:

- the assigned reviewer (submitted / reassigned / resubmitted), or
- the submitter (comment, changes requested, approved, rejected), or
- the parent comment author (response).

Delivery failure is swallowed so it cannot fail or leak through the workflow
action. Email delivery for review events is **not implemented**.

**Status:** PARTIAL (in-app only).

---

## 11. PostgreSQL RLS verification status

**NOT VERIFIED.**

The development environment uses SQLite, which has no row-level security. No
PostgreSQL instance was available, so:

- RLS policies were not applied or exercised;
- no non-owner application role was tested;
- no database-level cross-tenant read/write test was performed.

The application-level scoping described in §2–§3 is the **enforced** boundary in
this build. This report does not claim RLS protection.

---

## 12. Known vulnerabilities and remediation priorities

| # | Issue | Severity | Priority |
| --- | --- | --- | --- |
| 1 | Cross-tenant behaviour unproven by executed tests | Medium (verification gap) | P1 — add integration tests on a seeded DB |
| 2 | Stale-version approval blocking unproven by executed test | Medium (verification gap) | P1 — integration test |
| 3 | Database-level RLS not verified | Medium (deployment risk on PostgreSQL) | P1 before production |
| 4 | Migrations not recorded in `_prisma_migrations` in dev (pre-existing drift) | Low (dev only) | P2 |
| 5 | Review notifications are in-app only | Low | P3 |
| 6 | `HIGH` severity is the only blocking comment severity; `MEDIUM` does not block | Low (policy choice) | P3 — confirm firm policy |

No new authentication, injection, secret-handling or deserialization issue was
identified in the code added by this sprint. All review writes go through Prisma
parameterised queries; no raw SQL is used by the new code.

---

## 13. Summary

- Application-level tenant and role authorization: **implemented and enforced in
  code**; partially unit-tested for the permission matrix and separation of
  duties.
- Separation of duties and self-approval prevention: **unit-tested and passing**.
- Artifact typing and version integrity: **implemented**; integration proof
  outstanding.
- PostgreSQL RLS: **NOT VERIFIED**.
- Overall Sprint 3 security posture: **PARTIAL**.

---

## Addendum — verification after the build repair

**Email notification path.** Review events now enqueue through the existing
durable `MailOutbox` (`enqueueMail`) instead of sending inline. The row stores
the rendered text, so a retry sends exactly what was approved, and an SMTP
failure cannot fail or roll back a workflow action. Notification content remains
limited to the artifact label and the action — no client financial figures.

**Backfilled schema (not Sprint 3 code).** The migration sets were missing
`CREATE TABLE` for `Client`, `SubscriptionTransition` and `UsageMetric`. Additive
backfill migrations were added to `prisma/migrations`,
`prisma/migrations-sqlite` and `prisma/migrations-postgres`; the schema-drift
gate now passes. No existing table or column was altered.

**Portability coverage.** `ReviewRequest` and `ReviewComment` are now exported in
the subject-access bundle (requests the subject submitted; comments the subject
authored). `Client` is documented as deliberately not exported: it is the firm's
client-master data about third-party entities, not the staff member's personal
data.

**Executed security checks.**

| Check | Result |
| --- | --- |
| Cross-tenant review lookup | DB test: another firm receives **404**, never 403 or data |
| Stale-version approval | DB test: editing the working paper after submission makes approval fail with **409 `STALE_VERSION`** |
| Separation of duties | Policy tests: submitter cannot review/approve own submission |
| Ledger integrity | DB test asserts review actions appear in the hash-chained `EngagementChangeLog` |
| Middleware coverage | `/reviews` and `/reviews/[reviewId]` are now protected prefixes (gate passes) |

**Still NOT VERIFIED:** PostgreSQL row-level security. The environment is SQLite,
where RLS does not exist; application-level tenant scoping is the enforced
boundary.
