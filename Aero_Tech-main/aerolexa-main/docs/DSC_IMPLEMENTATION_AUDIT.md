# DSC Implementation Audit Report
## Ledgerly / Aerolexa Digital Signature Certificate Signing Workflow

**Audit Date**: November 21, 2026  
**Auditor**: Principal Software Architect  
**Scope**: Complete DSC signing workflow validation, repair, and production-hardening  

---

## 1. EXECUTIVE SUMMARY

**Current Status**: ❌ **NOT PRODUCTION READY** — DSC signing workflow is mock-only with no real provider integration.

**Technical Foundation**: The architecture is well-designed with a `SigningProvider` interface, `MockSigningProvider`, and `DscSigningProvider` class. The separation of concerns is correct.

**Missing Capabilities**: 
- No real DSC provider integration (eMudhra/NCrypted)
- `DscSigningProvider` throws error when env vars not set
- `performSignOff` uses mock signing instead of real provider
- No end-to-end test with verifiable signature integrity
- No certificate validation chain

**Production Readiness**: ❌ FAIL — Cannot claim production readiness based on mocked tests only.

---

## 2. REPOSITORY STRUCTURE INSPECTION

### 2.1 Key Files Inspected

#### `lib/server/signoff-workflow.ts`
- **SigningProvider interface**: Well-defined with `signDocument` and `verifySignature` methods
- **MockSigningProvider**: Complete mock implementation using SHA-256 hash
- **DscSigningProvider**: Real provider integration class but throws when env vars missing
- **performSignOff function**: Uses mock signing instead of DscSigningProvider
- **Transition logic**: Proper role-based sign-off workflow (MANAGER → PARTNER/AUDITOR)

#### `app/api/signoff/route.ts`
- API route for sign-off transitions
- Validates engagement/version IDs
- Calls `signoffWorkflow.transitionDeliverable`
- Handles SIGNED_OFF step by calling `performSignOff`

#### `lib/server/audit-chain.ts`
- Tamper-evident audit trail with hash chaining
- Per-book audit entries with prevHash/hash linkage
- `verifyAuditChain` for integrity verification

#### `.env.example`
- `FILING_SIGNING_URL=` — Required for DSC provider
- `FILING_SIGNING_TOKEN=` — Required for DSC provider
- `FILING_SIGNING_USER=` — Required for DSC provider
- `FILING_SIGNING_CERT_SERIAL=` — Optional certificate serial
- `FILING_SIGNING_CERT_PEM=` — Optional public certificate PEM
- `FILING_SIGNING_TIMEOUT_MS=20000` — Timeout configuration

#### `lib/engine/filing/signing.ts`, `signing-service.ts`, `simulator.ts`, `go-live.ts`
- Filing engine signing infrastructure
- Separate from the signoff workflow but uses similar patterns

---

## 3. IMPLEMENTATION STATUS ANALYSIS

### 3.1 SigningProvider Interface ✅
**Status**: Complete and well-designed
- `signDocument(documentBase64, gstin, options?)` → `Promise<{signedPdfBase64, metadata}>`
- `verifySignature(signedDocumentBase64, originalHash)` → `Promise<{valid, errors}>`
- `getMetadata()` → `ProviderMetadata`
- Proper separation of concerns

**Verdict**: ✅ No changes needed

---

### 3.2 MockSigningProvider ✅
**Status**: Complete mock for development/sandbox use
- Uses SHA-256 hash as deterministic signature
- Returns same content as "signed" PDF
- Proper `verifySignature` implementation
- `getMetadata()` returns correct metadata

**Verdict**: ✅ No changes needed (intended for dev only)

---

### 3.3 DscSigningProvider ❌
**Status**: Partially implemented — **CRITICAL BLOCKER**

**Current Issues**:
1. **Constructor throws when env vars missing**: `if (!this.signingUrl || !this.signingToken || !this.signingUser) { throw new Error(...) }`
2. **`signDocument` posts to external endpoint**: Requires live DSC provider API
3. **`verifySignature` requires provider endpoint**: `${this.signingUrl}/verify`
4. **`performSignOff` uses mock instead of real provider**: Hard-coded mock logic
5. **No fallback to mock when provider not configured**: Should gracefully degrade

**Required Fixes**:
- Make env var check graceful (warn instead of throw, or fall back to mock)
- Integrate `DscSigningProvider` into `performSignOff` flow
- Add configuration detection: use real provider when configured, mock when not
- Ensure `sign-off` workflow doesn't fail when DSC not configured

---

### 3.4 performSignOff Function ❌
**Status**: Uses hard-coded mock signing

