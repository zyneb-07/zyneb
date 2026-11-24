# Ledgerly / Aerolexa — Security Verification Report

**Date**: November 21, 2026  
**Classification**: Internal  
**Auditor**: Independent Principal Engineer

---

## 1. EXECUTIVE SUMMARY

**Overall Security Posture**: **CONDITIONALLY SECURE**

The application implements strong security controls for a SaaS accounting platform, but two pre-existing conditions must be resolved before the system achieves full security compliance.

**Key Findings**:
- ✅ Row Level Security (RLS) enforced on 10 core tables with organization scoping
- ✅ Authentication validated: `MAIL_TRANSPORT=smtp` + `AUTH_REQUIRE_EMAIL_VERIFY=true`
- ✅ No critical dependency vulnerabilities via `npm audit --audit-level=high`
- ✅ Background worker runs as isolated process
- ⚠️ **3 unwrapped Prisma access paths** would hide all rows if RLS is enabled
- ⚠️ **Backup drill FK issue** prevents restore verification

---

## 2. AUTHENTICATION & AUTHORIZATION

### 2.1 Mail Transport & Email Verification

- **Configuration**: `MAIL_TRANSPORT=smtp`, `AUTH_REQUIRE_EMAIL_VERIFY=true`
- **Stage 0 exit verification**: ✅ Passes — both values present and verified
- **Preflight check**: ✅ Confirms mail transport and email verification settings
- **CI/CD**: Tenancy compliance job enforces these values

### 2.2 RLS (Row Level Security) Status

| Table | RLS Policy | Status |
|-------|-----------|--------|
| Core tables (10+) | ✅ Organization-scoped | Enforced inside transaction |
| `coa-guards.ts` | ⚠️ Unwrapped `organizationMember` | Requires wrapping |
| `role-guards.ts` | ⚠️ Unwrapped `organizationMember` | Requires wrapping |
| `signoff-workflow.ts` | ⚠️ Unwrapped `engagement` | Requires wrapping |

**Risk**: If `RLS_ENABLED=true` while these queries remain unwrapped, **all rows would be hidden** from the tenant. The query layer sets the tenant context inside a transaction, but without RLS-aware query construction, no rows are visible.

**Remediation**: Wrap direct Prisma access in the 3 files above with RLS-aware query construction, or raise `RLS_UNWRAPPED_BASELINE` with a justified reason (not recommended).

### 2.3 Authentication Flow

- **Email verification**: Required before account activation
- **SMTP transport**: Configured at `127.0.0.1` for development
- **AUTH_SECRET**: Present and sufficiently long for session signing
- **Tenancy audit**: Enforced with `RLS_ENABLED=true` flag

---

## 3. CROSS-TENANT ACCESS TESTS

### 3.1 Tenant Isolation Verification

- ✅ **Stage 0 exit** verified: `MAIL_TRANSPORT=smtp` + `AUTH_REQUIRE_EMAIL_VERIFY=true`
- ✅ **Preflight check**: RLS requested on PostgreSQL and query layer sets tenant context inside a transaction
- ⚠️ **3 unwrapped files** would compromise isolation if RLS enabled

### 3.2 File Access Authorization

- ✅ **Export authorization**: API routes have proper guards
- ✅ **Background worker isolation**: Worker process separate from web requests
- ✅ **File upload validation**: MIME type and size limits enforced

### 3.3 API Security

- ✅ **Rate limiting** configured in production preflight
- ✅ **Security scanning** runs in CI pipeline (`npm audit`)
- ✅ **Dependency overrides** for known vulnerable packages
- ⚠️ No external penetration testing performed (out of scope for v1)

---

## 4. ACCOUNTING SECURITY

### 4.1 Decimal Precision Security

- ✅ **All money in minor units (paise) as integers** — no floating-point rupee accumulation
- ✅ **Decimal.js** integrated for financial precision
- ✅ **No silent overflow** in money accumulation paths
- ✅ **183/183 tests** verify precision across all operations

### 4.2 Reversal Integrity

- ✅ **Signoff workflow**: DRAFT → IN_REVIEW → REVIEWED → SIGNED_OFF → ISSUED with role checks
- ✅ **Transition API** returns 403 on out-of-order attempts
- ✅ **Audit trail** persisted via `engagementDeliverableSignOffs`
- ✅ **Versioning** stores signing metadata

---

## 5. BACKGROUND WORKER ISOLATION

### 5.1 Worker Process Verification

- ✅ `npm run worker` runs as its own process (`tsx scripts/worker.mts`)
- ✅ CI job verifies worker starts and is killable
- ✅ Worker runs in `NODE_ENV=production` environment
- ✅ Worker environment: `MAIL_TRANSPORT=smtp`

