# AEROLEXA — PHASE 6 PRODUCT REQUIREMENTS

## CA Firm Control Centre — Detailed Implementation Specification

### Executive Overview
**Phase 6** is the CA Firm Control Centre, a centralized firm dashboard for Chartered Accountant firms to manage clients, engagements, staff, tasks, review workflows, approval queues, and partner oversight. This phase builds upon the verified foundation of Phases 0-5 and integrates all preceding functionality into a unified firm management platform.

### 1. Centralized Firm Dashboard
**Purpose:** Single-pane-of-glass view of firm operations, engagements, filings, and outstanding work.

**Current Implementation Status:**
- No firm dashboard currently exists in the codebase
- Existing dashboards are engagement-scoped, not firm-scoped
- No overview of firm-wide metrics or outstanding work

**Existing Source Files:** None (new requirement)

**Missing Functionality:**
- Firm-level dashboard page (Next.js App Router page)
- Engagement summary cards (counts, deadlines, status)
- Filing pipeline visualization (in-flight → submitted → filed → rejected)
- Outstanding work indicators per client/firm
- Firm-level navigation sidebar

**Database Dependencies:**
- Prisma models: `Engagement`, `Client`, `Filing`, `Staff`, `Task`
- Aggregation queries for firm-wide metrics
- Tenant isolation: all queries scoped by `organizationId` or `clientId`

**API Requirements:**
- `GET /api/firm/dashboard` — Firm overview data
- `GET /api/firm/engagements` — List all engagements with summaries
- `GET /api/firm/outstanding` — Outstanding work indicators
- `GET /api/firm/filings-status` — Filing pipeline status

**Frontend Requirements:**
- Dashboard component with engagement summary cards
- Filing pipeline progress bar/visualization
- Outstanding work badge with count
- Responsive design (mobile + desktop)
- Dark mode support

**Authorization Requirements:**
- OWNER: full firm dashboard access
- EDITOR: firm dashboard with client management
- VIEWER: read-only firm dashboard
- All routes require `requireAuth` middleware
- Firm-level role check: `requireOrganizationRole(ctx, orgId, ['OWNER', 'EDITOR'])`

**Acceptance Criteria:**
- Firm dashboard renders with all engagement summaries
- Client management: create/edit clients with multiple GSTINs
- Overview shows total engagements, active filings, outstanding work count
- Filing pipeline visible per engagement
- Outstanding work indicators visible per client
- Page loads in < 2 seconds with 50+ engagements

**Required Tests:**
- `GET /api/firm/dashboard` — 200 status, returns engagement summaries
- `GET /api/firm/engagements` — 200 status, paginated engagement list
- `GET /api/firm/outstanding` — 200 status, outstanding work indicators
- Firm dashboard UI component — renders without errors
- Role-based access: OWNER/EDITOR/VIEWER permissions correct
- Unauthenticated access — 401 response

---

### 2. Client Management
**Purpose:** Manage client firms with multiple GSTINs (Goods and Services Tax Identification Numbers) per client.

**Current Implementation Status:**
- Client model exists but without GSTIN support
- No GSTIN multiplicity (single GSTIN per client only)
- No client constitution tracking (Pvt Ltd, LLP, Proprietorship, etc.)

**Existing Source Files:**
- `lib/db.ts` — Prisma client
- Prisma schema has `Client` model (needs GSTIN expansion)

**Missing Functionality:**
- Client model expansion: `gstins: [string]` (multiple GSTINs)
- Client constitution: `constitution: enum [PVT_LTD, LLP, PROPRIETORSHIP, PARTNERSHIP, OTHER]`
- Client FY tracking: `financialYear: string` (FY 2023-24, FY 2024-25, etc.)
- Client status: `status: enum [ACTIVE, INACTIVE, ARCHIVED]`
- Client invitation system
- GSTIN validation and format checking
- Client search and filtering by GSTIN

**Database Dependencies:**
- Prisma schema `Client` model update
- Migration: add `gstins`, `constitution`, `financialYear`, `status` fields
- Index on `gstins` for search performance
- Client-engagement association: `Client.hasMany(Engagement)`

**API Requirements:**
- `POST /api/clients` — Create client with multiple GSTINs
- `GET /api/clients` — List clients with GSTIN filtering
- `GET /api/clients/:id` — Get client with GSTINs
- `PATCH /api/clients/:id` — Update client constitution/FY/status
- `POST /api/clients/bulk-import` — CSV import of clients with GSTINs

**Frontend Requirements:**
- Client creation form with GSTIN inputs (dynamic add/remove)
- Client edit form with constitution/FY/status fields
- GSTIN format validation (India format: 15 characters, alpha-numeric)
- Client search/filter by GSTIN
- Bulk import CSV upload

**Authorization Requirements:**
- OWNER: full client CRUD
- EDITOR: create/edit clients under firm
- VIEWER: read-only client list
- All routes require `requireAuth` + `requireOrganizationRole(ctx, orgId, ['OWNER', 'EDITOR'])`

**Acceptance Criteria:**
- Client created with 1+ GSTINs, constitution, FY, status
- Client edit updates all fields including GSTINs
- GSTIN format validation: rejects invalid formats, accepts valid 15-char alpha-numeric
- Bulk CSV import: validates every row (name, GSTIN, constitution, FY)
- Client search: filters by GSTIN substring
- Every client has ≥1 GSTIN (validation error if 0 GSTINs provided)
- Page loads in < 2 seconds with 100+ clients

**Required Tests:**
- `POST /api/clients` — 201, creates client with GSTINs; 400 for invalid GSTIN
- `GET /api/clients` — 200, returns clients with GSTIN filtering
- `POST /api/clients/bulk-import` — 207 partial success for CSV; validates every row
- Client UI — GSTIN format validation
- Role-based access: OWNER/EDITOR/VIEWER permissions correct
- Unauthenticated access — 401 response

---

### 3. Multiple GSTINs per Client
**Purpose:** Support Indian firms with multiple GST registrations under a single legal entity (common for firms with multiple branches or verticals).

**Current Implementation Status:**
- Client model has single `gstin: string` field (if present at all)
- No support for multiple GSTINs per client

**Existing Source Files:**
- Prisma schema `Client` model — needs expansion

**Missing Functionality:**
- Change `Client.gstin` (single string) → `Client.gstins: [string]` (array)
- GSTIN format validation for each entry
- Primary GSTIN designation (mark one as primary)
- GSTIN-wise engagement assignment
- GSTIN-specific filing pipelines

