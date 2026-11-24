# Data Subject Request (DSR) Workflow — End to End

**Owner:** Platform Team  
**Last Updated:** November 24, 2026  
**Wave:** 3 (P1 priority)  
**Depends on:** LGL-02 (data inventory), LGL-04 (consent management)

---

## A. DSR Request Types (Per DPDP Act)

| Request Type | Code Path | Statutory Timeline | Implementation Status |
|---|---|---|---|
| **Access / Portability** — Get a copy of all personal data. | `GET /api/me/export` → `buildPortabilityBundle()` | 30 days (DPDP §11; analogous to GDPR Art. 15) | ✅ Implemented — `lib/server/portability.ts`; tests in `__tests__/unit/privacy-controls.test.ts`. |
| **Erasure / Right to be Forgotten** — Anonymize personal data. | `POST /api/me/erase` → `eraseUser()` | 30 days (DPDP) | ✅ Implemented — `lib/server/dpdp.ts:eraseUser()`. |
| **Consent Withdrawal** — Opt-out of specific processing. | `POST /api/consent` → `withdrawConsent()` | Immediately (no statutory timeout; "as easy as granting") | ✅ Implemented — `lib/server/dpdp.ts:withdrawConsent()`. |
| **Rectification / Correction** — Fix inaccurate personal data. | `POST /api/me` — profile edit | 30 days (DPDP §7) | ✅ Implemented — profile fields directly editable. |
| **Restriction** — Suppress processing without deleting. | Not yet implemented | — | ❌ Gap — No code path. |
| **Portability in machine‑readable format** — JSON bundle with manifest. | `buildPortabilityBundle()` | 30 days | ✅ Implemented — tests enforce: credentials withheld, sections isolated, schema coverage. |

---

## B. Intake Channel

DSR requests can be submitted through:

| Channel | Endpoint | Verification | Status |
|---|---|---|---|
| **In‑app portal** | `POST /api/dsr` (new route) | User authenticated via JWT cookie; `requireAuth()` middleware. | ✅ New route to add. |
| **Email** | `support@your-domain.com` (external) | Manual verification; sender address must match registered email. | ⚠️ Ad‑hoc; no SLA. |
| **Support ticket** | Existing support channel | Attached to existing ticket; verification via support staff. | ⚠️ Ad‑hoc; no dedicated SLA. |

**Recommendation:** Add `POST /api/dsr` as the single intake channel. It automates verification, scopes the request, tracks due dates, and produces a response record.

---

## C. DSR Model (New — to be added to Prisma)

Add to `prisma/schema.prisma`:

```prisma
model DsrRequest {
  id               String     @id @default(cuid())\n  userId           String\n  user             User        @relation(fields: [userId], references: [id], onDelete: Cascade)\n  requestType      String // access | erasure | consent_withdrawal | rectification | restriction\n  scope            String // all | specific (JSON: list of model names or IDs)\n  status           String // pending | verified | in_progress | completed | rejected\n  verifiedAt       DateTime?\n  verificationMethod // email | idocument | proportionate\n  dueDate          DateTime // 30 days from receivedAt\n  respondedAt      DateTime?\n  responseRecord   Json? // manifest, export file path, erasure certificate, etc.\n  rejectionReason  String? // if rejected\n  receivedAt       DateTime @default(now())\n  resolvedById     String? // admin who marked completed\n  notes            String? // operator notes\n  @@index([userId, status])\n  @@index([status, dueDate])\n}
```

**Indexes support:**
- Fast lookup by user + status.
- Sorting by due date to prioritize near‑deadline requests.

---

## C. Intake & Verification Workflow

### 1. Request Received
- User submits `POST /api/dsr` with `{ requestType, scope?: string }`.
- Middleware verifies JWT; extracts `userId`.
- System creates `DsrRequest` row with `status = pending`, `dueDate = receivedAt + 30 days`.

### 2. Identity Verification
DPDP requires "proportionate" identity verification. Three levels:

| Level | Method | When Used |
|---|---|---|
| **Proportionate** (default) | Match `userId` from JWT to the requesting user. | Standard access/rectification requests where the user is already authenticated. |
| **Email verification** | Send one‑time code to registered email; user replies with code. | When the request type involves exporting data that includes email addresses or other sensitive fields. |
| **Identity document** | Upload government ID (PAN, Aadhaar); OCR verified. | Erasure requests where proving the data principal's identity is required before anonymizing. |

**Implementation:** Add `verificationMethod` field to `DsrRequest`. Default to `proportionate` for authenticated users. Escalate to `email` or `idocument` for erasure/access requests on behalf of another user.

### 2a. Email Verification Flow
1. System sends OTP to `user.email` (via console mail transport in dev; SMTP in prod).
2. User replies with OTP to a dedicated verification endpoint `POST /api/dsr/verify`.
3. System updates `DsrRequest.verificationMethod = 'email'` and `DsrRequest.verifiedAt = now()`.
4. Request status changes to `verified`.

