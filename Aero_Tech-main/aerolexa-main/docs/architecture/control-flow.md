---
owner: platform-architecture
lastReviewed: 2026-12-23
status: current
evidence: app/, lib/server/, lib/engine/, middleware.ts
---

# Control Flow — Ledgerly / Aerolexa

This document describes how work moves through the app. Use it when you add a
feature, debug a request, or change a background job. The folder rules live in
[app-structure.md](./app-structure.md).

## 1. Layers

| Layer | Where | Job | Must not do |
|---|---|---|---|
| Edge gate | `middleware.ts` | Request ID, CSP nonce, security headers, signed-cookie check, protected-route redirect. | Query the database or replace route-level session checks. |
| UI | `app/(app)/`, `app/portal/`, `app/client/`, public pages, `components/` | Render pages and forms. Call API routes. | Import server-only modules or Prisma into client components. |
| API transport | `app/api/**/route.ts` | Auth, input validation, feature gate, call one server service, return the standard envelope. | Hold long business logic or call Prisma directly when a server service exists. |
| Server services | `lib/server/` | Tenant checks, orchestration, database access, adapters, jobs, mail queue. | Put pure math or tax rules here when a `lib/engine/` module fits. |
| Domain engines | `lib/engine/` | Pure calculations, validation, parsers, state machines, connectors. | Read request objects, env directly, or query the database. |
| Data | `prisma/`, `lib/db.ts`, `lib/server/tenant-db.ts` | Schema, migrations, Prisma client, tenant-scoped transactions. | Run tenant queries without a tenant scope unless marked global-operator. |
| Background | `lib/server/scheduler.ts`, workers, `scripts/worker.mts` | Scheduled sweeps, queued jobs, document processing, outbox delivery. | Throw out of one sweep and kill the whole scheduler tick. |
| Adapters | `lib/server/*` + `lib/engine/*` | Env-gated portal, OCR, signing, notice, payment, mail integrations. | Pretend a simulation or working document is a live portal result. |

## 2. Standard request control flow

```mermaid
flowchart LR
  C[Browser or API client] --> M[middleware.ts]
  M --> R[app/api/**/route.ts]
  R --> A[requireAuth / getAuth]
  A --> V[Zod parse + size limits]
  V --> F[Feature / plan gate]
  F --> S[lib/server service]
  S --> T[withTenantDb / withTenant]
  T --> P[(Prisma / PostgreSQL or SQLite)]
  S --> E[lib/engine pure logic]
  S --> X[Env-gated adapter]
  S --> O[ok / toErrorResponse]
  O --> C
```

### 2.1 Edge gate (`middleware.ts`)

1. Build or reuse `x-request-id`.
2. Generate a CSP nonce and attach `x-csp-nonce`.
3. Verify the session cookie signature with the shared JWT issuer/audience.
4. Redirect anonymous visitors from protected prefixes to `/login?next=...`.
5. Redirect signed-in users away from public-only auth pages.
6. Apply security headers to every response.

The middleware does **not** check session revocation. Server components and
route handlers call `getAuth()` / `requireAuth()` in `lib/auth/guard.ts`; that
check loads the user and rejects revoked sessions.

### 2.2 Route transport

Preferred App Router shape:

1. `const ctx = await requireAuth()` (or `getAuth()` for optional auth).
2. Read input with `readJsonBody()` / route params / query string.
3. Validate with a Zod schema. Invalid input becomes `400 VALIDATION` through
   `toErrorResponse()`.
4. Resolve role or engagement access with `requireOrgRole`,
   `requireEngagementRole`, or a service-level scope helper.
5. Call one function in `lib/server/`.
6. Return `ok(data, { capability })` or throw `ApiError`.

Some older routes still use a Pages Router handler wrapped with `legacyRoute`
from `lib/server/app-route-adapter.ts`. New routes should use the App Router
form directly.

### 2.3 Envelope and errors

From `lib/server/api.ts`:

- Success: `{ ok: true, data, meta?: { capability } }`
- Failure: `{ ok: false, error: { code, message, details? } }`
- `ok()` adds `X-Request-ID`.
- `toErrorResponse()` maps `ApiError`, `ZodError`, Prisma errors, and unknown
  errors to one shape.

Capability metadata in `lib/compliance/capability.ts` says what actually
produced a compliance result. Never label a mock, simulation, or internal
reference as live.

### 2.4 Tenancy

- `withTenantDb(ctx, (db) => ...)` derives workspace/organization ids from the
  auth context and sets transaction-local RLS GUCs on PostgreSQL.
