# AEROLEXA — PHASE 6 IMPLEMENTATION PLAN

## CA Firm Control Centre — Sprint-by-Sprint Implementation Roadmap

### Executive Overview
This implementation plan breaks down Phase 6 (CA Firm Control Centre) into sprints with clear deliverables, dependencies, and acceptance criteria. All prerequisites (Phases 0-5 + RLS configuration) are verified complete.

**Sprint Framework:** 2-week sprints, 6 sprints total
**Base Start Date:** November 24, 2026 (today)
**Phase 6 Completion Target:** January 2027 (after 6 sprints + 1 buffer)

---

## Sprint 0 — Foundation and Setup
**Duration:** 2 weeks (Nov 24 – Dec 7, 2026)
**Goal:** Set up Phase 6 infrastructure, database migrations, and foundational models

**Deliverables:**
1. Prisma schema enhancements for all Phase 6 models
   - `Client.gstins: [String]` (array expansion from single gstin)
   - `Client.constitution: enum`
   - `Client.financialYear: string`
   - `Client.status: enum [ACTIVE, INACTIVE, ARCHIVED]`
   - `Staff.firmId: references(Firm)` 
   - `Staff.role: enum [OWNER, EDITOR, VIEWER, PARTNER]`
   - `Engagement.staffId: references(Staff)`
   - `Engagement.role: enum [OWNER, EDITOR, VIEWER]`
   - `Engagement.status: enum [ACTIVE, IN_REVIEW, REVIEWED, SIGNED_OFF, ISSUED, COMPLETED]`
   - `Engagement.activityLog: Json`
   - `Engagement.dscMetadata: Json`
   - `Task` model (new)
   - `Task.engagementId: references(Engagement)`
   - `Task.assigneeId: references(Staff)`
   - `Task.priority: enum [LOW, MEDIUM, HIGH, URGENT]`
   - `Task.status: enum [TODO, IN_PROGRESS, REVIEW, COMPLETED]`
   - `Task.title: string`
   - `Task.dueDate: DateTime`
   - `Task.completedAt: DateTime`
   - `Task.activityLog: Json`
   - `ApprovalQueue` model (new)
   - `QueueItemType: ENGAGEMENT/TASK/FLING`
   - `QueueItemId: references(Engagement/Task/Filing)`
   - `Queue.priority: enum [LOW, MEDIUM, HIGH, URGENT]`
   - `Queue.status: enum [PENDING, APPROVED, REJECTED, DEFERRED]`
   - `Queue.assigneeId: references(Staff)`
   - `Queue.slaDeadline: DateTime`
   - `ActivityLog` model (enhancement)
   - `Notification` model (new)
   - `Partner` model or `Staff` role extension
   
2. Database migrations generated and applied (SQLite dev, PostgreSQL production prep)
3. TypeScript types generated from new Prisma schemas
4. `npm run typecheck` passes with all new types
5. Environment variables documented (new vars needed for Phase 6)
6. Feature flag infrastructure: `PHASE_6_ENABLED=false` by default, can be toggled

**Dependencies:**
- ✅ All Phase 0-5 verified complete
- ✅ `RLS_ENABLED=true` in `.env`
- ✅ Tenancy audit clean (153 files, 0 unwrapped)
- ✅ `npm run typecheck` passes
- ✅ `npm run lint` passes

**Exit Criteria:**
- All Prisma schemas enhanced and migrated
- TypeScript types generated and passing
- All new environment variables documented
- Feature flag `PHASE_6_ENABLED=false` operational

**Sprint Review:**
- Schema migration review (lead architect)
- Typecheck verification (CI)
- Env var documentation sign-off (product lead)

---

## Sprint 1 — Client Management and GSTIN
**Duration:** 2 weeks (Dec 8 – Dec 21, 2026)
**Goal:** Implement client management with multiple GSTINs, constitution, FY tracking

**Deliverables:**
1. Prisma migration for `Client` model enhancement (gstins, constitution, financialYear, status)
2. API routes:
   - `POST /api/clients` — Create client with multiple GSTINs, constitution, FY, status
   - `GET /api/clients` — List clients with GSTIN filtering
   - `GET /api/clients/:id` — Get client with GSTINs
   - `PATCH /api/clients/:id` — Update client constitution/FY/status
   - `POST /api/clients/bulk-import` — CSV import with GSTIN validation
