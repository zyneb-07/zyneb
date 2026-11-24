# Video 4: DSC Sign-off Process

## Title: Digital Signature Certificate Sign-off in Ledgerly

### Duration: 4:00
### Target Audience: CA firms, compliance partners

## Segment 1: Introduction (0:00-0:30)
- Welcome
- Why DSC sign-off replaces manual upload processes
- Legal compliance: statutory filings require genuine DSC signatures

## Segment 2: Mock DSC vs Real DSC (0:30-1:15)
- When Mock DSC is used (no FILING_SIGNING_* env vars)
- When Real DSC is configured (all 3 env vars set)
- Provider fallback: automatic MockSigningProvider degradation
- Security: workspace isolation and RLS enforcement
- Demo: Comparing mock vs real DSC sign-off

## Segment 3: Step-by-Step Sign-off Workflow (1:15-2:15)
- Navigating to deliverable sign-off
- Selecting the version to sign
- Running sign-off with Mock DSC (development)
- Running sign-off with Real DSC (production setup)
- Verifying signed metadata: signatureHash, certSerial, timestamp
- Audit trail: tamper-evident chain stored in database
- Demo: Complete sign-off flow end-to-end

## Segment 4: Verification & Validation (2:15-2:45)
- Verifying signed document integrity
- Checking certificate expiry and revocation status
- Understanding the verification endpoint response
- Error handling: failed verification, expired cert, revoked cert
- Demo: Verifying a previously signed document

## Segment 5: Cross-Tenant Isolation (2:45-3:20)
- How workspace/org isolation prevents tenant data leakage
- RLS policies in sign-off workflow
- Auth requirements: requireAuth guard on sign-off routes
- Demo: Attempting cross-tenant access (should be blocked)

## Segment 6: Production Checklist & Summary (3:20-4:00)
- Checklist: FILING_SIGNING_URL, TOKEN, USER configured?
- Checklist: Certificate validity period
- Checklist: ALLOW_INSECURE_PROD_TRANSPORTS escape hatch
- Preview of Video 5: Tally Import & Migration
- Key takeaways: mock fallback, provider switching, audit compliance

## Production Notes:
- Show both Mock and Real DSC sign-off flows
- Highlight the "no throw when env vars missing" graceful degradation
- Include on-screen type annotations for API calls
- Emphasize the audit chain integration
- Add "TEST DATA" watermarks where appropriate