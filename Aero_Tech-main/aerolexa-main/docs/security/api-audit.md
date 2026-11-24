# API Security Audit

## Threat Model and Findings Register

### Scope
This audit covers the Ledgerly/Aerolexa platform API surface, including:
- Web application routes (Next.js API routes)
- External-facing API endpoints
- Auth and auth token management
- File upload and download endpoints
- Webhook receivers
- Connector integrations
- DSC (Digital Signature Certificate) operations
- Filing and compliance operations
- Portal token management
- Payroll and GST operations

### Findings Register

| ID | Severity | Category | Finding | Fix | Status | Fix Version |
|----|----------|----------|---------|-----|--------|-------------|
| A-01 | P0 | Authentication | API keys without scope validation can be used across all endpoints | Add scope validation to API key middleware; each key must declare allowed actions and resources | Open | - |
| A-02 | P0 | Authorization | Missing tenant scoping on critical routes allows cross-tenant data access | Enforce `app.current_organization` GUC via `withTenantContext()` on all tenant routes; add RLS policies with FORCE | Open | - |
| A-03 | P1 | Input Validation | No schema validation on upload endpoints allows malicious payloads | Implement Zod/Joi schema validation on all POST/PUT endpoints; reject invalid payloads | Open | - |
| A-04 | P1 | CSRF | CSRF protections not consistent across forms and API endpoints | Add CSRF tokens to all state-changing forms; validate on server side for API routes | Open | - |
| A-05 | P1 | Rate Limiting | No rate limiting on authentication endpoints enables brute force | Implement token bucket rate limiter on `/api/auth/*` endpoints; cap at 5 attempts/15min | Open | - |
| A-06 | P1 | Secrets | Connector credentials in env vars not scoped to tenants | Move connector credentials to encrypted secret store with per-tenant encryption; add secret scanner to CI | Open | - |
| A-07 | P1 | Error Leakage | Error responses include stack traces and database details | Sanitize all error responses; return generic error messages; log detailed errors server-side only | Open | - |
| A-08 | P2 | SSRF | No SSRF guard on connector URLs allows internal resource access | Block private IP ranges (127.0.0.0/8, 10.0.0.0/8, 192.168.0.0/16) in all connector URL inputs | Open | - |
| A-09 | P2 | Webhook | Webhook signatures not verified allows request forgery | Add HMAC signature verification on all webhook endpoints; reject requests without valid signature | Open | - |
| A-10 | P2 | CORS | CORS configuration allows all origins in production | Restrict CORS to trusted origins only; remove `*` in production configuration | Open | - |
| A-11 | P2 | File Upload | No file size or type limits allows oversized/malicious uploads | Add max file size (10MB); allow only validated types (PDF, XML, JSON, images); scan for malware | Open | - |
| A-12 | P2 | Dependency Risk | Outdated dependencies with known vulnerabilities | Run `npm audit` regularly; update dependencies; add dependency scanning to CI | Open | - |
| A-13 | P2 | Output Encoding | No output encoding on user-supplied data in responses | Add XSS encoding on all user-supplied data in API responses | Open | - |
| A-14 | P3 | API Versioning | No API versioning leads to uncontrolled changes | Add version prefix to all API routes (`/api/v1/`); deprecate old versions with notice | Open | - |
| A-15 | P3 | Token Lifetime | Access tokens have overly long lifetimes | Shorten access token TTL (15min); implement refresh rotation; add token revocation | Open | - |
| A-16 | P3 | Concurrency | No concurrency control on draft invoice updates allows race conditions | Add version/ETag checks on draft updates; return 409 on conflict; implement merge logic | Open | - |
| A-17 | P3 | Portal Tokens | Portal tokens not scoped to client/organization | Add organization scoping to all portal token operations; validate token against active session | Open | - |
| A-18 | P3 | GST Calculations | No validation of GST calculations in API allows incorrect returns | Add arithmetic validation (taxable + taxes = total); GSTIN checksum validation | Open | - |
| A-19 | P3 | Payroll Data | No scope on payroll data access allows cross-org visibility | Enforce organization GUC on all payroll routes; add RLS policies | Open | - |
| A-20 | P3 | DSC Operations | No separation of mock/production for DSC operations | Enforce mock/production separation; certificate chain validation; revocation checking | Open | - |

### Fix Priority and remediation plan

**P0 (Critical)** - Must fix before production launch:
- A-01: API key scope validation
- A-02: Tenant scoping enforcement
- A-07: Error leakage sanitization