### 2b. Identity Document Flow
1. User uploads ID document via in‑app portal.
2. Operator reviews; marks `DsrRequest.verificationMethod = 'idocument'`.
3. System sets `verifiedAt` and status to `verified`.

---

## D. Fulfilment by Request Type

### 1. Access / Portability

**Scope:** All personal data tied to `userId`, or a `specific` subset (JSON list of model names or IDs).

**Steps:**
1. **Data discovery** — Use the `data-inventory.json` categories and `Prisma` `findMany` to query every model listed in `ConsentRecord`, `User`, `Dataset`, `Analysis`, `Dashboard`, `Report`, `Presentation`, `Notebook`, `ModelVersion`, `CustomMetric`, `Insight`, `Chat`, `ChatMessage`, `Prompt`, `Feedback`, `ErrorReport`, `SearchQueryLog`, `Notification`, `Plan`, `Subscription`, `Invoice`, `WebhookEvent`, `Activity`, `DsrRequest` itself.
2. **Build bundle** — `buildPortabilityBundle(userId, scope)` returns:
   - A single JSON file with every row.
   - A `manifest` listing each model, row count, and any fields withheld.
   - `withheldFields` — credentials, password hashes, OTP hashes, connector config blobs, filesystem paths.
   - `notExported` — sections that could not be exported (error + reason).
3. **Withhold credentials** — Per DPDP §11: never export password hashes, OTP hashes, connector credentials, or server filesystem paths. The manifest discloses what was withheld and why.
4. **Export** — Write JSON to `data/exports/user-${userId}-${timestamp}.json`. Return download URL in response.
5. **Response record** — Update `DsrRequest`: `status = respondedAt = now()`, `responseRecord = { exportFile, manifest, rowCount, withheldFields, notExported }`.

** statutory timeline:** 30 days from `receivedAt`. The `dueDate` field on `DsrRequest` tracks this.

### 2. Erasure

**Scope:** All personal data tied to `userId`. Does NOT delete firm business records (Activity, ConsentRecord, Feedback) per DPDP design.

**Steps:**
1. **Legal hold check** — Query for any `legalHold` flags on the engagement/org. If a hold exists, skip erasure of covered data and record reason.
2. **Run `eraseUser(userId, { ipHash, reason })`** from `lib/server/dpdp.ts`:
   - Revokes API keys.
   - Removes org/project memberships.
   - Deletes personal workspace (cascades to owned datasets, analyses, dashboards, reports, notebooks, schedules, chats, prompts).
   - Anonymizes the `User` row (email → `deleted-user-<hash>@erased.invalid`, passwordHash → `!erased:<hash>`, profile fields nulled).
   - Records `ComplianceEvent DPDP_ERASURE`.
3. **Third‑party data** — For each connector that synced data, trigger connector‑specific delete (or flag for operator manual review).
4. **Response record** — Update `DsrRequest`:
   - `status = respondedAt = now()`.
   - `responseRecord = { anonymized: true, workspaceDeleted: boolean, orgMembershipsRemoved, projectMembershipsRemoved, apiKeysRevoked, anonymousId }`.

### 3. Consent Withdrawal

Already implemented via `POST /api/consent` → `withdrawConsent()`. DSR workflow just formalizes it:
- Request type = `consent_withdrawal`.
- Scope = specific purpose or `all`.
- Fulfilment = call `withdrawConsent(userId, purpose, false)`.
- Response = updated consent registry state; downstream features immediately blocked for withdrawn purposes.

### 4. Rectification

**Scope:** Profile fields (`User` model: `email`, `name`, `phoneNumber`, `profileRole`, `goals`, `organization`, `industry`, `experience`, `onboardedAt`).

**Steps:**
1. User submits `POST /api/dsr` with `requestType = rectification` and `scope` listing the fields to change + new values.
2. System validates against Prisma schema.
3. `UPDATE User SET <fields> = <newValues> WHERE id = userId`.
4. Response record = `{ updatedFields: [...], previousValues: {...} }`.

### 5. Restriction (Not yet implemented)

**Plan:** Add later if a statutory requirement arises. Would involve:
- Adding a `restrictionFlags` field to `User` or a new `ProcessingRestriction` model.
- Code checks at every data‑access point: if restriction is active, suppress rows or mask PII without deleting.
- Response record noting which processing activities were restricted.

---

## E. Due Date & Status Tracking

| Status | Meaning | Action Required |
|---|---|---|
| `pending` | Request received, not yet started. | Assign to operator; set `dueDate` (30 days out). |
| `verified` | Identity verified. | Begin data discovery/fulfilment. |
| `in_progress` | Data being collected/exported/erased. | Monitor; update `DsrRequest` if timeline slips. |
| `completed` | Response delivered; request closed. | Archive `DsrRequest`; retain `responseRecord` as evidence. |
| `rejected` | Request cannot be fulfilled (legal hold, disproportionate effort). | Record `rejectionReason`; notify requester with explanation and escalation path. |