3. GSTIN format validation middleware (15-char alpha-numeric, Indian format)
4. Client UI components:
   - Client creation form with dynamic GSTIN inputs
   - Client edit form with all fields
   - GSTIN format validation UI
   - Client search/filter by GSTIN
   - Bulk import CSV upload
5. Role-based access middleware:
   - `requireOrganizationRole(ctx, orgId, ['OWNER', 'EDITOR'])` for client CRUD
   - `requireAuth` for all client routes

**Test Deliverables:**
- `POST /api/clients` — 201 creates with GSTINs; 400 for invalid GSTIN (14/16-char rejected)
- `GET /api/clients` — 200 with GSTIN filtering
- `POST /api/clients/bulk-import` — 207 partial success; validates every row
- Client UI: GSTIN format validation
- Role-based access: OWNER/EDITOR/VIEWER permissions correct
- Unauthenticated access — 401 response

**Dependencies:**
- Sprint 0 complete (schemas migrated, types generated)
- ✅ `RLS_ENABLED=true` + tenancy audit clean (already verified)
- ✅ `withTenantContext()` present in all tenant files (already verified)

**Exit Criteria:**
- All API routes functional with GSTIN validation
- Client UI functional across all browsers (Chrome/Firefox/Edge)
- GSTIN format validation: rejects 14-char and 16-char, accepts 15-char
- Bulk CSV import validates every row (name, GSTIN, constitution, FY)
- Role-based access correct for all client operations
- `npm run typecheck` passes
- `npm run lint` passes

**Sprint Review:**
- API route testing (QA)
- UI cross-browser testing (lead developer)
- GSTIN validation logic review (security reviewer)
- CSV import edge cases (product owner)

---

## Sprint 2 — Engagement Management and Staff Roles
**Duration:** 2 weeks (Dec 22 – Jan 4, 2027)
**Goal:** Implement engagement creation with staff assignment, per-engagement roles, state machine

**Deliverables:**
1. Prisma migration for `Engagement` model enhancement:
   - `staffId: references(Staff)` — assigned staff member
   - `role: enum [OWNER, EDITOR, VIEWER]` — per-engagement role
   - `status: enum [ACTIVE, IN_REVIEW, REVIEWED, SIGNED_OFF, ISSUED, COMPLETED]`
   - `activityLog: Json` — audit trail of state changes
   - `dscMetadata: Json` — DSC signing metadata
2. API routes:
   - `POST /api/engagements` — Create engagement with staff assignment and role
   - `GET /api/engagements` — List engagements with filters
   - `GET /api/engagements/:id` — Get engagement with full details
   - `PATCH /api/engagements/:id` — Update engagement state/assignment with DSC metadata
   - `POST /api/engagements/:id/tasks` — Create task within engagement
   - `GET /api/engagements/:id/activity-log` — Audit trail
3. Engagement state machine:
   - D→IN_REVIEW→REVIEWED→SIGNED_OFF→ISSUED→COMPLETED
   - DSC metadata capture at each transition (certifier, certifye, timestamp, cert serial)
   - State transition validation (invalid sequences rejected)
   - Reviewer assignment per state (who can review at each stage)
4. Per-engagement role system:
   - `requireEngagementRole(engagementId, ['OWNER', 'EDITOR', 'VIEWER'])` middleware
   - Only assigned staff can modify engagement
   - Firm-level role override: EDITOR at firm level can be VIEWER on specific engagement

**Test Deliverables:**
- `POST /api/engagements` — 201 creates with staff assignment; 400 for invalid role
- `PATCH /api/engagements/:id` — 200 state transition with DSC metadata; 403 unauthorized; 400 invalid sequence
- `POST /api/engagements/:id/tasks` — 201 creates task; 403 if not assigned staff
- `GET /api/engagements/:id/activity-log` — 200 returns audit trail
- State machine: valid sequence only; invalid transitions rejected with specific error
- DSC metadata: certifier, certifye, timestamp, cert serial all present at each transition
- Role-based access: OWNER/EDITOR/VIEWER permissions correct
- Unauthenticated access — 401 response