- `withTenant(id, (tx) => ...)` is for a known workspace id.
- Missing tenant id fails closed.
- Some cross-tenant scheduler/count queries use Prisma directly. Each such file
  carries `TENANCY_GLOBAL_MARKER: tenancy-audit: global-operator` with a reason.
  Keep that list small and audited.

### 2.5 Environment and adapters

- Read env only through `serverEnv()` from `lib/env.ts`. Add new variables to
  the schema and `.env.example` in the same change.
- Live external calls need a configured URL/token. When config is missing,
  return a readable `503` or a clearly labelled working-document/simulation
  result. Never silently fake a portal acceptance.
- Simulation and working paths keep `simulated: true` or the matching
  `referenceKind` in capability metadata.

## 3. Feature flow catalog

### 3.1 Sign-in and session

1. Auth route validates credentials or magic link.
2. Session cookie is signed (JWT issuer `aerolexa`, audience `aerolexa-web`).
3. Middleware checks cookie signature for page routing.
4. `getAuth()` loads user, workspace, organization, role, and checks session
   revocation.
5. `requireAuth()` throws `401 UNAUTHENTICATED` when missing.

Key files: `middleware.ts`, `lib/auth/guard.ts`, `lib/auth/session.ts`.

### 3.2 Document upload and processing

**Portal upload path**

1. Firm creates a portal link or client signs in to the portal.
2. Client starts a chunked session: `POST /api/portal/[token]/uploads/sessions`.
3. Client appends chunks: `POST /api/portal/[token]/uploads/sessions/[sessionId]/chunks`.
4. Client completes the session: `POST .../complete`. The service validates the
   assembled file, stores it, and enqueues a document processing job.
5. Status is read from the session/status route.

**Firm reprocess path**

1. Firm calls `.../documents/[documentId]/reprocess` or reads
   `.../documents/processing`.
2. `lib/server/document-jobs.ts` enqueues or retries the job.

**Worker path**

1. `scripts/worker.mts` starts the job worker, document worker, mail outbox
   worker, and scheduler (when enabled).
2. `lib/server/document-worker.ts` claims due jobs through
   `claimDueDocumentJobs()` with lease recovery for crashed workers.
3. `drainDocumentJobs()` runs extraction/OCR, writes chunks/search records, and
   updates the job state.
4. `documentProcessingOverview()` reports queue progress for the UI.

Key files: `lib/server/document-jobs.ts`, `lib/server/document-worker.ts`,
`lib/server/document-chunks.ts`, `lib/engine/document-jobs.ts`,
`lib/server/document-search.ts`, `lib/server/document-versions.ts`,
`lib/server/document-audit.ts`.

### 3.3 Mobile invoice capture and OCR

1. `POST /api/mobile/invoice-capture` accepts OCR text from the device, or an
   image/PDF payload when OCR is enabled.
2. `prepareInvoiceCaptureText()` in `lib/server/mobile-capture.ts` enforces MIME
   and size limits.
3. Disabled OCR returns `422 OCR_REQUIRED`; it does not guess.
4. Local provider (`OCR_PROVIDER=tesseract`): `lib/engine/ocr/adapters.ts` uses
   local tesseract data in `data/tessdata` (or `OCR_LANG_PATH`). For PDFs it
   renders pages to PNG locally with `pdf-to-png-converter`, then OCRs each page.
5. HTTP provider (`OCR_PROVIDER=http`): requires `OCR_CONSENT_RECORDED=true` and
   sends the file to `OCR_HTTP_URL`.
6. `extractInvoiceFields()` extracts fields; the response carries OCR
   provenance (`provider`, `modelVersion`, `language`, `confidence`,
   `pageCount`).

Key files: `app/api/mobile/invoice-capture/route.ts`, `lib/server/mobile-capture.ts`,
`lib/engine/ocr/adapters.ts`, `lib/engine/ocr/provider-port.ts`.

### 3.4 Bank statement ingestion and auto-match

1. `lib/engine/connectors/bank-statement.ts` parses CSV, Excel, or PDF.
2. PDF first tries the text layer. If no text exists, `ocrPdfText()` runs when
   OCR is enabled: local tesseract renders pages first; HTTP OCR sends the PDF
   directly.
3. Parsed rows are normalized to `BankTransaction`.
4. Bank feed transactions and book entries are matched by
   `autoMatchBankTransactions` in `lib/server/bank-feeds.ts`, triggered from
   the bank-feeds route action.

Key files: `lib/engine/connectors/bank-statement.ts`, `lib/server/bank-feeds.ts`.

### 3.5 GST return preparation and filing

1. Invoices and books data feed `lib/engine/gst-returns.ts` (GSTR-1 buckets,
   GSTR-3B reconciliation, GSTR-9 annual summary) and `lib/engine/gst-filing.ts`.