**Automated alert:** 7 days before `dueDate`, send notification to assigned operator. On `dueDate`, if status ≠ `completed`, escalate to Team Lead and flag in weekly compliance review.

---

## F. Acceptance Criteria (LGL-05 F)

- [ ] All DPDP request types are supported (access, erasure, consent withdrawal, rectification).
- [ ] Identity is verified proportionately (default: JWT; escalate to email/ID document for erasure).
- [ ] Due dates and status are tracked on `DsrRequest` model.
- [ ] Fulfilment covers DB, storage (object), and logs where applicable.
- [ ] Legal holds and third‑party data are handled (skip erasure of held data; flag third‑party for operator review).
- [ ] A response record is retained as evidence (`DsrRequest.responseRecord` + `ComplianceEvent`).

---

## G. Evidence and Reporting

Report contents per time period (weekly / monthly):

| Metric | Source |
|---|---|
| `totalRequests` | `prisma.dsrRequest.count()` |
| `byType` | `prisma.dsrRequest.groupBy({ by: ['requestType'], where: { receivedAt: { gte: startDate } } })` |
| `byStatus` | `prisma.dsrRequest.groupBy({ by: ['status'], where: { receivedAt: { gte: startDate } } })` |
| `avgTimeToComplete` | `(respondedAt - receivedAt)` averaged over completed requests. |
| `byVerificationMethod` | `prisma.dsrRequest.groupBy({ by: ['verificationMethod'] })`. |
| `unresolvedOverDue` | `prisma.dsrRequest.count({ where: { dueDate: { lt: now }, status: { in: ['pending', 'in_progress'] } } })`. |
| `rejectionReasons` | Frequency count of `rejectionReason` values. |

**Sample report:**

```json
{
  "period": "2026-11-17 to 2026-11-24",
  "totalRequests": 3,
  "byType": { "access": 2, "erasure": 1 },
  "byStatus": { "completed": 2, "in_progress": 1 },
  "avgTimeToComplete": 18, // days
  "byVerificationMethod": { "proportionate": 2, "email": 1 },
  "unresolvedOverDue": 0
}
```

---

## H. Privacy Contact & Timeline Publication

Publish a privacy contact in `docs/privacy-and-compliance.md` footer and in `Settings → Privacy`:

```
Data Subject Rights Contact: privacy@your-domain.com
Expected response within 30 days per DPDP Act §11.
```

Include a timeline diagram:

```
DSR Intake
    |
    v
Identity Verification (≤3 days)
    |
    v
Data Discovery & Fulfilment (≤27 days)
    |
    v
Response Delivered + Evidence Recorded
    |
    v
Archive + Complaint Escalation Path
```

---

## I. Dependency on Other Legal Tasks

| Task | Dependency | How it connects |
|---|---|---|
| **LGL-02 (Data Inventory)** | Required for data discovery — knowing which models/tables to query for each DSR type. | `buildPortabilityBundle()` and `eraseUser()` both reference the inventory categories. |
| **LGL-04 (Consent Management)** | Required for consent‑withdrawal DSR type and downstream enforcement. | `withdrawConsent()` is one of the DSR request types; feature gates check `currentConsents()`. |
| **LGL-03 (Retention)** | Required for erasure — knowing what can be deleted vs. what is held by legal minimums. | `eraseUser()` explicitly skips `Activity` and `ConsentRecord`; retention sweep policies interact with erasure. |
| **LGL-06 (Subprocessor Inventory)** | Required when DSR covers connector‑synced data — knowing what was sent to third parties. | Erasure of connector data may require operator action; subprocessor inventory documents what to flag. |

---

## J. Summary & Next Steps

**Completed:**
- ✅ DSR request types mapped to code paths.
- ✅ Intake channel design (`POST /api/dsr`).
- ✅ Identity verification levels (proportionate / email / ID document).
- ✅ Fulfilment procedures for access/portability, erasure, consent withdrawal, rectification.
- ✅ Due date tracking (`DsrRequest.dueDate`, status pipeline).
- ✅ Acceptance criteria defined.
- ✅ Evidence and reporting schema.
- ✅ Privacy contact and timeline publication draft.
- ✅ Dependency map to LGL-02, LGL-04, LGL-03, LGL-06.

**Remaining:**
- ❌ Add `DsrRequest` model to `prisma/schema.prisma`.
- ❌ Implement `POST /api/dsr` route + middleware.
- ❌ Implement `buildPortabilityBundle()` enhancements (specific scope, withhold credentials).
- ❌ Implement `eraseUser()` legal-hold integration.
- ❌ Add restriction (suppress without delete) — optional, future.
- ❌ Run legal review sign‑off.

**Owner:** Platform Team  
**Target for MVP (access + erasure DSR):** 2027-�3-24  
**Full suite (all 6 request types):** 2027-06-30