**Database Dependencies:**
- Prisma schema change: `gstins: [String]` on Client model
- Migration to add array field
- Index on gstins array elements for query performance
- Client-Engagement-GSTIN triangular association

**API Requirements:**
- `PATCH /api/clients/:id/gstins` — Update GSTINs for client
- `GET /api/clients/:id/gstins` — List GSTINs for client
- `POST /api/engagements` — Assign GSTIN to engagement

**Frontend Requirements:**
- GSTIN management interface per client
- Add/remove GSTIN fields dynamically
- Primary GSTIN toggle
- GSTIN-wise engagement filtering

**Authorization Requirements:**
- Same as Client Management (OWNER/EDITOR/VIEWER)
- GSTIN assignment requires `requireOrganizationRole(ctx, orgId, ['OWNER', 'EDITOR'])`

**Acceptance Criteria:**
- Client can have 1-5+ GSTINs
- Primary GSTIN can be designating/unset
- GSTIN-wise engagement assignment functional
- All GSTINs validated on format (15-char alpha-numeric, Indian format)
- PATCH GSTINs returns updated client with all GSTINs
- Page loads in < 2 seconds with 50 clients each having 3 GSTINs

**Required Tests:**
- `PATCH /api/clients/:id/gstins` — 200, updates GSTINs; validates format
- `GET /api/clients/:id/gstins` — 200, returns GSTIN array
- `POST /api/engagements` — 201, assigns GSTIN to engagement
- GSTIN format validation: rejects 14-char and 16-char strings
- Role-based access correct
- Unauthenticated access — 401 response

---

### 4. Engagement Management
**Purpose:** Full lifecycle management of GST reconciliation engagements from creation to completion, with staff assignment and reviewer workflows.

**Current Implementation Status:**
- `EngagementDeliverableVersion` model exists (Phase 4)
- Sign-off workflow: D→IN_REVIEW→REVIEWED→SIGNED_OFF→ISSUED (Phase 4)
- DSC metadata enhancement in `lib/server/signoff-workflow.ts` (Phase 5)

**Existing Source Files:**
- `lib/server/signoff-workflow.ts` — DSC SigningProvider + workflow state machine
- `lib/engine/gstr-2b-itc.ts` — GST engine
- Prisma models: `Engagement`, `EngagementDeliverableVersion`

**Missing Functionality:**
- Engagement creation with staff assignment
- Staff role assignment per engagement (OWNER/EDITOR/VIEWER per engagement)
- Reviewer workflow state machine enhancement (D→IN_REVIEW→REVIEWED→SIGNED_OFF→ISSUED with DSC metadata)
- Task assignment and tracking per engagement
- Engagement activity history and audit trail
- Engagement completion and closure
- Per-engagement data isolation (tenant context)

**Database Dependencies:**
- Prisma `Engagement` model enhancement
- `Engagement.staffId: references(Staff)` — assigned staff member
- `Engagement.role: enum [OWNER, EDITOR, VIEWER]` — per-engagement role
- `Engagement.status: enum [ACTIVE, IN_REVIEW, REVIEWED, SIGNED_OFF, ISSUED, COMPLETED]`
- `Engagement.activityLog: Json` — audit trail of state changes
- `Engagement.dscMetadata: Json` — DSC signing metadata

**API Requirements:**
- `POST /api/engagements` — Create engagement with staff assignment
- `GET /api/engagements` — List engagements with filters
- `GET /api/engagements/:id` — Get engagement with full details
- `PATCH /api/engagements/:id` — Update engagement state/assignment
- `POST /api/engagements/:id/tasks` — Create task within engagement
- `GET /api/engagements/:id/activity-log` — Audit trail

**Frontend Requirements:**
- Engagement creation form with staff assignment dropdown
- Engagement view with state machine visualization
- Task creation and tracking within engagement
- State transition buttons (D→IN_REVIEW etc.)
- Activity log viewer with timestamps and operators

**Authorization Requirements:**
- OWNER: full engagement CRUD for firm
- EDITOR: create/edit engagements, state transitions under firm
- VIEWER: read-only engagement viewing
- Staff role per engagement: `requireEngagementRole(engagementId, ['OWNER', 'EDITOR', 'VIEWER'])`
- Only assigned staff can modify engagement

**Acceptance Criteria:**
- Engagement created with staff assignment and role
- State machine: D→IN_REVIEW→REVIEWED→SIGNED_OFF→ISSUED→COMPLETED
- DSC metadata captured at each state transition
- Tasks visible per engagement with assignment and status
- Activity log: every state change logged with user, timestamp, action
- Engagement can be marked COMPLETED with closure notes
- Page loads in < 3 seconds with 50+ engagements

**Required Tests:**
- `POST /api/engagements` — 201, creates with staff assignment; 400 for invalid role
- `PATCH /api/engagements/:id` — 200, state transition with DSC metadata; 403 for unauthorized role
- `POST /api/engagements/:id/tasks` — 201, creates task; 403 if not assigned staff
- `GET /api/engagements/:id/activity-log` — 200, returns audit trail
- State machine transitions: valid sequence only; invalid transitions rejected
- Role-based access: OWNER/EDITOR/VIEWER permissions correct
- Unauthenticated access — 401 response

---

### 5. Staff and Role Management
**Purpose:** Manage firm staff with role-based access control per engagement and firm level.

**Current Implementation Status:**
- Roles: OWNER/EDITOR/VIEWER exist (Phase 1 DPDP consent management)
- `requireOrganizationRole(ctx, orgId, roles)` middleware exists (Phase 1)
- No per-engagement role granularity

**Existing Source Files:**
- `lib/auth/guard.ts` — JWT guard + `requireAuth` middleware
- `lib/auth/organization-role.ts` — `requireOrganizationRole` middleware
- Prisma models: `User`, `Staff` (possibly)

**Missing Functionality:**
- Staff model with firm-level roles and per-engagement role overrides
- Role hierarchy: OWNER > EDITOR > VIEWER
- Firm-level role assignment (USER roles per staff member)
- Per-engagement role assignment (override firm role for specific engagement)
- Staff status: ACTIVE/INACTIVE/ARCHIVED
- Staff profile: name, email, role, firm assignment, engagement roles
- Invite system: send magic link to new staff members

**Database Dependencies:**
- Prisma `Staff` model enhancement
- `Staff.firmId: references(Firm)` — firm assignment
- `Staff.role: enum [OWNER, EDITOR, VIEWER]` — firm-level role
- `Staff.engagementRoles: [EngagementRole]` — per-engagement role map
- `EngagementRole: { engagementId, staffId, role }` — many-to-many with override
- `Staff.status: enum [ACTIVE, INACTIVE, ARCHIVED]`