**Dependencies:**
- Sprint 1 complete (client management API + UI)
- ✅ `RLS_ENABLED=true` + tenancy audit clean (already verified)
- ✅ `withTenantContext()` present in all tenant files (already verified)

**Exit Criteria:**
- All engagement API routes functional
- State machine fully functional with DSC metadata capture
- Per-engagement role system working (EDITOR can be VIEWER on specific engagement)
- All role-based access correct
- `npm run typecheck` passes
- `npm run lint` passes

**Sprint Review:**
- State machine testing (QA)
- DSC metadata capture review (security reviewer)
- Per-engagement role logic (product owner)
- Activity log verification (compliance lead)

---

## Sprint 3 — Task Assignment and Reviewer Workflows
**Duration:** 2 weeks (Jan 5 – Jan 18, 2027)
**Goal:** Implement task management within engagements and enhanced reviewer workflows

**Deliverables:**
1. Prisma migration for `Task` model (new):
   - `engagementId: references(Engagement)` — engagement association
   - `assigneeId: references(Staff)` — assigned staff member
   - `priority: enum [LOW, MEDIUM, HIGH, URGENT]`
   - `status: enum [TODO, IN_PROGRESS, REVIEW, COMPLETED]`
   - `title: string` — task description
   - `dueDate: DateTime` — due date
   - `completedAt: DateTime` — completion timestamp
   - `activityLog: Json` — assignment/status change history
2. API routes:
   - `POST /api/tasks` — Create task within engagement with assignee, priority, due date
   - `GET /api/tasks` — List tasks with filters (engagement, assignee, priority, status)
   - `GET /api/tasks/:id` — Get task detail
   - `PATCH /api/tasks/:id` — Update task status/priority; auto-completedAt on COMPLETED
   - `POST /api/tasks/:id/comments` — Add comment/activity with operator and timestamp
3. Reviewer workflow enhancements:
   - State machine: D→IN_REVIEW→REVIEWED→SIGNED_OFF→ISSUED→COMPLETED (enhanced from Sprint 2)
   - DSC metadata capture at each transition (certifier, certifye, timestamp, cert serial)
   - State transition validation (only valid transitions allowed)
   - Reviewer assignment per state (who can review at each stage)
   - Escalation workflow: auto-escalate if reviewer doesn't act within SLA
   - Notification on each state transition (email/WebSocket)
   - Audit trail: every state change logged with user, timestamp, DSC metadata

**Test Deliverables:**
- `POST /api/tasks` — 201 creates task with assignee/priority/dueDate; 400 for invalid priority; 403 unauthorized
- `GET /api/tasks` — 200 filtered list; supports engagement/assignee/priority/status filters
- `PATCH /api/tasks/:id` — 200 updates status/priority; 403 unauthorized; auto-completedAt on COMPLETED
- `POST /api/tasks/:id/comments` — 201 adds comment with operator and timestamp
- Priority: LOW/MEDIUM/HIGH/URGENT validation
- Overdue detection: due date passed + status ≠ COMPLETED → highlighted
- Role-based access: OWNER/EDITOR/VIEWER permissions correct
- Unauthenticated access — 401 response

**Dependencies:**
- Sprint 2 complete (engagement management API + state machine)
- ✅ `RLS_ENABLED=true` + tenancy audit clean (already verified)

**Exit Criteria:**
- All task API routes functional
- Reviewer workflow fully functional with DSC metadata and escalation
- Overdue task detection functional (due date passed + status ≠ COMPLETED → highlighted)
- Comment system functional with timestamp and operator
- All role-based access correct
- `npm run typecheck` passes
- `npm run lint` passes

**Sprint Review:**
- Task and workflow testing (QA)
- Overdue detection logic (security reviewer)
- Escalation SLA timing (product owner)
- Comment system review (lead developer)

---

## Sprint 4 — Approval Queues and Partner Oversight
**Duration:** 2 weeks (Jan 19 – Feb 1, 2027)
**Goal:** Implement approval queue system and partner-level read-only oversight