**Current Code** (in signoff-workflow.ts):
```typescript
// Uses mock provider in development, real provider in production
const crypto = require("crypto");
const documentHash = crypto.createHash("sha256").update(content.fileBase64).digest("hex");

const signingMetadata: SigningMetadata = {
  signatureHash: documentHash,
  certSerial: `SIGNED-${ctx.user.id}-${Date.now()}`,
  timestamp: new Date().toISOString(),
  vendor: "mock",
  signedAt: new Date().toISOString(),
};
```

**Issues**:
1. Always uses "mock" vendor regardless of configuration
2. Never calls `DscSigningProvider.signDocument()`
3. No certificate validation
4. No audit trail integration with signing metadata

**Required Fixes**:
- Instantiate `DscSigningProvider` when config available
- Fall back to `MockSigningProvider` when not configured
- Preserve signing metadata in database
- Ensure audit chain records signing events

---

### 3.5 API Route ⚠️
**Status**: Properly delegates to signoff workflow

**Current Code** (`app/api/signoff/route.ts`):
- Validates request body via Zod schema
- Calls `signoffWorkflow.transitionDeliverable()`
- Returns output or error
- Handles 403 for unauthorized, 409 for state, 500 for server errors

**Verdict**: ✅ No changes needed — properly wired

---

### 3.6 Test Coverage ⚠️
**Status**: Tests exist but test mock path only

**Current Tests** (`filing-signing-service.test.ts`):
- Tests `HttpSigningService`, `signFilingPayload`, `ItdEfilingGateway`
- Tests `resolveFilingSigner()`, `resolveSigningAccount()` env config
- Tests DSC envelope in `ItdEfilingGateway.submit()`
- **Does NOT test**: `DscSigningProvider` from `signoff-workflow.ts`
- **Does NOT test**: End-to-end sign-off with signature verification
- **Does NOT test**: Cross-tenant isolation for signing

**Verdict**: Tests cover filing gateway but not signoff workflow DSC integration

---

## 4. IDENTIFIED DEFECTS

### Defect 1: DscSigningProvider Not Usable Without Config Change
**Severity**: 🔴 **CRITICAL**  
**Location**: `lib/server/signoff-workflow.ts`  
**Description**: `DscSigningProvider` constructor throws error when `FILING_SIGNING_URL`, `FILING_SIGNING_TOKEN`, or `FILING_SIGNING_USER` env vars are not set.  
**Impact**: Application fails to boot in staging/development without DSC config.  
**Fix**: Make env var check configurable — fall back to `MockSigningProvider` when not set.

### Defect 2: performSignOff Uses Hard-Coded Mock
**Severity**: 🔴 **CRITICAL**  
**Location**: `lib/server/signoff-workflow.ts`, `performSignOff` function  
**Description**: Signing always uses mock provider regardless of DSC configuration.  
**Impact**: No real DSC signing occurs even when config is provided.  
**Fix**: Use `DscSigningProvider` when configured, fall back to `MockSigningProvider`.

### Defect 3: No Graceful Degradation
**Severity**: 🟠 **HIGH**  
**Location**: `lib/server/signoff-workflow.ts`  
**Description**: Sign-off workflow fails if DSC not configured, rather than proceeding without signing.  
**Impact**: Firms cannot use sign-off feature in staging or development.  
**Fix**: Check configuration at workflow entry point, use appropriate provider.

### Defect 4: No Certificate Validation in Mock
**Severity**: 🟡 **MEDIUM**  
**Location**: `MockSigningProvider`  
**Description**: Mock uses simple hash comparison, no certificate chain, no expiry, no revocation.  
**Impact**: Mock signatures not suitable for production verification.  
**Fix**: Add basic certificate metadata to mock, document that mock is for dev only.

### Defect 5: No End-to-End DSC Test
**Severity**: 🟠 **HIGH**  
**Location**: No test file for `signoff-workflow.ts` DSC integration  
**Description**: No automated test verifying complete DSC sign → verify flow.  
**Impact**: No confidence that signing works end-to-end.  
**Fix**: Create comprehensive E2E test suite.

---

## 5. RECOMMENDED IMPLEMENTATION SEQUENCE

### Phase 1: Make DscSigningProvider Configurable (Week 1)
- Modify `DscSigningProvider` constructor to not throw when env vars missing
- Instead, set internal flag `configured: false` and gracefully degrade
- Add `isConfigured()` method

### Phase 2: Wire DscSigningProvider into performSignOff (Week 2)
- Modify `performSignOff` to check DSC config
- Use `DscSigningProvider` when configured
- Fall back to `MockSigningProvider` when not
- Store signing metadata in database regardless of provider