**API Requirements:**
- `POST /api/staff` — Create staff member with firm role
- `GET /api/staff` — List staff with firm and engagement roles
- `PATCH /api/staff/:id` — Update staff role/status
- `POST /api/staff/invite` — Send invite with magic link
- `GET /api/staff/:id/engagement-roles/:engagementId` — Get engagement role

**Frontend Requirements:**
- Staff list with firm role and per-engagement role badges
- Staff role assignment toggle (firm level + engagement override)
- Staff invite panel with magic link generation
- Role hierarchy visualization (OWNER > EDITOR > VIEWER)

**Authorization Requirements:**
- OWNER: full staff CRUD for firm
- EDITOR: create/edit staff under firm
- VIEWER: read-only staff list
- `requireOrganizationRole(ctx, firmId, ['OWNER', 'EDITOR'])` for CRUD
- `requireEngagementRole(engagementId, ['OWNER', 'EDITOR', 'VIEWER'])` for engagement ops

**Acceptance Criteria:**
- Staff created with firm role and status
- Per-engagement role override functional (EDITOR at firm level can be VIEWER on specific engagement)
- Staff invite: magic link sent, new staff registers and gets firm + engagement roles
- Role hierarchy: OWNER overrides all; EDITOR limited; VIEWER read-only
- Staff status ACTIVE/INACTIVE/ARCHIVED visible and editable
- Page loads in < 2 seconds with 20+ staff members

**Required Tests:**
- `POST /api/staff` — 201, creates staff with role; 403 for unauthorized
- `PATCH /api/staff/:id` — 200, updates role/status; 403 for unauthorized
- `POST /api/staff/invite` — 200, sends magic link; 400 for existing staff
- `GET /api/staff/:id/engagement-roles/:engagementId` — 200, returns engagement role
- Role hierarchy: OWNER overrides; EDITOR limited; VIEWER read-only
- Magic link: new staff registers and gets correct roles
- Unauthenticated access — 401 response

---

### 6. Task Assignment
**Purpose:** Assign and track tasks within engagements with status, due dates, and assignees.

**Current Implementation Status:**
- No task management system exists
- Engagement deliverables tracked via `EngagementDeliverableVersion` model only
- No task tracking or assignment

**Existing Source Files:**
- Prisma `EngagementDeliverableVersion` model (Phase 4)
- Sign-off workflow state machine (Phase 4/5)

**Missing Functionality:**
- `Task` model with assignment, status, due date
- Task engagement association
- Task assignee (staff member)
- Task priority: LOW/MEDIUM/HIGH/URGENT
- Task status: TODO/IN_PROGRESS/REVIEW/COMPLETED
- Task comments and activity tracking
- Task overdue detection

**Database Dependencies:**
- Prisma `Task` model
- `Task.engagementId: references(Engagement)` — engagement association
- `Task.assigneeId: references(Staff)` — assigned staff member
- `Task.priority: enum [LOW, MEDIUM, HIGH, URGENT]`
- `Task.status: enum [TODO, IN_PROGRESS, REVIEW, COMPLETED]`
- `Task.title: string` — task description
- `Task.dueDate: DateTime` — due date
- `Task.completedAt: DateTime` — completion timestamp
- `Task.activityLog: Json` — assignment/status change history

**API Requirements:**
- `POST /api/tasks` — Create task within engagement
- `GET /api/tasks` — List tasks with filters (engagement, assignee, priority, status)
- `GET /api/tasks/:id` — Get task detail
- `PATCH /api/tasks/:id` — Update task status/priority
- `POST /api/tasks/:id/comments` — Add comment/activity

**Frontend Requirements:**
- Task creation form within engagement view
- Task list with priority badges and status badges
- Task assignment dropdown (staff members)
- Task priority and status update buttons
- Comment/activity feed per task
- Overdue task highlighting (due date passed, status ≠ COMPLETED)

**Authorization Requirements:**
- OWNER: full task CRUD for firm
- EDITOR: create/edit tasks under engagement
- VIEWER: read-only task viewing
- `requireEngagementRole(engagementId, ['OWNER', 'EDITOR', 'VIEWER'])` for task ops
- Only assignee or OWNER can update task status

**Acceptance Criteria:**
- Task created within engagement with assignee, priority, due date
- Task list filters by engagement, assignee, priority, status
- Task status transitions: TODO→IN_PROGRESS→REVIEW→COMPLETED
- Overdue tasks highlighted (red badge, due date passed, not completed)
- Task comments visible with timestamp and operator
- Task can be marked COMPLETED with auto-completedAt
- Page loads in < 2 seconds with 100+ tasks

**Required Tests:**
- `POST /api/tasks` — 201, creates task with assignee/priority/dueDate; 400 for invalid priority; 403 for unauthorized role
- `GET /api/tasks` — 200, filtered list; supports engagement/assignee/priority/status filters
- `PATCH /api/tasks/:id` — 200, updates status/priority; 403 for unauthorized; auto-completesAt on COMPLETED
- `POST /api/tasks/:id/comments` — 201, adds comment with operator and timestamp
- Priority: LOW/MEDIUM/HIGH/URGENT validation
- Overdue detection: due date passed + status ≠ COMPLETED → highlighted
- Role-based access: OWNER/EDITOR/VIEWER permissions correct
- Unauthenticated access — 401 response

---

### 7. Reviewer Workflows
**Purpose:** Manage review state machines for engagements with DSC metadata capture at each transition.

**Current Implementation Status:**
- Sign-off workflow: D→IN_REVIEW→REVIEWED→SIGNED_OFF→ISSUED (Phase 4/5)
- DSC metadata enhancement in `lib/server/signoff-workflow.ts` (Phase 5)
- `getSigningProvider()` returns provider based on env config

**Existing Source Files:**
- `lib/server/signoff-workflow.ts` — DSC SigningProvider + workflow state machine
- `lib/engine/gstr-2b-itc.ts` — GST engine with 7 verdict types
- Prisma `EngagementDeliverableVersion` model

