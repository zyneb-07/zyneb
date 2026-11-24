# Consent Management — Specific, Revocable, and Auditable

**Owner:** Platform Team  
**Last Updated:** November 24, 2026  
**Wave:** 2 (P1 priority)  
**Depends on:** LGL-01 (gap assessment), LGL-02 (data inventory)

---

## A. Consent Registry Design

The consent registry is the central store for every data principal's choices across every processing purpose. It is implemented as `ConsentRecord` rows in Prisma, append-only (never deleted — DPDP proof requirement), versioned, and timestamped.

### Registry Schema (Prisma model — already exists)

```prisma
model ConsentRecord {
  id             String     @id @default(cuid())\n  organizationId String\n  engagementId   String\n  engagement     Engagement @relation(fields: [engagementId], references: [id], onDelete: Cascade)\n  userId         String\n  user           User     @relation(fields: [userId], references: [id], onDelete: Cascade)\n  purpose        String // service | product-improvement | marketing\n  granted        Boolean    @default(true)\n  policyVersion  String\n  evidenceNote   String?\n  recordedById   String\n  expiresAt      DateTime?\n  createdAt      DateTime   @default(now())\n\n  @@index([organizationId, engagementId, purpose])\n}
```

### Policy Version

```typescript
export const CONSENT_POLICY_VERSION = \"2026-09-20.1\";
```

Every consent record stores the policy version at the time of grant. On material policy change, the version is incremented and users are re-consented.

---

## B. Consent Purposes (Granular, Never Pre-ticked)

Three purpose IDs, defined in `lib/server/dpdp.ts`:

| Purpose ID | Required? | Description |
|---|---|---|
| `service` | `true` | Provide the service: store uploads, compute analyses, render dashboards/reports. |
| `product-improvement` | `false` | Product improvement: aggregated, de-identified usage analytics to fix bugs and prioritize features. |
| `marketing` | `false` | Marketing: occasional product updates by email. Optional; can be withdrawn anytime. |

**Key design decisions:**

1. **`service` is `required: true`** — a user cannot sign up without consenting to the core service. This is lawful because the service is the core offering; without it, no value is delivered. The user is informed during onboarding that service consent is mandatory.

2. **Optional purposes default to `granted: false`** — No pre-ticked boxes. DPDP forbids bundling consent; each purpose must be an explicit opt-in.

3. **`recordSignupConsents()`** — Persists the full consent set in one call. Loops `CONSENT_PURPOSES`; for `required` purposes, `granted = true`; for optional, `granted = grants[purpose.id] ?? false` (defaults to false).

4. **`currentConsents(userId)`** — Returns the latest `granted` state per purpose by finding the most recent record per purpose (orderBy `createdAt desc`).

5. **`withdrawConsent(userId, purpose, granted = false)`** — Flips the toggle by creating a new row with `granted=false` (never deletes the row — Act proof requirement). The latest record per purpose wins.

6. **`hashIp(ip)`** — One-way SHA-256 hash of the request IP, never storing the raw IP in consent records (privacy by design).

---

## C. Notice & Versioning

| Obligation | Status | Implementation |
|---|---|---|
| **Clear notice at collection** — User sees purpose description before opting in. | ✅ Partially — Descriptions exist in `CONSENT_PURPOSES` and are shown at signup (`recordSignupConsents()`). Not re-shown after signup. | Add "View consent policies" in user settings; re-present descriptions on request (LGL-01 gap). |
| **Notice versioning** — Each record stores `policyVersion`. On material change, version is incremented. | ✅ — `CONSENT_POLICY_VERSION = "2026-09-20.1"` stored per record. | Add version-diff logic; on material change, flag users for re-consent; record `reconsentRequiredAt`. (LGL-01 gap). |
| **Withdrawal as easy as granting** — One-click withdrawal; takes effect immediately. | ⚠️ Partially — `withdrawConsent()` works at the registry level. No UI withdrawal path exists yet. | Add "Withdraw consent" button in user settings; enforce withdrawal across all optional processing (LGL-01 gap). |
| **Re-consent on material change** — If policy changes significantly, users must re-consent. | ❌ Not implemented — No version-diff check or re-consent workflow. | Add version comparison; on increment, send re-consent notification; block optional processing until re-granted (LGL-01 gap). |

---

## D. Downstream Enforcement

Consent records are meaningless if downstream code respects them. Enforcement points:

| Processing Feature | Consent Check | Code Location | Status |
|---|---|---|---|
| **Product improvement analytics** | `currentConsents(user).product-improvement` | `lib/server/features.ts`; `lib/server/modules.ts` | ✅ Enforced — frozen under `core` profile; under `pro` optional. |
| **Marketing email** | `currentConsents(user).marketing` | Mail transport / nodemailer setup; `AUTH_REQUIRE_EMAIL_VERIFY` flow. | ✅ Enforced — `marketing` consent required for email; default refused. |
| **AI/OCR / LLM prompts** | `currentConsents(user).service` (required) + optional `product-improvement` | `lib/copilot/agent.ts`; `lib/llm/provider.ts`. | ⚠️ Partially — service consent is required; product-improvement optional but not yet checked at LLM call site. |
| **Connector data sync** | `currentConsents(user).service` (required) | `lib/engine/connectors/` — every connector read path. | ✅ Enforced — service consent required for any data pull. |