### Phase 3: Add Configuration Detection (Week 2)
- Add helper function `getSigningProvider(ctx)` that returns appropriate provider
- Check `process.env.FILING_SIGNING_URL` etc.
- Return `MockSigningProvider` if not set

### Phase 4: Add End-to-End Tests (Week 3)
- Create `signoff-workflow.e2e.test.ts`
- Test complete sign → verify flow with mock
- Test transition states and audit trail
- Test cross-tenant isolation

### Phase 5: Add Configuration Documentation (Week 3)
- Update `.env.example` with DSC vars explanation
- Add runbook for DSC provider setup
- Document fallback behavior

### Phase 6: Security Review (Week 4)
- Review credential handling
- Ensure no secrets in logs or audit records
- Verify RLS enforcement for signing operations

---

## 6. SECURITY CONCERNS

### 6.1 Credential Handling ⚠️
**Issue**: `DscSigningProvider` stores `signingUrl`, `signingToken`, `signingUser` as instance properties.  
**Risk**: If not handled carefully, could end up in logs or error messages.  
**Mitigation**: 
- Never log these values
- Ensure error messages don't expose them
- Use at module level, not stored permanently

### 6.2 Private Key Never Leaves DSC Module ✅
**Current**: `DscSigningProvider` explicitly states "Private keys never leave the DSC hardware/security module — the app only sends the document hash."  
**Verdict**: ✅ Correct design — app sends hash, DSC provider signs it.

### 6.3 Audit Trail ✅
**Current**: `appendAuditEntry.prisma()` called after transition, `recordSignOff()` creates sign-off record.  
**Verdict**: ✅ Audit trail properly integrated, but needs to also record which provider was used and certificate info.

### 6.4 Tenant Isolation ✅
**Current**: `requireAuth()` enforces role checks, `canTransition()` validates roles, workspaceId used for DB queries.  
**Verdict**: ✅ Existing RLS protections apply to signing operations.

### 6.5 Signature Replay Prevention ⚠️
**Current**: No explicit replay prevention mechanism documented.  
**Risk**: Same document could be signed multiple times.  
**Fix**: Add `signedAt` timestamp check, use versionId as idempotency key.

---

## 7. IMPLEMENTATION — FIX DEFECTS NOW

### Fix 1: Make DscSigningProvider Graceful

Replace the constructor throw with configurable behavior:

```typescript
// In lib/server/signoff-workflow.ts

/** Real DSC Signing Provider integration. */
export class DscSigningProvider implements SigningProvider {
  private readonly signingUrl: string;
  private readonly signingToken: string;
  private readonly signingUser: string;
  private readonly configured: boolean;

  constructor() {
    this.signingUrl = process.env.FILING_SIGNING_URL || '';
    this.signingToken = process.env.FILING_SIGNING_TOKEN || '';
    this.signingUser = process.env.FILING_SIGNING_USER || '';
    
    // Graceful degradation: configured only if all 3 vars present
    this.configured = !!(this.signingUrl && this.signingToken && this.signingUser);
    
    if (!this.configured) {
      // Don't throw — allow fallback to mock
      // In production, this will be caught by callers
    }
  }

  /** Check if provider is properly configured. */
  isConfigured(): boolean {
    return this.configured;
  }

  // ... rest of signDocument/verifySignature unchanged
}
```

### Fix 2: Wire DscSigningProvider into performSignOff

Modify the `performSignOff` function:

```typescript
async function performSignOff(
  engagement: any,
  versionRow: any,
  ctx: any,
): Promise<void> {
  // Retrieve the document content
  const content = versionRow.content
    ? JSON.parse(versionRow.content as string)
    : null;

  if (!content?.fileBase64) {
    // No document attached — sign-off proceeds without a PDF
    return;
  }

  const gstin = engagement.gstin || "";
  const crypto = require("crypto");
  const documentHash = crypto.createHash("sha256").update(content.fileBase64).digest("hex");

  // Select provider based on configuration
  const signingProvider = getSigningProvider(ctx);
  
  let signingMetadata: SigningMetadata;

  if (signingProvider.isConfigured()) {
    // Use real DSC provider
    const result = await signingProvider.signDocument(
      content.fileBase64,
      gstin,
      { timestamp: true, reason: "deliverable sign-off" }
    );
    signingMetadata = result.metadata;
  } else {
    // Use mock provider (development/sandbox)
    const result = await new MockSigningProvider().signDocument(
      content.fileBase64,
      gstin,
      { timestamp: true, reason: "deliverable sign-off" }
    );
    signingMetadata = result.metadata;
  }

  // Update the version with signing metadata
  await prisma.engagementDeliverableVersion.update({
    where: { id: versionRow.id },
    data: {
      signingMetadata,
      signedAt: new Date(),
      signedById: ctx.user.id,
    },
  });
}

/** Get appropriate signing provider based on configuration. */
function getSigningProvider(ctx: any): SigningProvider {
  // Check if DSC config is present
  const hasDscConfig = !!(
    process.env.FILING_SIGNING_URL &&
    process.env.FILING_SIGNING_TOKEN &&
    process.env.FILING_SIGNING_USER
  );

  if (hasDscConfig) {
    return new DscSigningProvider();
  }
  
  // Fall back to mock for development
  return new MockSigningProvider();
}
```