2. `app/api/books/[id]/gst-filing/route.ts` handles:
   - `action=gstr3b` preparation,
   - `action=gstr9` annual return,
   - `action=campaigns`,
   - `action=gateway-health`,
   - gateway preflight/submission.
3. Gateway selection lives in `lib/engine/filing/gateway.ts`:
   - `reference` (internal reference),
   - `simulation` (sandbox-shaped responses, clearly labelled),
   - `live` (credential-gated GstnIrpGateway / ItdEfilingGateway).
4. Live mode requires the `FILING_*` credentials checked at boot in `lib/env.ts`.
5. Filing proofs and acknowledgement reconciliation sit in
   `lib/server/filing-reconciliation.ts` and the filing-proof routes.

Key files: `lib/engine/gst-returns.ts`, `lib/engine/gst-filing.ts`,
`lib/engine/filing/gateway.ts`, `app/api/books/[id]/gst-filing/route.ts`.

### 3.6 E-invoice IRN generation

1. `app/api/e-invoicing/generate/route.ts` reads the invoice.
2. `issueEInvoice()` in `lib/server/e-invoicing.ts` builds the IRN input.
3. With `FILING_GATEWAY=live` and `FILING_CHANNEL=irp-irn`, it submits through the
   IRP gateway and stores the GSTN-issued IRN/acknowledgement.
4. With `simulation`, it stores an IRN marked `simulated-irn` and does not claim
   portal submission.
5. Default reference mode uses the internal SHA-256 reference with warnings.
6. Status is read at `app/api/e-invoicing/status/[irn]/route.ts`.

Key files: `lib/server/e-invoicing.ts`, `lib/engine/filing/irp.ts`.

### 3.7 DSC signing, validation, and revocation

**Signing**

1. `POST /api/dsc/sign` computes the PDF SHA-256 digest.
2. If `FILING_SIGNING_URL`, `FILING_SIGNING_TOKEN`, and `FILING_SIGNING_USER` are
   set, `lib/server/dsc-signer.ts` posts the digest to the signing service and
   returns a detached RSA/SHA-256 signature.
3. Partial configuration returns `503 DSC_NOT_CONFIGURED`.
4. With no configuration, the response returns `vendor: "mock"`,
   `simulated: true`, and no signature.

**Validation and revocation**

1. `GET/POST /api/dsc/validate` builds the certificate report through
   `buildDscStatus()` in `lib/server/dsc-status.ts`.
2. When `DSC_REVOCATION_URL` is set, `checkDscRevocation()` asks the provider and
   `applyDscRevocation()` merges the result.
3. A failed provider call is reported as "not checked", never "not revoked".
4. Sign-off workflow (`lib/server/signoff-workflow.ts`) uses its configured DSC
   provider when the signing env vars are present, otherwise mock provider.

Key files: `lib/server/dsc-signer.ts`, `lib/server/dsc-status.ts`,
`app/api/dsc/sign/route.ts`, `app/api/dsc/validate/route.ts`.

### 3.8 GST notice sync and workflow

1. `POST /api/gst/notices/sync` calls `syncGstNotices()` in
   `lib/server/gst-notice-sync.ts`.
2. It fetches `GST_NOTICE_SYNC_URL`, parses the payload with
   `parsePortalNoticePayload()` (array or `{ notices: [...] }`).
3. `portalNoticeToRow()` converts rupee amounts to integer paise and normalizes
   notice type, authority level, status, and priority.
4. Notices are upserted by `(workspaceId, gstin, noticeNumber)`; existing
   workflow status, priority, and assignee are preserved.
5. Missing `GST_NOTICE_SYNC_URL` returns `503 GST_NOTICE_SYNC_NOT_CONFIGURED`;
   gateway failure returns `502`.
6. Firms can also enter notices manually through the notices routes.

Key files: `lib/server/gst-notice-sync.ts`, `lib/server/gst-notices.ts`,
`lib/engine/gst-notice-workflow.ts`, `app/api/gst/notices/`.

### 3.9 Compliance calendar and nudges

1. `lib/server/compliance-calendar.ts` reads each engagement's stored profile
   (or conservative defaults) and builds tasks with the pure engine in
   `lib/engine/compliance-calendar.ts`.
2. Firm-recorded `filed` / `waived` states merge into each task's state.
3. Manual nudge: `POST /api/organization/compliance/nudges` builds a digest with
   `buildNudgeDigest()` and queues it in `MailOutbox`.