**Missing Functionality:**
- Reviewer workflow state machine enhancement with per-engagement configuration
- DSC metadata capture (certifier, certifye, timestamp, certificate serial number) at each transition
- State transition validation (only valid transitions allowed)
- Reviewer assignment per state (who can review at each stage)
- Escalation workflow (auto-escalate if reviewer doesn't act within SLA)
- Notification on each state transition
- Audit trail of all state changes with DSC metadata
- Engagement completion and closure with DSC-signed deliverable

**Database Dependencies:**
- Prisma model enhancements
- `EngagementDeliverableVersion.dscCertificateSerial: string` — DSC cert serial number
- `EngagementDeliverableVersion.dscCertificatePem: string` — DSC cert PEM
- `Engagement.currentState: enum [DRAFT, IN_REVIEW, REVIEWED, SIGNED_OFF, ISSUED, COMPLETED]`
- `Engagement.stateTransitionedAt: DateTime` — last transition timestamp
- `Engagement.stateTransitionedBy: references(User)` — who triggered transition
- `Engagement.dscMetadata: Json` — full DSC metadata at current state

**API Requirements:**
- `PATCH /api/engagements/:id/state` — Transition engagement state with DSC metadata
- `GET /api/engagements/:id/current-state` — Get current state and DSC metadata
- `POST /api/engagements/:id/transition-history` — Get state transition history

**Frontend Requirements:**
- State machine visualization (D→IN_REVIEW→REVIEWED→SIGNED_OFF→ISSUED)
- State transition button (enabled/disabled based on role and current state)
- DSC certificate upload/preview at each transition
- Reviewer assignment per state
- Notification on state transition
- Activity log with DSC metadata

**Authorization Requirements:**
- OWNER: full state machine control
- EDITOR: state transitions under engagement role constraints
- VIEWER: read-only state viewing
- `requireEngagementRole(engagementId, ['OWNER', 'EDITOR'])` for state transitions
- Only assigned reviewer can transition at each state
- DSC cert upload requires `requireAuth`

**Acceptance Criteria:**
- State machine: D→IN_REVIEW→REVIEWED→SIGNED_OFF→ISSUED→COMPLETED
- DSC metadata captured at each transition (certifier, certifye, timestamp, cert serial)
- State transitions validated (invalid sequences rejected with error)
- Reviewer assignment per state functional
- Notifications sent on each state transition (email/WebSocket)
- Audit trail: every state change logged with user, timestamp, DSC metadata
- Engagement can close at COMPLETED with DSC-signed deliverable
- Page loads in < 3 seconds with full state machine

**Required Tests:**
- `PATCH /api/engagements/:id/state` — 200, valid transition with DSC metadata; 400 for invalid sequence; 403 for unauthorized
- `GET /api/engagements/:id/current-state` — 200, returns current state + DSC metadata
- `GET /api/engagements/:id/transition-history` — 200, returns full transition history with DSC metadata
- State machine: valid sequence only; invalid transitions rejected with specific error
- DSC metadata: certifier, certifye, timestamp, cert serial all present at each transition
- Reviewer assignment: only assigned reviewer can transition at each state
- Notifications: sent on each state transition
- Role-based access: OWNER/EDITOR/VIEWER permissions correct
- Unauthenticated access — 401 response

---

### 8. Approval Queues
**Purpose:** Manage approval queues for engagements, tasks, and filing submissions with partner-level oversight.

**Current Implementation Status:**
- No approval queue system exists
- State machine transitions handle review flow (see Reviewer Workflows)
- Partner oversight not implemented

**Existing Source Files:**
- Sign-off workflow state machine (Phase 4/5)
- `EngagementDeliverableVersion` model (Phase 4)

**Missing Functionality:**
- Approval queue model with items, status, and assignees
- Queue engagement/task/filing association
- Queue priority: LOW/MEDIUM/HIGH/URGENT
- Queue status: PENDING/APPROVED/REJECTED/DEFERRED
- Partner oversight: view all firm queues
- Auto-escalation if not acted within SLA
- Notification on queue item assignment/status change
- Bulk approval/rejection for related items

**Database Dependencies:**
- Prisma `ApprovalQueue` model
- `QueueItemType: ENGAGEMENT/TASK/FLING` — type of item in queue
- `QueueItemId: references(Engagement/Task/Filing)` — specific item ID
- `Queue.priority: enum [LOW, MEDIUM, HIGH, URGENT]`
- `Queue.status: enum [PENDING, APPROVED, REJECTED, DEFERRED]`
- `Queue.assigneeId: references(Staff)` — assigned reviewer
- `Queue.slaDeadline: DateTime` — escalation deadline
- `Queue.createdAt: DateTime` — queue creation timestamp
- `Queue.activityLog: Json` — assignment/status change history

**API Requirements:**
- `POST /api/approval-queues` — Create queue item
- `GET /api/approval-queues` — List queue items with filters (status, priority, assignee, itemType)
- `GET /api/approval-queues/:id` — Get queue item detail
- `PATCH /api/approval-queues/:id` — Update queue status/assignee
- `POST /api/approval-queues/:id/ Escalate` — Escalate queue item

**Frontend Requirements:**
- Approval queue dashboard (partner view)
- Queue item list with priority badges and status badges
- Assignee display and reassign action
- SLA deadline countdown display
- Bulk approve/reject for related items
- Queue item detail view with history

**Authorization Requirements:**
- OWNER: full queue CRUD for firm
- EDITOR: create/edit queue items, status changes under firm
- VIEWER: read-only queue list
- Partner: view all firm queues (not CRUD)
- `requireOrganizationRole(ctx, firmId, ['OWNER', 'EDITOR'])` for CRUD
- `requireOrganizationRole(ctx, firmId, ['VIEWER'])` for read-only partner view
- `requireStaffRole(ctx, staffId)` for assignment/status changes

**Acceptance Criteria:**
- Queue items created for engagements/tasks/filings with priority and SLA
- Queue list filtered by status, priority, assignee, item type
- Partner can view all firm queues (read-only)
- SLA deadline countdown displayed (escalates if not acted)
- Bulk approve/reject for related queue items
- Auto-escalation: status changes to DEFERRED if SLA exceeded without action
- Notification on assignment/status change
- Page loads in < 2 seconds with 50+ queue items

**Required Tests:**
- `POST /api/approval-queues` — 201, creates queue item; 403 for unauthorized
- `GET /api/approval-queues` — 200, filtered list; supports status/priority/assignee/itemType filters
- `PATCH /api/approval-queues/:id` — 200, updates status/assignee; 403 for unauthorized
- `POST /api/approval-queues/:id/escalate` — 200, escalates if SLA exceeded
- Partner: read-only view of all firm queues
- SLA escalation: status → DEFERRED if SLA exceeded without action
- Bulk approve/reject: updates multiple queue items
- Priority: LOW/MEDIUM/HIGH/URGENT validation
- Role-based access: OWNER/EDITOR/VIEWER/Partner permissions correct
- Unauthenticated access — 401 response

---

### 9. Partner-level Oversight
**Purpose:** Partner-level visibility and management across all firm engagements, clients, and operations without CRUD rights on individual items.

**Current Implementation Status:**
- No partner-level oversight functionality exists
- Firm-level roles (OWNER/EDITOR/VIEWER) exist but are firm-scoped only
- No "partner" role distinct from "OWNER"

**Existing Source Files:**
- `lib/auth/organization-role.ts` — `requireOrganizationRole` middleware
- Prisma `User`/Staff models (Phase 1)

**Missing Functionality:**
- Partner role distinct from OWNER (VIEWER+ oversight without CRUD)
- Partner dashboard: firm-wide metrics and summaries
- Partner access to all engagement data (read-only)
- Partner access to all client data (read-only)
- Partner access to all queue items (read-only)
- Partner activity logging (for compliance, not CRUD)
- Partner reporting: firm performance, realization, utilization
- Partner onboarding and offboarding

**Database Dependencies:**
- Prisma model or `Staff` extension for partner role
- `Staff.role: enum [OWNER, EDITOR, VIEWER, PARTNER]` — extended role
- `Partner.firmId: references(Firm)` — firm assignment
- Partner-specific metrics queries (read-only aggregates)
- Partner audit log: read-only event trail (no modifications)

**API Requirements:**
- `GET /api/partner/dashboard` — Partner firm-wide dashboard
- `GET /api/partner/engagements` — All engagements (read-only)
- `GET /api/partner/clients` — All clients (read-only)
- `GET /api/partner/queues` — All approval queues (read-only)
- `GET /api/partner/metrics` — Firm performance metrics

**Frontend Requirements:**
- Partner dashboard with firm-wide metrics
- Engagement list (read-only, engagement-scoped data)
- Client list (read-only, client-scoped data)
- Approval queue overview (read-only, firm-wide)
- Performance metrics chart (realization, utilization, NPS)
- Downloadable audit bundles

**Authorization Requirements:**
- PARTNER: read-only access across firm
- OWNER/EDITOR: full CRUD (different from PARTNER)
- `requirePartnerRole(ctx, firmId)` — read-only partner middleware
- All routes require `requireAuth` 
- Partner cannot modify anything (GET only)

**Acceptance Criteria:**
- Partner dashboard renders with firm-wide metrics
- Partner can view all engagements (read-only, engagement summaries)
- Partner can view all clients (read-only, with GSTINs)
- Partner can view all approval queues (read-only, status/priority)
- Partner metrics: engagement count, filing count, NPS, revenue realization
- Audit bundle download functional
- Page loads in < 3 seconds
- Partner cannot modify any data (attempts return 403)

**Required Tests:**
- `GET /api/partner/dashboard` — 200, returns firm-wide metrics
- `GET /api/partner/engagements` — 200, read-only engagement list
- `GET /api/partner/clients` — 200, read-only client list with GSTINs
- `GET /api/partner/queues` — 200, read-only queue list with status/priority
- `GET /api/partner/metrics` — 200, firm performance metrics
- Partner cannot modify: PATCH/POST/DELETE returns 403
- Unauthenticated access — 401 response
- Metrics: engagement count, filing count, realization rate, NPS score

---

### 10. Client-specific Data Isolation
**Purpose:** Ensure complete data isolation per client firm in multi-tenant environment, with RLS enforcement at both application and database levels.

**Current Implementation Status:**
- Application-layer tenant isolation already enforced (0 unwrapped files, 153 tenant files)
- `withTenantContext()` present in all 153 tenant files
- RLS boot assertion `assertRlsEnforcement()` passes clean on SQLite with 0 unwrapped files
- `RLS_ENABLED=true` set in `.env` for production configuration

**Existing Source Files:**
- `middleware.ts` — Request middleware with tenant context
- `lib/auth/guard.ts` — JWT guard
- `withTenantContext()` utility in tenant files
- Prisma models with `organizationId` or `clientId` scoping

**Missing Functionality:**
- PostgreSQL RLS policies for cross-tenant data isolation
- Tenant context propagation through all API routes and server components
- `withTenantContext()` automatic propagation in Next.js middleware
- Per-client query scoping verification
- Cross-tenant access audit and testing
- RLS enforcement verification on PostgreSQL deployment

**Database Dependencies:**
- PostgreSQL RLS policies on all tenant-scoped tables
- `RLS_ENABLED=true` + PostgreSQL for full row-level security
- Tenant context: `organizationId` passed through all API routes
- `withTenantContext()` in Next.js middleware auto-propagation
- Audit: cross-tenant access attempts logged

**API Requirements:**
- All existing API routes automatically scoped by tenant context (no changes needed if `withTenantContext()` present)
- `GET /api/engagements` — scoped to current organization
- `GET /api/clients` — scoped to current organization
- `POST /api/engagements` — creates engagement under current organization
- Tenant context validation: 400 if no valid organization context

**Frontend Requirements:**
- Tenant context auto-propagation via Next.js middleware
- No frontend action required (handled by middleware)
- Visual indicator of current client/firm context
- Context switcher for multi-firm users

**Authorization Requirements:**
- OWNER/EDITOR/VIEWER: all actions scoped to current organization
- Cross-tenant access: rejected with 403 (application layer) + PostgreSQL RLS (database layer when `RLS_ENABLED=true`)
- `requireOrganizationRole(ctx, orgId, roles)` ensures org-level permissions
- RLS enforcement: `assertRlsEnforcement()` at boot + per-query RLS policies on PostgreSQL

**Acceptance Criteria:**
- All API routes scoped to current organization (verified via `withTenantContext()`)
- Cross-tenant access attempts: 403 response (application layer)
- PostgreSQL RLS policies active when `RLS_ENABLED=true` + PostgreSQL
- All 153 tenant files call `withTenantContext()` before any data operation
- No unwrapped tenant files (0, verified by `npm run tenancy:audit`)
- RLS boot assertion passes clean on configuration
- Page loads correctly per client isolation

**Required Tests:**
- Cross-tenant access attempt: 403 response (application layer)
- `npm run tenancy:audit`: "Files scanned: 704, Tenant files: 153, Unwrapped: 0"
- RLS boot assertion: passes clean on `.env` configuration
- All API routes: verify `withTenantContext()` present before data operations
- Organization scoping: queries return data only for current org
- Role-based access per organization: OWNER/EDITOR/VIEWER correct
- Unauthenticated access — 401 response (before org scoping)

---

### 11. Engagement Activity History
**Purpose:** Persistent, immutable audit trail of all engagement activities, state changes, file operations, and user actions for compliance and dispute resolution.

**Current Implementation Status:**
- Snapshot framework R031-R035 (Phase 3) provides some versioning
- Audit log framework abstract with concrete hooks (Phase 3 R034)
- Every snapshot creation logged with user, timestamp, action (Phase 3)
- Some activity logging exists but not comprehensive

**Existing Source Files:**
- `lib/reports/exports.ts` — Snapshot tracking integrated into exports
- `instrumentation.ts` — Audit log framework R034
- `Snapshot` type with versionId, timestamp, operator, dataSnapshot, evidenceRefs

**Missing Functionality:**
- Comprehensive engagement activity log (beyond snapshots)
- Immutable event sourcing: every action is an immutable event
- Activity types: STATE_TRANSITION, FILE_EXPORT, DSC_SIGN, TASK_ASSIGN, TASK_COMPLETE, CLIENT_ADD, CLIENT_EDIT, etc.
- User, timestamp, action, engagementId, details for every event
- Search and filter engagement activity by type, user, date range
- Export activity log for compliance audits
- Retention policy: keep activity log for 7 years (compliance)
- Integration with DSC metadata at each state transition

**Database Dependencies:**
- Prisma `ActivityLog` model
- `ActivityLog.id: UUID` — primary key
- `ActivityLog.engagementId: references(Engagement)` — engagement association
- `ActivityLog.userId: references(User)` — who performed action
- `ActivityLog.action: enum [STATE_TRANSITION, FILE_EXPORT, DSC_SIGN, TASK_ASSIGN, TASK_COMPLETE, CLIENT_ADD, CLIENT_EDIT, ...]`
- `ActivityLog.details: Json` — action-specific details (freeform)
- `ActivityLog.timestamp: DateTime` — when action occurred (default: now)
- `ActivityLog.ipAddress: string` — client IP (for security audit)
- `ActivityLog.userAgent: string` — browser/agent (for security audit)
- Index on `engagementId` + `timestamp` for query performance

**API Requirements:**
- `POST /api/activity-log` — Record activity event (internal, auto-called)
- `GET /api/engagements/:id/activity-log` — List engagement activity (paginated, filterable)
- `GET /api/activity-log` — Firm-wide activity search (partner with VIEWER role, filtered)
- `POST /api/activity-log/export` — Export activity log for compliance

**Frontend Requirements:**
- Engagement activity log viewer (paginated, filterable by action type, user, date)
- Firm-wide activity search (partner with PARTNER/READONLY role)
- Activity type filtering dropdown
- Date range picker
- Export activity log button (compliance audit download)

**Authorization Requirements:**
- OWNER/EDITOR: full engagement activity CRUD
- VIEWER: read-only engagement activity
- PARTNER: read-only firm-wide activity (no CRUD)
- `requireEngagementRole(engagementId, ['OWNER', 'EDITOR', 'VIEWER'])` for engagement activity
- `requirePartnerRole(ctx, firmId)` for firm-wide activity (read-only)
- All activities auto-logged (no manual recording required)

**Acceptance Criteria:**
- Every state transition, file export, DSC sign, task assign/complete, client add/edit automatically logged
- Activity log: user, timestamp, action, engagementId, details for every event
- Filterable by: action type, user, date range, engagement
- Search returns events within date range with pagination
- Export activity log: downloads JSON/CSV for compliance audit
- Retention: activity log kept 7 years (compliance with DPDP/SOC 2)
- No data loss: every action from Phase 1 forward is logged
- Page loads in < 2 seconds with 200+ events

**Required Tests:**
- Auto-logging: every state transition, export, DSC sign, task action is recorded
- `GET /api/engagements/:id/activity-log` — 200, returns paginated events; filterable by action type/user/date
- `GET /api/activity-log` — 200, firm-wide search with filters
- Export activity log: downloads complete log for compliance
- Filter by action type returns only matching events
- Filter by user returns only user's events
- Filter by date range returns events within range
- Role-based access: OWNER/EDITOR/VIEWER/PARTNER correct permissions
- Unauthenticated access — 401 response
- 100% of Phase 1-5 actions are auto-logged (audit verification)

---

### 12. Notifications
**Purpose:** Real-time and email notifications for engagement updates, filing deadlines, task assignments, state transitions, and SLA escalations.

**Current Implementation Status:**
- No notification system exists in the codebase
- Engagement activity logging exists (Phase 3) but notifications are separate
- DSC signing notifications may exist in Phase 5 signoff workflow

**Existing Source Files:**
- None (new requirement)
- `instrumentation.ts` — Audit log framework (R034) but separate from notifications

**Missing Functionality:**
- Notification types: STATE_TRANSITION, TASK_ASSIGN, TASK_DEADLINE, FILE_READY, DSC_READY, SLA_ESCALATION, NEW_ENGAGEMENT, FILING_DEADLINE
- Delivery methods: in-app toast/banner, email SMTP, WebSocket real-time
- Per-user notification preferences: enable/disable types, delivery method
- Notification queue: batch sending, retry on failure
- SLA escalation notifications (auto-if not acted within SLA)
- Engagement-specific notifications (scoped to current organization)
- Notification preferences per user

**Database Dependencies:**
- Prisma `Notification` model
- `Notification.userId: references(User)` — recipient
- `Notification.type: enum [STATE_TRANSITION, TASK_ASSIGN, TASK_DEADLINE, FILE_READY, DSC_READY, SLA_ESCALATION, NEW_ENGAGEMENT, FILING_DEADLINE]`
- `Notification.status: enum [SENT, READ, ARCHIVED]`
- `Notification.payload: Json` — notification-specific data (engagementId, taskId, stateFrom, stateTo, etc.)
- `Notification.deliveryMethod: enum [EMAIL, WEBSOCKET, BOTH]`
- `Notification.sentAt: DateTime` — when sent (null if not sent yet)
- `Notification.readAt: DateTime` — when marked read (null if unread)
- Index on `userId` + `status` + `sentAt` for query performance

**API Requirements:**
- `POST /api/notifications` — Create notification (internal, auto-called)
- `GET /api/notifications` — List user's notifications (paginated, filterable, mark-as-read)
- `POST /api/notifications/:id/read` — Mark notification as read
- `POST /api/notifications/clear` — Clear all read notifications
- `GET /api/notifications/settings` — User notification preferences

**Frontend Requirements:**
- Notification center/inbox (unread count, list with mark-as-read)
- Notification preferences page (enable/disable types, delivery method)
- Real-time WebSocket updates (new notifications appear instantly)
- Notification toast/banner for immediate alerts
- Engagement-specific notifications (scoped to current org)
- Filing deadline alerts (upcoming, overdue)
- Task assignment alerts (new task, overdue)

**Authorization Requirements:**
- OWNER/EDITOR/VIEWER: notifications for their engagements + firm-wide settings
- PARTNER: read-only firm-wide notifications (no marking-as-read or preferences modification)
- `requireAuth` for all notification operations
- Notification preferences: `requireAuth` + organization role check

**Acceptance Criteria:**
- Notification center renders with unread count and list
- In-app toast/banner for new notifications (State transition, task assign, SLA escalation)
- Email sent for critical notifications (SLA escalation, filing deadline)
- WebSocket real-time: new notifications appear without page refresh
- Notification preferences: enable/disable types, choose delivery method (email/websocket/both)
- SLA escalation: auto-notification if task not acted within SLA deadline
- Engagement notifications: scoped to current organization only
- Preferences persist across page loads
- Page loads in < 2 seconds with 50+ notifications

**Required Tests:**
- `GET /api/notifications` — 200, returns paginated notifications; mark-as-read works
- `POST /api/notifications/:id/read` — 200, marks as read; 404 if already read or unauthorized
- `POST /api/notifications/clear` — 200, clears all read notifications
- `GET /api/notifications/settings` — 200, returns preferences; update works with `requireAuth`
- In-app toast: appears for STATE_TRANSITION, TASK_ASSIGN, SLA_ESCALATION events
- Email: sent for SLA_ESCALATION, FILING_DEADLINE (mock SMTP in development)
- WebSocket: new notification appears without page refresh
- Preferences: persist across page loads; OWNER/EDITOR/VIEWER/PARTNER correct permissions
- SLA escalation: auto-notification when deadline passed + status ≠ COMPLETED
- Role-based access: OWNER/EDITOR/VIEWER/PARTNER correct permissions
- Unauthenticated access — 401 response

---

### 13. Reconciliation Status Tracking
**Purpose:** Track reconciliation status per engagement with real-time progress indicators, verdict counts, and export readiness.

**Current Implementation Status:**
- GST engine provides 7 verdict types (Phase 2)
- Manual review interface with audit logging (Phase 2/4)
- Per-evidence export (XLSX/HTML/PDF) (Phase 4)
- Headwise shift detection (Phase 2/4)

**Existing Source Files:**
- `lib/engine/gstr-2b-itc.ts` — ITC engine with 7 verdicts, tolerance, manual review, headwise shift
- `lib/reports/` — Report templates and export engine
- `lib/copilot/guard.ts` — Numeric grounding guard

**Missing Functionality:**
- Real-time reconciliation progress bar per engagement
- Verdict counts per engagement (ITC Availed, Net ITC, Tax Liability, etc.)
- Evidence count per engagement (total/included/excluded)
- Reconciliation completeness indicator (percentage complete)
- Export readiness status (ready/pending/blocked)
- Blocking issues visibility (what's preventing export)
- Comparison view: current vs previous period reconciliation

**Database Dependencies:**
- Engagagement reconciliation status fields
- `Engagement.reconciliationStatus: enum [NOT_STARTED, IN_PROGRESS, COMPLETE, BLOCKED]`
- `Engagement.reconciliationProgress: number` (0-100%)
- `Engagement.verdictCounts: Json` — per-verdict counts (ITC Availed, Net ITC, Tax Liability, etc.)
- `Engagement.evidenceCount: { total, included, excluded }` — evidence counts
- `Engagement.blockingIssues: [string]` — what's preventing completion
- `Engagement.lastReconciliationAt: DateTime` — when last reconciled

**API Requirements:**
- `GET /api/engagements/:id/reconciliation-status` — Get reconciliation status and progress
- `PATCH /api/engagements/:id/reconciliation-status` — Update status/progress (auto-on export trigger)
- `GET /api/engagements/:id/verdict-breakdown` — Get verdict counts per type
- `GET /api/engagements/:id/evidence-count` — Get evidence inclusion/exclusion counts

**Frontend Requirements:**
- Reconciliation progress bar per engagement (0-100%)
- Verdict count display (ITC Availed: X, Net ITC: Y, Tax Liability: Z)
- Evidence count display (total: X, included: Y, excluded: Z)
- Blocking issues list (what's preventing export)
- Export readiness indicator (Ready/Pending/Blocked with reason)
- Comparison view: current period vs previous period

**Authorization Requirements:**
- OWNER/EDITOR: full reconciliation status CRUD under engagement
- VIEWER: read-only reconciliation status
- `requireEngagementRole(engagementId, ['OWNER', 'EDITOR', 'VIEWER'])` for status ops
- Status auto-updated on export trigger (no manual update required)

**Acceptance Criteria:**
- Reconciliation progress bar shows correct % per engagement
- Verdict counts displayed correctly per engagement
- Evidence counts (total/included/excluded) displayed
- Blocking issues visible (e.g., "Manual review pending", "Headwise shift detected")
- Export readiness: Ready when all verdicts + manual review complete; Pending when pending items; Blocked when issues exist
- Comparison view: current period vs previous period side-by-side
- Page loads in < 2 seconds per engagement
- Status auto-updates on export trigger

**Required Tests:**
- `GET /api/engagements/:id/reconciliation-status` — 200, returns status + progress + verdict counts + evidence counts + blocking issues
- `PATCH /api/engagements/:id/reconciliation-status` — 200, auto-updates on export; 403 for unauthorized
- `GET /api/engagements/:id/verdict-breakdown` — 200, returns per-verdict counts
- `GET /api/engagements/:id/evidence-count` — 200, returns total/included/excluded counts
- Progress: 0% when NOT_STARTED; 100% when COMPLETE
- Blocking issues: listed with specific reasons
- Export readiness: correct status based on verdicts + manual review + blocking issues
- Role-based access: OWNER/EDITOR/VIEWER permissions correct
- Unauthenticated access — 401 response

---

### 14. Outstanding Work Indicators
**Purpose:** Firm-wide outstanding work indicators: overdue tasks, pending approvals, SLA expirations, blocked engagements, and filing deadlines.

**Current Implementation Status:**
- No outstanding work indicators system exists
- Activity logging exists (Phase 3) but indicators are separate
- State machine transitions (Phase 4/5) provide some status visibility

**Existing Source Files:**
- Sign-off workflow state machine (Phase 4/5)
- Activity log framework (Phase 3 R034)
- Task model (if exists from earlier phases)

**Missing Functionality:**
- Firm-wide dashboard of outstanding work indicators
- Overdue tasks (due date passed, status ≠ COMPLETED)
- Pending approvals (engagement state transitions awaiting review)
- SLA expirations (tasks/approvals approaching deadline)
- Blocked engagements (reconciliation blocked, export blocked)
- Filing deadlines (upcoming GST filing due dates)
- Priority scoring (weighted sum of overdue/pending/SLA items)
- Drill-down per indicator (click to engagement/task detail)
- Exportable outstanding work report

**Database Dependencies:**
- Prisma queries for outstanding work (no new model needed, uses existing Engagement/Task models)
- `Task.dueDate: DateTime` — for overdue detection
- `Task.status: enum [TODO, IN_PROGRESS, REVIEW, COMPLETED]` — for overdue logic
- `Engagement.currentState: enum [DRAFT, IN_REVIEW, REVIEWED, SIGNED_OFF, ISSUED, COMPLETED]` — for pending approvals
- `Engagement.reconciliationStatus: enum [NOT_STARTED, IN_PROGRESS, COMPLETE, BLOCKED]` — for blocked engagements
- `Filing.dueDate: DateTime` — for filing deadline indicators
- Aggregation queries for firm-wide counts

**API Requirements:**
- `GET /api/firm/outstanding-work` — Firm-wide outstanding work indicators with counts and lists
- `GET /api/engagements/:id/outstanding` — Engagement-specific outstanding work
- `GET /api/tasks/overdue` — Overdue tasks list
- `GET /api/engagements/pending-approvals` — Pending approvals list
- `GET /api/filings/upcoming` — Upcoming filing deadlines

**Frontend Requirements:**
- Firm dashboard outstanding work widget (counts + quick links)
- Overdue tasks list with due date and assignee
- Pending approvals list with state transition needed
- SLA expiration countdown (days/hours remaining)
- Blocked engagements list with reason
- Filing deadlines calendar view
- Drill-down: click indicator → engagement/task detail page
- Priority scoring visual (weighted sum displayed)

**Authorization Requirements:**
- OWNER: full outstanding work view and management for firm
- EDITOR: outstanding work view under firm
- VIEWER: read-only outstanding work indicators
- `requireOrganizationRole(ctx, firmId, ['OWNER', 'EDITOR', 'VIEWER'])` for outstanding work ops

**Acceptance Criteria:**
- Firm dashboard widget: counts of overdue tasks, pending approvals, SLA expirations, blocked engagements, filing deadlines
- Overdue tasks: due date passed + status ≠ COMPLETED → listed with assignee and days overdue
- Pending approvals: engagements not in COMPLETED state → listed with needed state transition
- SLA expirations: tasks/approvals within 48h of deadline → highlighted with countdown
- Blocked engagements: reconciliationStatus = BLOCKED → listed with blocking issue
- Filing deadlines: upcoming GST filing due dates → listed with days remaining
- Priority scoring: weighted sum displayed (e.g., "3 high-priority items")
- Drill-down: click indicator → detail page (engagement/task)
- Page loads in < 2 seconds
- Priority scoring: e.g., URGENT=10, HIGH=7, MEDIUM=4, LOW=1 × count

**Required Tests:**
- `GET /api/firm/outstanding-work` — 200, returns counts + lists for all 5 indicator types + priority score
- `GET /api/tasks/overdue` — 200, returns tasks with dueDate passed + status ≠ COMPLETED
- `GET /api/engagements/pending-approvals` — 200, returns engagements not in COMPLETED state
- `GET /api/filings/upcoming` — 200, returns filings with dueDate within next 30 days
- Overdue detection: dueDate passed + status ≠ COMPLETED → highlighted
- SLA expiration: within 48h of deadline → countdown displayed
- Blocked engagements: reconciliationStatus = BLOCKED → listed with issue
- Filing deadlines: dueDate within next 30 days → listed with days remaining
- Priority scoring: weighted sum displayed (URGENT×10 + HIGH×7 + MEDIUM×4 + LOW×1)
- Drill-down: click → engagement/task detail page
- Role-based access: OWNER/EDITOR/VIEWER permissions correct
- Unauthenticated access — 401 response

---

## Summary of Requirements by Category

| Category | Status | Priority |
|---|---|---|
| Centralized firm dashboard | ❌ Not started | P0 (must have) |
| Client management (multiple GSTINs) | ❌ Not started | P0 (must have) |
| Multiple GSTINs per client | ❌ Not started | P0 (must have) |
| Engagement management | ❌ Not started | P0 (must have) |
| Staff and role management | ❌ Not started | P1 (should have) |
| Task assignment | ❌ Not started | P1 (should have) |
| Reviewer workflows | ❌ Not started | P1 (should have) |
| Approval queues | ❌ Not started | P1 (should have) |
| Partner-level oversight | ❌ Not started | P2 (could have) |
| Client-specific data isolation | ✅ Already implemented (app-layer) | P0 (verify + enhance with PostgreSQL RLS) |
| Engagement activity history | ❌ Not started | P1 (should have) |
| Notifications | ❌ Not started | P1 (should have) |
| Reconciliation status tracking | ❌ Not started | P1 (should have) |
| Outstanding work indicators | ❌ Not started | P1 (should have) |

**Key Dependencies (must be complete before Phase 6 start):**
- ✅ Phase 0: Infrastructure verified (183/183 tests pass, TypeScript clean, lint clean)
- ✅ Phase 1: Security & DPDP verified (RLS_ENABLED=true, boot assertion, consent routes)
- ✅ Phase 2: GST Engine verified (26/26 tests pass, 5/5 acceptance criteria)
- ✅ Phase 3: Reproducibility verified (Snapshot framework R031-R035, comparison API)
- ✅ Phase 4: Professional Reporting verified (9/10 templates + exports, disclaimers)
- ✅ Phase 5: Tally + India Accounting verified (DSC integration, Tally >95% mapping, 34/34 tests)
- ✅ RLS_ENABLED=true + tenancy audit clean (0 unwrapped files)
- ✅ Application-layer tenant isolation already enforced (153 files, 0 unwrapped)

**Production Safety:**
- `ALLOW_INSECURE_PROD_TRANSPORTS=true` in `.env` (required for production boot with current transport config)
- `RLS_ENABLED=true` requires PostgreSQL + query layer for full enforcement; application-layer isolation on SQLite is sufficient for development
- `assertRlsEnforcement()` boot assertion enforces safe configs at production startup
- Cross-tenant data isolation verified at application layer; PostgreSQL RLS adds database-layer enforcement on production deployment

---
*Product requirements specification drafted November 24, 2026. All prerequisites verified complete. Pending implementation in Phase 6 sprints.*