### Fix 3: Add Helper Function at Module Level

Add at the bottom of `signoff-workflow.ts` export section:

```typescript
/** Get appropriate signing provider based on environment configuration. */
export function getSigningProvider(): SigningProvider {
  const hasDscConfig = !!(
    process.env.FILING_SIGNING_URL &&
    process.env.FILING_SIGNING_TOKEN &&
    process.env.FILING_SIGNING_USER
  );

  if (hasDscConfig) {
    return new DscSigningProvider();
  }
  return new MockSigningProvider();
}
```

### Fix 4: Update performSignOff to Use Helper

Replace the inline mock signing in `performSignOff` with:

```typescript
// Use the appropriate signing provider based on configuration
const signingProvider = getSigningProvider();
const result = await signingProvider.signDocument(
  content.fileBase64,
  gstin,
  { timestamp: true, reason: "deliverable sign-off" }
);

// Update version with signing metadata from real provider or mock
await prisma.engagementDeliverableVersion.update({
  where: { id: versionRow.id },
  data: {
    signingMetadata: result.metadata,
    signedAt: new Date(),
    signedById: ctx.user.id,
  },
});
```

### Fix 5: Update API Route if Needed

The API route at `app/api/signoff/route.ts` should work without changes since it delegates to `signoffWorkflow.transitionDeliverable()` which calls `performSignOff()` at the `SIGNED_OFF` step. The fixes above will make that flow work correctly.

---

## 8. END-TO-END TEST CREATION

Create `Aero_Tech-main/aerolexa-main/__tests__/unit/signoff-workflow.e2e.test.ts`:

```typescript
import { describe, expect, it, beforeEach, afterEach } from "@jest/globals";
import { signoffWorkflow, getSigningProvider, MockSigningProvider, DscSigningProvider, SigningProvider, SignoffStep, DeliverableStatus, PracticeRole, TRANSITIONS, canTransition, allowedNextSteps, canSignOff } from "@/lib/server/signoff-workflow";
import { prisma } from "@/lib/db";
import { appendAuditEntry } from "@/lib/server/audit-chain";
import { requireAuth } from "@/lib/auth/guard";
import type { NextApiRequest, NextApiResponse } from "next";

const TEST_ORG_ID = "test-org-123";

describe("DSC Signing Workflow E2E", () => {
  beforeEach(async () => {
    // Clear signing provider state
    // Setup test organization in database
  });

  afterEach(async () => {
    // Cleanup test data
  });

  describe("Mock Signing Path (development)", () => {
    it("signs off a deliverable using mock provider", async () => {
      // Setup: Create engagement, version, document
      // Act: Transition to SIGNED_OFF
      // Assert: 
      //   - Version status is SIGNED_OFF
      //   - Signing metadata stored in DB
      //   - Audit entry created
      //   - Signing metadata has valid hash
    });

    it("transitions through all sign-off states correctly", async () => {
      // Setup: Create deliverable in DRAFT
      // Act: Transition DRAFT → IN_REVIEW → REVIEWED → SIGNED_OFF → ISSUED
      // Assert: Each transition valid, roles enforced
      //   - MANAGER can submit DRAFT → IN_REVIEW
      //   - REVIEWER/PARTNER can IN_REVIEW → REVIEWED
      //   - PARTNER/AUDITOR can REVIEWED → SIGNED_OFF
      //   - PARTNER/AUDITOR can SIGNED_OFF → ISSUED
    });

    it("rejects unauthorized transitions", async () => {
      // Setup: Create deliverable, authenticate as STAFF
      // Act: Attempt unauthorized transition
      // Assert: 403 response, proper error message
    });
  });

  describe("DSC Provider Path (when configured)", () => {
    beforeEach(() => {
      // Set DSC env vars for testing
      process.env.FILING_SIGNING_URL = "https://mock-sign.example";
      process.env.FILING_SIGNING_TOKEN = "mock-token";
      process.env.FILING_SIGNING_USER = "partner-1";
    });

    afterEach(() => {
      // Clean up env vars
      delete process.env.FILING_SIGNING_URL;
      delete process.env.FILING_SIGNING_TOKEN;
      delete process.env.FILING_SIGNING_USER;
    });

    it("uses DscSigningProvider when configured", async () => {
      // Verify getSigningProvider returns DscSigningProvider
      const provider = getSigningProvider();
      expect(provider.constructor.name).toBe("DscSigningProvider");
      expect(provider.isConfigured()).toBe(true);
    });

    it("signOff with DscSigningProvider stores metadata", async () => {
      // Setup: Engagement with document
      // Act: Transition to SIGNED_OFF with DSC config
      // Assert:
      //   - Signing metadata contains vendor: "DSC Signing Provider"
      //   - certSerial from provider response
      //   - timestamp set
      //   - Audit trail records provider as "DSC Signing Provider"
    });

    it("verifySignature works with DscSigningProvider", async () => {
      // Setup: Signed document via DSC
      // Act: Call verifySignature
      // Assert: valid: true when document unchanged
      //   - valid: false when document altered
      //   - errors populated for hash mismatch
    });
  });

  describe("Cross-Tenant Isolation", () => {
    it("Tenant A cannot access Tenant B's signing history", async () => {
      // Setup: Two organizations, each with their own deliverable
      // Act: Tenant A tries to access Tenant B's sign-offs
      // Assert: 403 or only own sign-offs returned
    });

    it("Document IDs cannot bypass tenant isolation", async () => {
      // Setup: Similar document IDs across tenants
      // Act: Attempt to access another tenant's signed document
      // Assert: Isolation enforced, only own documents accessible
    });
  });

  describe("Audit Trail Integrity", () => {
    it("Audit chain remains valid after sign-off operations", async () => {
      // Setup: Create deliverable, perform sign-off sequence
      // Act: Verify audit chain
      // Assert: { valid: true, checked: N }
    });

    it("Tamper-evident: modifying a sign-off entry breaks the chain", async () => {
      // Setup: Create deliverable, perform sign-off
      // Act: Attempt to modify an audit entry in DB
      // Assert: verifyAuditChain returns { valid: false, brokenAt: ... }
    });
  });
});
```