**Enforcement pattern** (example from `currentConsents()`):

```typescript
const consents = await currentConsents(userId);

// Optional processing blocked when consent withdrawn:
if (!consents.product-improvement && feature === 'product-improvement') {
  return next().status(403).json({ error: 'Consent required for product improvement analytics.' });
}

// Service is always allowed (required):
if (!consents.service) {
  return next().status(403).json({ error: 'Service consent required.' });
}
```

---

## E. Withdrawal Workflow

### 1. User clicks "Withdraw consent" in settings
- UI calls `POST /api/consent` with `{ purpose: 'marketing' }` (or other optional purpose)
- Backend calls `withdrawConsent(userId, purpose, false)`
- New `ConsentRecord` row created with `granted=false`, same `policyVersion`, IP hash

### 2. Downstream effects are immediate
- `currentConsents()` now returns `granted: false` for that purpose
- Feature gates check `currentConsents()` on every request; optional processing returns 403
- Marketing emails stop immediately (next send loop sees `granted: false`)
- AI/OCR features: next call checks consent; if `product-improvement` withdrawn, the copilot either (a) runs in deterministic prototype mode only, or (b) returns a message: "Personalized AI features are disabled. Consultant mode only."

### 3. Audit trail
- Withdrawal is recorded as a new `ConsentRecord` row (append-only)
- `recordedById` = the user's own ID (they withdrew their own consent)
- `createdAt` = timestamp of withdrawal
- Policy version is preserved for history

---

## F. Testing Strategy

| Test Type | Scope | Acceptance Criteria |
|---|---|---|
| **Unit: purpose granularity** | `recordConsent()`, `withdrawConsent()`, `currentConsents()` | Each purpose acts independently; withdrawing one does not affect others. |
| **Unit: versioning** | Policy version increment and re-consent check | On version bump, `currentConsents()` reflects new version; optional processing blocked until re-granted. |
| **Unit: pre-tick rejection** | Consent creation with pre-ticked default | System rejects `granted: true` for optional purposes at creation time. |
| **Integration: withdrawal stops processing** | End-to-end: withdraw → `currentConsents()` → feature gate → 403 | Withdrawing `marketing` consent → no marketing emails sent; AI features switch to prototype mode. |
| **Negative: bundled consent rejected** | Attempt to create consent with all purposes `required: true` | System rejects: `service` may be required, but `product-improvement` and `marketing` must be optional (default refused). |
| **Audit: proof retrieval** | `GET /api/consent` returns all records with `policyVersion`, `granted`, `createdAt`, `ipHash` | Response is append-only; never deletes rows; includes every grant/withdrawal since signup. |

---

## G. Acceptance Criteria (LGL-04 F)

- [ ] Consent is granular by purpose and never pre-ticked.
- [ ] Notice version and proof are stored (`policyVersion`, `evidenceNote`, `ipHash`).
- [ ] Withdrawal is as easy as granting and takes effect immediately (downstream enforcement).
- [ ] Optional processing stops on withdrawal (feature gates check `currentConsents()`).
- [ ] Re-consent occurs on material notice changes (version-increment + re-consent workflow).
- [ ] Consent records are auditable (append-only, never deleted; `GET /api/consent` returns full history).

---

## H. Evidence and Reporting

Report contents:

| Field | Source |
|---|---|
| `CONSENT_POLICY_VERSION` | `lib/server/dpdp.ts:4` — constant, stored per record. |
| All consent purposes + granted state | `lib/server/dpdp.ts:6-32` — `CONSENT_PURPOSES` array. |
| Consent registry row count per purpose | `prisma.consentRecord.count()` queries. |
| Withdrawal count per purpose | `prisma.consentRecord.count({ where: { granted: false } })`. |
| Re-consent events (if any) | Custom query: `prisma.consentRecord.findMany({ where: { purpose: 'service', granted: true }, orderBy: { createdAt: 'desc' } })`. |
| Notice change log | Managed externally; each change increments `CONSENT_POLICY_VERSION`. |

**Report example:**

```json
{
  "version": "2026.11.24",
  "policyVersion": "2026-09-20.1",
  "purposes": {
    "service": { "granted": true, "alwaysRequired": true },
    "product-improvement": { "granted": false, "optional": true, "withdrawnAt": null },
    "marketing": { "granted": true, "optional": true, "withdrawnAt": "2026-11-20T14:32:00Z" }
  },
  "withdrawalCount": {
    "product-improvement": 0,
    "marketing": 1
  },
  "reconsentRequired": false
}
```

---

## I. Data Principal Rights Connection

This consent management directly enables three DPDP data principal rights:

1. **Access / portability** — `ConsentRecord` rows are the proof of what the principal consented to; `GET /api/consent` returns the full registry.
2. **Erasure** — `withdrawConsent()` is the mechanism for withdrawing processing consent; `eraseUser()` in `lib/server/dpdp.ts` completes the erasure suite.
3. **Rectification** — Profile fields are directly editable via `POST /api/me`; consent purposes can be re-visited and re-granted/withdrawn at any time.

**No other DPDP rights are covered by consent alone** — access/portability, erasure, and rectification have their own workflows (LGL-05, LGL-03). Consent is the lawful basis for *collection and processing*, not a replacement for data subject rights.