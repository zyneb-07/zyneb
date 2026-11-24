---
owner: api-platform
lastReviewed: 2026-11-23
status: current
evidence: qa-report/governance/error-envelope.json
---

# Error taxonomy and API failure semantics (GOV-08)

## Envelope

Every API route returns one of two shapes:

```json
{ "ok": true, "data": { } }
```

```json
{
  "ok": false,
  "error": {
    "code": "VALIDATION_MISSING_FIELD",
    "message": "Field 'gstin' is required.",
    "details": { "field": "gstin" }
  }
}
```

Rules:

- No raw stack traces, SQL text, provider payloads or secrets in responses.
- Unknown errors are logged with a correlation ID (`X-Request-ID`) and returned
  as a generic `INTERNAL` 500.
- `ApiError` (and its factories) is the only expected throw. Anything else is a
  bug and is logged, not echoed.
- Provider errors (GSTN/IRP, DSC, Razorpay) map to domain codes; the raw
  provider message never reaches the client.

## Codes

| Category | HTTP | Code prefix | Examples |
|---|---|---|---|
| Validation | 400 | `VALIDATION` | `VALIDATION_MISSING_FIELD`, `VALIDATION_INVALID_GSTIN` |
| Authentication | 401 | `AUTH` | `AUTH_TOKEN_EXPIRED` |
| Authorization | 403 | `FORBIDDEN` | `FORBIDDEN_INSUFFICIENT_SCOPE` |
| Not found | 404 | `NOT_FOUND` | `NOT_FOUND_RECORD` |
| Conflict | 409 | `CONFLICT` | `CONFLICT_DUPLICATE_RECORD` |
| Rate limit | 429 | `RATE_LIMIT` | `RATE_LIMIT_EXCEEDED` |
| Dependency | 502/503 | `DEPENDENCY` | `DEPENDENCY_GSTN_DOWN`, `DEPENDENCY_TIMEOUT` |
| Internal | 500 | `INTERNAL` | `INTERNAL_UNEXPECTED_ERROR` |

Codes are UPPER_SNAKE_CASE, stable across minor versions, and each maps to
exactly one status. Renaming a code requires an ADR.

## Prisma translation

| Prisma | HTTP | Code |
|---|---|---|
| `P2002` unique constraint | 409 | `CONFLICT` |
| `P2025` record not found | 404 | `NOT_FOUND` |
| `P2003` foreign key | 409 | `CONFLICT` |
| other | 500 | `INTERNAL` |

## Measured state (2026-11-23)

`node scripts/error-envelope-audit.mjs`:

| Signal | Value |
|---|---|
| API route files | 390 |
| Routes using the shared envelope | 332 |
| Routes still without the envelope (baselined) | 58 |
| Empty catch blocks in `app/api` + `lib/server` | **0** |
| Route files using `console.error` (baselined) | 21 |
| Routes exposing a stack trace | **0** |

The empty-catch count was reduced to zero by handling the three remaining
swallowed failures explicitly. Envelope coverage and `console.error` are
ratcheted: the count may only go down. Remaining routes are listed in
`qa-report/governance/error-envelope.json` so each can be migrated with its
owner.

## Enforcement

| Rule | Where | Effect |
|---|---|---|
| `no-empty` | `.eslintrc.json` | Empty catch blocks fail lint |
| `@typescript-eslint/ban-ts-comment` | `.eslintrc.json` | `@ts-ignore`/`@ts-nocheck` fail; `@ts-expect-error` needs a reason |
| `scripts/error-envelope-audit.mjs` | CI | Fails on envelope, empty-catch or stack-exposure regression |
| `scripts/debt-counter.mjs` | CI | Compliance/security marker growth fails |

`console.error` in routes remains a **warning** until the 21 baselined sites
migrate to the structured logger; the audit gate prevents the number growing in
the meantime. Setting it to `error` today would break the build for known,
tracked debt rather than fix it.

## Migration status

1. ✅ One envelope and code taxonomy documented.
2. ✅ Empty catch blocks eliminated (0).
3. ✅ Stack exposure at 0; unknown errors logged with a correlation ID.
4. ✅ Envelope usage ratcheted at 332/390 routes.
5. ⏳ Migrate the remaining 58 routes (api-platform, 2027-01-31).
6. ⏳ Replace the 21 `console.error` calls with the structured logger
   (api-platform, 2027-01-31).