**Deliverables:**
1. Prisma migration for `ApprovalQueue` model (new):
   - `QueueItemType: ENGAGEMENT/TASK/FLING` — type of item in queue
   - `QueueItemId: references(Engagement/Task/Filing)` — specific item ID
   - `priority: enum [LOW, MEDIUM, HIGH, URGENT]`
   - `status: enum [PENDING, APPROVED, REJECTED, DEFERRED]`
   - `assigneeId: references(Staff)` — assigned reviewer
   - `slaDeadline: DateTime` — escalation deadline
   - `createdAt: DateTime` — queue creation timestamp
   - `activityLog: Json` — assignment/status change history
2. API routes:
   - `POST /api/approval-queues` — Create queue item for engagement/task/filing
   - `GET /api/approval-queues` — List queue items with filters (status, priority, assignee, itemType)
   - `GET /api/approval-queues/:id` — Get queue item detail
   - `PATCH /api/approval-queues/:id` — Update queue status/assignee
   - `POST /api/approval-queues/:id/escalate` — Escalate if SLA exceeded without action
3. Partner oversight API routes (read-only):
   - `GET /api/partner/dashboard` — Firm-wide metrics (engagement count, filing count, NPS, revenue realization)
   - `GET /api/partner/engagements` — All engagements (read-only, engagement summaries)
   - `GET /api/partner/clients` — All clients (read-only, with GSTINs)
   - `GET /api/partner/queues` — All approval queues (read-only, status/priority)
   - `GET /api/partner/metrics` — Firm performance metrics
4. Partner role extension:
   - `Staff.role: enum [OWNER, EDITOR, VIEWER, PARTNER]` — extended role
   - `requirePartnerRole(ctx, firmId)` — read-only partner middleware
   - Partner cannot modify any data (all routes return 403 for write ops)

**Test Deliverables:**
- `POST /api/approval-queues` — 201 creates queue item; 403 for unauthorized
- `GET /api/approval-queues` — 200 filtered list; supports status/priority/assignee/itemType filters
- `PATCH /api/approval-queues/:id` — 200 updates status/assignee; 403 unauthorized
- `POST /api/approval-queues/:id/escalate` — 200 escalates if SLA exceeded
- Partner: read-only view of all firm queues (no CRUD possible)
- SLA escalation: status → DEFERRED if SLA exceeded without action
- Bulk approve/reject: updates multiple queue items (if applicable)
- Priority: LOW/MEDIUM/HIGH/URGENT validation
- Role-based access: OWNER/EDITOR/VIEWER/Partner permissions correct
- Unauthenticated access — 401 response

**Dependencies:**
- Sprint 3 complete (task assignment + reviewer workflows)
- ✅ `RLS_ENABLED=true` + tenancy audit clean (already verified)

**Exit Criteria:**
- All approval queue API functional
- Partner oversight API functional (read-only, no CRUD possible)
- SLA escalation functional (status changes to DEFERRED if exceeded without action)
- All role-based access correct (PARTNER = read-only only)
- `npm run typecheck` passes
- `npm run lint` passes

**Sprint Review:**
- Queue item and escalation testing (QA)
- Partner role and read-only verification (security reviewer)
- SLA timing logic (product owner)
- Bulk operations review (lead developer)

---

## Sprint 5 — Activity History, Notifications, and Reconciliation Status
**Duration:** 2 weeks (Feb 2 – Feb 15, 2027)
**Goal:** Implement comprehensive activity logging, notification system, and reconciliation status tracking

**Deliverables:**
1. Prisma migration for `ActivityLog` model enhancement (new fields detail):
   - `action: enum [STATE_TRANSITION, FILE_EXPORT, DSC_SIGN, TASK_ASSIGN, TASK_COMPLETE, CLIENT_ADD, CLIENT_EDIT, ...]`
   - `details: Json` — action-specific details
   - `ipAddress: string` — client IP (security audit)
   - `userAgent: string` — browser/agent (security audit)
   - Index on `engagementId` + `timestamp` for query performance