4. Automatic nudge: `runDueComplianceNudges()` runs from the scheduler. It
   selects active engagements with an active portal account, removes filed and
   waived tasks, builds one digest per portal email when tasks are overdue or
   inside `COMPLIANCE_NUDGE_LOOKAHEAD_DAYS`, and skips emails already nudged
   inside `COMPLIANCE_NUDGE_INTERVAL_DAYS`.
5. `startMailOutboxWorker()` in `lib/server/mail-outbox.ts` drains the queue with
   retries and exponential backoff.

Key files: `lib/server/compliance-calendar.ts`, `lib/server/compliance-nudges.ts`,
`lib/server/compliance-auto-nudge.ts`, `lib/server/mail-outbox.ts`.

### 3.10 Document request chase

1. A firm creates a client document request with a due date and client email.
2. Manual reminder: `recordReminder()` in `lib/server/document-requests.ts`.
3. Automatic chase: `runDueDocumentChases()` from `lib/server/document-chase.ts`
   selects open `requested` requests due within
   `DOCUMENT_CHASE_LOOKAHEAD_DAYS` and not reminded inside
   `DOCUMENT_CHASE_INTERVAL_DAYS`, then calls `recordReminder()`.
4. Selection is pure (`selectRequestsForChase`) and tested separately.

### 3.11 Scheduler tick (`lib/server/scheduler.ts`)

Each enabled tick runs these sweeps in order, each isolated in its own
`try/catch` so one failure does not stop the rest:

1. Due scheduled-report runs (`findDueSchedules` / `claimSchedule`).
2. Due alert checks (`runDueAlertChecks`).
3. Retention sweep (`maybeRunRetentionSweep`).
4. Filing credential monitor (`runFilingCredentialCheck`).
5. Filing reminders and escalations (`runFilingAutomation`).
6. Document request chase (`runDueDocumentChases`).
7. Automatic compliance nudges (`runDueComplianceNudges`).
8. Filing acknowledgement reconciliation (`reconcileFilingAcknowledgements`).

Scheduled reports use the durable `JobQueue` when `JOB_WORKER_ENABLED=true`.

### 3.12 Workers and queues

`scripts/worker.mts` starts:

- `startJobWorker()` — durable `JobQueue` jobs (for example scheduled reports).
- `startDocumentWorker()` — document processing jobs with leases and recovery.
- `startMailOutboxWorker()` — outbound mail retries.
- `maybeStartScheduler()` — the scheduler tick when `SCHEDULER_ENABLED=true`.

Graceful shutdown stops claiming new work, finishes the in-flight batch, and
marks the heartbeat stopped. `startWorkerHeartbeat("job-worker")` records that a
worker is alive.

### 3.13 Billing and payments

1. `POST /api/billing/checkout` creates a Razorpay order and stages a due
   invoice.
2. `POST /api/billing/verify` checks the Razorpay signature and activates the
   subscription.
3. `POST /api/billing/webhook` verifies the webhook signature and handles
   subscription events, dunning, grace period, and downgrade.
4. Manual payment reference flow is in `app/api/billing/manual`.
5. All billing logic lives in `lib/server/billing.ts`.

Without Razorpay keys, checkout fails with a readable configuration error; the
manual payment path remains available.

### 3.14 Client portal

1. Firm creates a portal link (`createPortalLink`) or client portal account.
2. Portal requests resolve the raw token/hash in `lib/server/client-portal.ts`.
3. Portal snapshot returns invoices, compliance status, deliverables, and
   uploads for that engagement.
4. Portal uploads go through validation, chunked sessions, storage, and document
   job enqueue.
5. Portal invoice payment uses the same billing gateway; filing approval writes
   the approval record and receipt.

Key files: `lib/server/client-portal.ts`, `app/portal/`, `app/api/portal/`.

### 3.15 Offline and PWA

1. `public/sw.js` caches GET `/api/*` responses network-first.
2. When the network fails, it serves a snapshot with
   `X-Ledgerly-Offline: snapshot` and the capture time.
3. Credential and streaming endpoints are excluded from the cache.
4. The UI should show offline/snapshot state from that header, not hide it.

## 4. Rules for a new control flow

1. Define the domain shape in `lib/engine/` if it is pure logic.
2. Add a server service in `lib/server/` with tenant scope and permissions.
3. Add a thin route in `app/api/` that validates input and calls the service.
4. Add env vars to `lib/env.ts` and `.env.example`.
5. Add capability metadata when the result is compliance-related.
6. Add the feature to `lib/features/registry.ts`, then run
   `npm run features:generate`.
7. Add focused unit tests next to similar tests in `__tests__/unit/`.
8. Run focused Jest, `npm run typecheck`, and `npm run tenancy:audit`.