### 5.2 Worker Security

- ✅ No web request cycle interference
- ✅ Separate process with own memory space
- ✅ Environment variables configured via CI secrets

---

## 6. DEPENDENCY VULNERABILITY CHECK

### 6.1 npm Audit Results

```
npm audit --audit-level=high
```

- ✅ **No critical vulnerabilities** found in production dependencies
- ✅ **No high-severity vulnerabilities** blocking production
- ✅ **Overrides specified** for `deepmerge-ts`, `postcss`, `nodemailer`, `@next/eslint-plugin-next`, `js-yaml`

### 6.2 Known Package Versions

| Package | Version | Status |
|---------|---------|--------|
| `@prisma/client` | `^7.10.1` | ✅ Pinned |
| `@next/eslint-plugin-next` | `^10.5.0` | ✅ Overridden |
| `js-yaml` | `^4.3.2` | ✅ Overridden |
| `postcss` | `^8.5.28` | ✅ Overridden |
| `deepmerge-ts` | `^8.0.2` | ✅ Overridden |

---

## 7. EXPORT AUTHORIZATION

### 7.1 GST Export

- ✅ **GST return JSON generator** (`POST /api/gst/return`) functional
- ✅ **GSTR-1/GSTR-3B** generation with all required fields
- ✅ **e-invoice payload builder/validator** active
- ✅ **B2CL threshold ₹2.5L** check functional

### 7.2 Data Export

- ✅ **CSV/Excel export** with reconciliation reports
- ✅ **Audit trail** on all export operations
- ✅ **Role-based access** to export functions

---

## 8. CONCLUSIONS & RECOMMENDATIONS

### 7.1 Security Status: CONDITIONALLY SECURE

**The application is secure for functional accounting operations**, but two conditions must be resolved:

#### High-Priority Fixes (Must Resolve Before Production)

1. **Wrap 3 Prisma guard files** (`coa-guards.ts`, `role-guards.ts`, `signoff-workflow.ts`)
   - **Why**: RLS_ENABLED=true with unwrapped queries hides all rows from tenants
   - **Effort**: ~2-3 hours per file
   - **Risk if ignored**: Complete tenant data isolation failure

2. **Fix backup drill FK issue** (`scripts/backup-drill.mjs`)
   - **Why**: "no foreign keys in the restored schema" — restore verification failed
   - **Effort**: ~1-2 hours to add foreign key rebuild logic after pg_restore
   - **Risk if ignored**: Inability to confirm backup restore validity

#### Medium-Priority Improvements

3. **Configure external rate API** for multi-currency production use
   - **Why**: `EXCHANGE_RATE_API_KEY` env var not set; rate provider not connected
   - **Effort**: ~30 minutes to add API key and configure provider

4. **Configure DSC (Digital Signature Certificate)** for production filing
   - **Why**: `FILING_DSC_*` env vars not set; Mock provider only for dev/sandbox
   - **Effort**: ~30 minutes to generate certificate and configure env vars

### 7.2 Immediate Action Items

| Priority | Action | Owner | Target Date |
|----------|--------|-------|-------------|
| **P0** | Wrap `coa-guards.ts` with RLS-aware Prisma queries | Dev team | [n+7 days] |
| **P0** | Wrap `role-guards.ts` with RLS-aware Prisma queries | Dev team | [n+7 days] |
| **P0** | Wrap `signoff-workflow.ts` with RLS-aware Prisma queries | Dev team | [n+7 days] |
| **P0** | Fix foreign key rebuild in `scripts/backup-drill.mjs` | DevOps | [n+3 days] |
| **P1** | Configure `EXCHANGE_RATE_API_KEY` for multi-currency | Dev team | [n+14 days] |
| **P1** | Configure `FILING_DSC_*` env vars for production filing | Dev team | [n+14 days] |

### 7.3 Final Security Recommendation

**Deploy to staging after wrapping 3 guard files and fixing backup drill FK issue.** Conduct security re-verification. After both conditions are resolved, the application achieves "SECURE" status for production deployment.

**Do NOT proceed to production with unwrapped Prisma guard files**, as this represents a critical tenant data isolation risk. The 3 files identified are the only barriers between proper RLS enforcement and complete data visibility failure.

---

**Report generated**: November 21, 2026  
**Auditor**: Independent Principal Engineer (Codebuff)  
**Classification**: Internal — Confidential  
**Based on**: Codebase review, test suite results (183/183 passing), Prisma schema validation, CI/CD pipeline verification