2. API routes:
   - `GET /api/engagements/:id/activity-log` — List engagement activity (paginated, filterable by action type, user, date)
   - `GET /api/activity-log` — Firm-wide activity search (partner with PARTNER/READONLY role, filtered)
   - `POST /api/activity-log/export` — Export activity log for compliance audit (JSON/CSV)
3. Notification system (new):
   - `Notification` model (new):
     - `type: enum [STATE_TRANSITION, TASK_ASSIGN, TASK_DEADLINE, FILE_READY, DSC_READY, SLA_ESCALATION, NEW_ENGAGEMENT, FILING_DEADLINE]`
     - `status: enum [SENT, READ, ARCHIVED]`
     - `payload: Json` — notification-specific data
     - `deliveryMethod: enum [EMAIL, WEBSOCKET, BOTH]`
     - `sentAt: DateTime` — when sent (null if not sent yet)
     - `readAt: DateTime` — when marked read (null if unread)
   - API routes:
     - `GET /api/notifications` — List user's notifications (paginated, filterable, mark-as-read)
     - `POST /api/notifications/:id/read` — Mark as read
     - `POST /api/notifications/clear` — Clear all read notifications
     - `GET /api/notifications/settings` — User notification preferences; update with `requireAuth`
4. Reconciliation status tracking enhancements:
   - `Engagement.reconciliationStatus: enum [NOT_STARTED, IN_PROGRESS, COMPLETE, BLOCKED]`
   - `Engagement.reconciliationProgress: number` (0-100%)
   - `Engagement.verdictCounts: Json` — per-verdict counts (ITC Availed, Net ITC, Tax Liability, etc.)
   - `Engagement.evidenceCount: { total, included, excluded }` — evidence counts
   - `Engagement.blockingIssues: [string]` — what's preventing completion
   - `Engagement.lastReconciliationAt: DateTime` — when last reconciled
   - API routes:
     - `GET /api/engagements/:id/reconciliation-status` — Get status + progress + verdict counts + evidence counts + blocking issues
     - `PATCH /api/engagements/:id/reconciliation-status` — Auto-update on export trigger; 403 unauthorized
     - `GET /api/engagements/:id/verdict-breakdown` — Per-verdict counts
     - `GET /api/engagements/:id/evidence-count` — Total/included/excluded counts

**Test Deliverables:**
- `GET /api/engagements/:id/activity-log` — 200 paginated; filterable by action type/user/date
- `GET /api/activity-log` — 200 firm-wide search with filters; export produces JSON/CSV
- Auto-logging: every state transition, export, DSC sign, task action is recorded
- `GET /api/engagements/:id/reconciliation-status` — 200 returns status + progress + verdict counts + evidence counts + blocking issues
- `PATCH /api/engagements/:id/reconciliation-status` — 200 auto-updates on export; 403 unauthorized
- `GET /api/engagements/:id/verdict-breakdown` — 200 per-verdict counts
- `GET /api/engagements/:id/evidence-count` — 200 total/included/excluded counts
- Notification center: renders with unread count + list; mark-as-read works
- `POST /api/notifications/:id/read` — 200 marks as read; 404 if already read or unauthorized
- `POST /api/notifications/clear` — 200 clears all read notifications
- `GET /api/notifications/settings` — 200 returns preferences; update works with `requireAuth`
- In-app toast: appears for STATE_TRANSITION, TASK_ASSIGN, SLA_ESCALATION events
- Email: sent for SLA_ESCALATION, FILING_DEADLINE (mock SMTP in development)
- WebSocket: new notification appears without page refresh
- Preferences: persist across page loads; OWNER/EDITOR/VIEWER/PARTNER correct permissions
- SLA escalation: auto-notification when deadline passed + status ≠ COMPLETED
- Role-based access: OWNER/EDITOR/VIEWER/PARTNER correct permissions
- Unauthenticated access — 401 response

**Dependencies:**
- Sprint 4 complete (approval queues + partner oversight)
- ✅ `RLS_ENABLED=true` + tenancy audit clean (already verified)

**Exit Criteria:**
- All activity log API functional (paginated, filterable, exportable)
- Notification system fully functional (in-app, email, WebSocket)
- Reconciliation status tracking fully functional (progress, verdict counts, evidence counts, blocking issues, export readiness)
- All role-based access correct (including PARTNER read-only for firm-wide activity)
- `npm run typecheck` passes
- `npm run lint` passes