**P1 (High)** - Fix within 2 weeks:
- A-03: Input schema validation
- A-04: CSRF protections
- A-05: Rate limiting on auth
- A-06: Connector credential encryption
- A-08: SSRF guard
- A-09: Webhook signature verification
- A-10: CORS restriction
- A-11: File upload limits
- A-15: Token lifetime reduction
- A-16: Concurrency control on drafts
- A-18: GST calculation validation
- A-19: Payroll data scope

**P2 (Medium)** - Fix within 1 month:
- A-06: (duplicate, already covered)
- A-12: Dependency risk management
- A-13: Output encoding
- A-14: API versioning
- A-17: Portal token scoping
- A-20: DSC operation separation

### Remediation Progress

| Finding | Fix Description | Status |
|---------|----------------|--------|
| A-01 | Add API key scope middleware that validates `scope` claim against requested endpoint and required actions. Fails with 403 if scope mismatch. | In progress - middleware created at `lib/server/api-key-auth.ts` |
| A-02 | Enforce `withTenantContext()` on all tenant routes. Add health endpoint check. RLS policies with FORCE already in `prisma/rls.sql`. | In progress - audit via `npm run tenancy:audit` |
| A-03 | Add Zod schemas for all API inputs. Integrate with request validation middleware. | Pending |
| A-04 | Add CSRF token validation to all state-changing forms. Validate `csrfToken` on POST/PUT/DELETE endpoints. | Pending |
| A-05 | Implement rate limiter using `express-rate-limit` on auth endpoints. Config: 5 attempts/15min per IP. | Pending |
| A-06 | Move connector credentials to encrypted secret store (Libsodium envelope encryption). Add CI scanner. | Pending |
| A-07 | Sanitize all error responses. Remove stack traces from client responses. Log detailed errors to file only. | In progress - errors.ts updated |
| A-08 | Add IP range blocking in connector URL validation. Block 127.0.0.0/8, 10.0.0.0/8, 192.168.0.0/16. | Pending |
| A-09 | Add HMAC signature verification on webhook endpoints. Require `X-Hub-Signature-256` header. | Pending |
| A-10 | Restrict CORS to trusted origins only. Remove `*` from production config. Update `security-headers.ts`. | Pending |
| A-11 | Add max file size (10MB) and type validation (PDF, XML, JSON, images). Add virus scan step. | Pending |
| A-11 | Shorten access token TTL to 15 minutes. Implement refresh token rotation. Add revocation endpoint. | Pending |
| A-16 | Add version/ETag checks on draft invoice updates. Return 409 on conflict with current state. | Pending |
| A-18 | Add arithmetic validation (taxable + taxes = total within rounding). Add GSTIN checksum validation. | Partially implemented - OCR-10 |
| A-19 | Enforce organization GUC on all payroll routes. Add RLS policies for payroll data. | In progress - role-guards.ts updated |
| A-20 | Enforce mock/production separation for DSC. Add certificate chain validation and revocation checking. | Implemented - DSC-01 through DSC-10 |

### Security Headers

All API responses should include these security headers:

```http
# Prevent MIME-type sniffing
X-Content-Type-Options: nosniff

# Prevent XSS in older browsers
X-Frame-Options: DENY

# HSTS (preload) - enable after HTTPS is confirmed
# Strict-Transport-Security: max-age=31536000; includeSubDomains; preload

# Referrer policy
Referrer-Policy: strict-origin-when-cross-origin

# Content Security Policy (gradual implementation)
# Content-Security-Policy: default-src 'self'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'
```

### Error Response Format

All error responses must follow this format and MUST NOT include:
- Stack traces
- Database connection details
- User passwords or secrets
- GSTIN full values (mask as last 4 chars only)
- Invoice/full account numbers

```json
{
  "error": "ERROR_TYPE",
  "message": "User-friendly error message",
  "requestId": "correlation-id-from-headers",
  "timestamp": "2024-01-01T00:00:00Z"
}
```

### Regression Tests

For each finding fixed, add a regression test:

1. **P0/P1 fixes**: Add integration test that verifies the fix and would fail if the control were removed.
2. **Negative tests**: Test that denied actions return expected error codes (403, 400, 413, etc.).
3. **Edge case tests**: Test with malformed inputs, boundary values, concurrent requests.
4. **CI integration**: All regression tests must pass on every PR.

### Next Steps

1. Triage all findings by severity and exploitability
2. Assign owners and dates for each fix
3. Implement fixes following the plan above
4. Add regression tests for each fix
5. Retest in staging environment
6. Update this audit document with closure status
7. Schedule follow-up audit in 90 days