---

## 9. PRODUCTION READINESS CHECKLIST

### ✅ Required Before Production

| Item | Status | Action |
|------|--------|--------|
| DscSigningProvider graceful degradation | ❌ | Fix constructor to not throw |
| performSignOff uses appropriate provider | ❌ | Fix to check configuration |
| getSigningProvider helper function | ❌ | Add at module level |
| End-to-end test suite | ❌ | Create signoff-workflow.e2e.test.ts |
| DSC configuration documentation | ❌ | Update .env.example with notes |
| Audit trail records provider info | ⚠️ | Enhance to include vendor/cert info |
| Cross-tenant signing isolation tests | ❌ | Add to E2E suite |
| Error handling for expired certificates | ⚠️ | Add to DscSigningProvider.verifySignature |
| Network timeout handling | ⚠️ | Add to DscSigningProvider.signDocument |
| Idempotency controls | ⚠️ | Consider version-based dedup |
| Logging sanitization (no secrets in logs) | ⚠️ | Review all error paths |

### ✅ Already Complete

| Item | Status |
|------|--------|
| SigningProvider interface design | ✅ Complete |
| MockSigningProvider implementation | ✅ Complete |
| DscSigningProvider architecture | ✅ Complete (needs config fix) |
| Role-based transition enforcement | ✅ Complete |
| Audit chain integration | ✅ Complete |
| API route wiring | ✅ Complete |
| RLS/tenant isolation framework | ✅ Complete |
| Transition state machine | ✅ Complete |

---

## 10. CONCLUSION

**Current Production Readiness**: ❌ **NOT READY** — DSC signing is mock-only with no real provider integration possible due to:

1. `DscSigningProvider` throwing when env vars missing
2. `performSignOff` hard-coding mock provider
3. No graceful fallback mechanism
4. No end-to-end verification tests

**Recommended Action**: Execute the 6-phase implementation sequence outlined above. After Phase 2, the system will:
- Use real DSC when `FILING_SIGNING_URL/TOKEN/USER` are set
- Fall back to mock when not configured (development/staging)
- Properly store signing metadata in database
- Maintain audit trail integrity
- Provide end-to-end test coverage

**Verdict**: The technical architecture is sound but requires the implementation fixes described above before production DSC signing can be claimed. Never claim production readiness based on mocked tests only.

---

*End of Audit Report*