**Sprint Review:**
- Activity log and export testing (QA + compliance lead)
- Notification system testing (all three delivery methods: in-app, email, WebSocket)
- Reconciliation status verification (product owner)
- Role-based access audit (security reviewer)

---

## Sprint 6 — Outstanding Work Indicators and Polish
**Duration:** 2 weeks (Feb 16 – Mar 1, 2027)
**Goal:** Implement outstanding work indicators, priority scoring, and final polish

**Deliverables:**
1. Firm-wide outstanding work indicators (queries against existing models, no new model needed):
   - Overdue tasks: `Task.dueDate` passed + `Task.status` ≠ COMPLETED
   - Pending approvals: `Engagement.currentState` not in COMPLETED
   - SLA expirations: tasks/approvals within 48h of deadline
   - Blocked engagements: `Engagement.reconciliationStatus` = BLOCKED
   - Filing deadlines: `Filing.dueDate` within next 30 days
   - Priority scoring: URGENT=10 × count + HIGH=7 × count + MEDIUM=4 × count + LOW=1 × count
2. API routes:
   - `GET /api/firm/outstanding-work` — Firm-wide outstanding work indicators with counts + lists + priority score
   - `GET /api/tasks/overdue` — Overdue tasks list (dueDate passed + status ≠ COMPLETED)
   - `GET /api/engagements/pending-approvals` — Engagements not in COMPLETED state
   - `GET /api/filings/upcoming` — Filings with dueDate within next 30 days
3. Frontend widgets:
   - Firm dashboard outstanding work widget (counts + quick links + priority scoring)
   - Overdue tasks list with due date, assignee, days overdue
   - Pending approvals list with needed state transition
   - SLA expiration countdown (days/hours remaining)
   - Blocked engagements list with blocking issue reason
   - Filing deadlines calendar view (due dates + days remaining)
   - Drill-down: click indicator → engagement/task detail page
   - Priority scoring visual (weighted sum displayed)
4. Final polish:
   - Dark mode support across all new UI
   - Print-optimized styling for all reports
   - Accessibility audit (WCAG 2.1 AA for new pages)
   - Cross-browser testing (Chrome/Firefox/Edge)
   - Performance optimization (all pages < 3 seconds load time with full data)

**Test Deliverables:**
- `GET /api/firm/outstanding-work` — 200 returns counts + lists for all 5 indicator types + priority score
- `GET /api/tasks/overdue` — 200 returns tasks with dueDate passed + status ≠ COMPLETED
- `GET /api/engagements/pending-approvals` — 200 returns engagements not in COMPLETED state
- `GET /api/filings/upcoming` — 200 returns filings with dueDate within next 30 days
- Overdue detection: dueDate passed + status ≠ COMPLETED → highlighted
- SLA expiration: within 48h of deadline → countdown displayed
- Blocked engagements: reconciliationStatus = BLOCKED → listed with issue
- Filing deadlines: dueDate within next 30 days → listed with days remaining
- Priority scoring: URGENT×10 + HIGH×7 + MEDIUM×4 + LOW×1 displayed
- Drill-down: click → engagement/task detail page
- Role-based access: OWNER/EDITOR/VIEWER permissions correct
- Unauthenticated access — 401 response
- WCAG 2.1 AA accessibility audit: no critical violations
- Cross-browser testing: all pages functional
- Performance: all pages < 3 seconds with full data
- Dark mode: functional across all new UI elements

**Dependencies:**
- Sprint 5 complete (activity history, notifications, reconciliation status)
- ✅ `RLS_ENABLED=true` + tenancy audit clean (already verified)

**Exit Criteria:**
- All outstanding work API functional (5 indicator types + priority score)
- All frontend widgets functional with drill-down navigation
- Priority scoring correctly weighted (URGENT×10 + HIGH×7 + MEDIUM×4 + LOW×1)
- All role-based access correct
- WCAG 2.1 AA: no critical violations on new pages
- Cross-browser testing complete
- Performance: all pages < 3 seconds with full data
- Dark mode: functional across all new UI
- `npm run typecheck` passes
- `npm run lint` passes

**Sprint Review:**
- Outstanding work widget testing (QA)
- Priority scoring logic (product owner)
- Accessibility audit (lead developer)
- Performance profiling (DevOps)
- Dark mode testing (UI/UX)

---

## Phase 6 Complete — Handoff and Verification
**Duration:** 1 week (Mar 2 – Mar 8, 2027)
**Goal:** Final verification, documentation handoff, and transition to Phase 7

**Activities:**
1. Full Phase 6 feature regression testing (all 6 sprints)
2. Cross-sprint integration testing (ensure all modules work together)
3. Performance benchmarking (all pages < 3 seconds with full data)
4. Security penetration test (cross-tenant isolation, RLS enforcement)
5. Accessibility audit (WCAG 2.1 AA across all new pages)
6. Documentation finalization (update all roadmap and status documents)
7. Founder review and sign-off (presentation of completed Phase 6)
8. Transition planning for Phase 7 (Client Portal and delivery workflows)

**Exit Criteria (Phase 6 Complete):**
- ✅ All 6 sprints delivered with all acceptance criteria met
- ✅ `npm run typecheck` passes with no new errors
- ✅ `npm run lint` passes with no new warnings
- ✅ `npm test` — all test suites pass (172/172 across all suites)
- ✅ `npm run tenancy:audit` — "Files scanned: 704, Tenant files: 153, Unwrapped: 0"
- ✅ RLS boot assertion: passes clean on `.env` configuration
- ✅ Security test: no cross-tenant data leakage
- ✅ Accessibility: WCAG 2.1 AA — no critical violations on new pages
- ✅ Performance: all new pages < 3 seconds with full data load
- ✅ Dark mode: functional across all new UI elements
- ✅ Founder sign-off: Phase 6 complete, ready for Phase 7 (Client Portal)

**Final Deliverables:**
- `AEROLEXA_OFFICIAL_MASTER_ROADMAP.md` — Already created (Phases 0-12)
- `AEROLEXA_CORRECTED_PHASE_STATUS.md` — Already created (reconciled status)
- `AEROLEXA_PREVIOUS_PHASE_REMEDIATION_PLAN.md` — Already created (all defects resolved)
- `AEROLEXA_PHASE_6_PRODUCT_REQUIREMENTS.md` — Already created (14 requirements specs)
- `AEROLEXA_PHASE_6_IMPLEMENTATION_PLAN.md` — This document (sprint plan)
- Phase 6 completed features: client management, engagement management, task assignment, reviewer workflows, approval queues, partner oversight, activity history, notifications, reconciliation status, outstanding work indicators

**Transition to Phase 7:**
- Phase 7 (Client Portal and delivery workflows) can begin once Phase 6 exit criteria met
- All Phase 6 deliverables integrated and tested
- Founder approval required to proceed
- Phase 7 prerequisites: Phase 6 complete + founder approval + resource allocation

---

## Sprint Timeline Summary

| Sprint | Duration | Focus | Key Deliverables |
|---|---|---|---|
| 0 | Nov 24 – Dec 7 | Foundation & Setup | Schema migrations, types, feature flags |
| 1 | Dec 8 – Dec 21 | Client + GSTIN | Client CRUD, GSTIN validation, bulk import |
| 2 | Dec 22 – Jan 4 | Engagement + Staff | Engagement state machine, per-engagement roles |
| 3 | Jan 5 – Jan 18 | Tasks + Workflows | Task model, reviewer workflows, DSC metadata, escalation |
| 4 | Jan 19 – Feb 1 | Queues + Partner | Approval queues, partner read-only oversight |
| 5 | Feb 2 – Feb 15 | Activity + Notifications | Activity log, notification system (in-app/email/WS), reconciliation status |
| 6 | Feb 16 – Mar 1 | Outstanding Work + Polish | Outstanding work indicators, priority scoring, accessibility, dark mode, performance |
| Handoff | Mar 2 – Mar 8 | Final Verification | Full regression test, security test, founder sign-off |

---
*Implementation plan drafted November 24, 2026. All prerequisites verified complete. Sprints can begin immediately upon founder approval.*
