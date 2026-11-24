# Domain 4 — DSC and Digital Signatures

**Verified baseline.** `lib/server/signoff-workflow.ts` implements `MockSigningProvider` and `DscSigningProvider`, and `getSigningProvider()` returns the remote provider only when `FILING_SIGNING_URL/TOKEN/USER` are set, otherwise the **mock**. `lib/server/dsc-status.ts` reports `revocationChecked: false` and explicitly warns that CRL/OCSP is not checked. Certificate validity, key usage, expiry thresholds and fingerprinting exist. `docs/DSC_IMPLEMENTATION_AUDIT.md` records the historical defects; verify which remain before changing code.

The non-negotiable rule: a mock signature must never be mistaken for a statutory signature, and a revoked certificate must never sign.

---

<a id="dsc-01"></a>

### DSC-01 — Formalise the DSC provider abstraction and remove provider-specific logic from workflows

**A. Identity.** Priority **P0** · Complexity **L** · Depends on **ARCH-04** · External **DSC provider sandbox (eMudhra/NCrypted or equivalent)** · Wave **1**

**B. Context and repository investigation.** Inspect `lib/server/signoff-workflow.ts`, `lib/server/dsc-signer.ts`, `lib/engine/filing/signing.ts`, `signing-service.ts`, `lib/server/dsc-status.ts`, `app/api/dsc/sign/route.ts`, and `app/api/dsc/validate/route.ts`. Map every caller of `getSigningProvider`, `signDocument`, `verifySignature` and `getMetadata`. Identify duplicated signing paths between sign-off and filing.

**C. Problem definition.** Signing logic is split across sign-off and filing, with provider selection embedded in workflow code. Expected behaviour: one signing port with adapters (remote HSM, mock/dev, future vendors), one selection policy, and no workflow knowing vendor details.

**D. Implementation instructions.** Define a `DscProvider` port: `sign(hashOrDocument, options)`, `verify(document, signature)`, `describeCertificate()`, `checkRevocation()`, `capabilities()`. Implement adapters that never receive or store private keys. Move selection into a policy module that reads explicit config (`DSC_PROVIDER`, environment, tenant). Preserve the current remote HTTP contract as one adapter. Add capability reporting (timestamp, chain, revocation, PDF signing) so callers can degrade honestly. Keep existing API responses compatible.

**E. Testing strategy.** Unit: policy selection, capability matrix, adapter contract tests (same suite for every adapter). Integration: sign-off and filing both use the same port. Security: no key material in memory dumps/logs; no private key parameter accepted. Negative: unknown provider fails closed. Regression: existing signing tests.

**F. Acceptance criteria.**
- [ ] One signing port and one selection policy exist.
- [ ] Workflows contain no vendor branching.
- [ ] Every adapter passes the same contract suite.
- [ ] Private keys never enter the application.
- [ ] Unsupported capabilities are reported, not faked.
- [ ] Existing sign-off/filing behaviour is preserved where configured.

**G. Evidence and reporting.** Report port design, adapters, callers migrated, contract test results, and external dependencies.

---

<a id="dsc-02"></a>

### DSC-02 — Validate the full certificate chain and statutory key usage

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **DSC-01** · External **CA root/intermediate certificates** · Wave **2**

**B. Context and repository investigation.** Inspect `lib/engine/filing/crypto.ts` (`validateCertificateWithThreshold`, `supportsSigning`, `extractCertificatePEM`, `fingerprintCertificate`) and `lib/server/dsc-status.ts`. Determine whether chain building, issuer verification, basic constraints, EKU and revocation are validated, or only dates/key usage.

**C. Problem definition.** A self-signed or wrong-purpose certificate can currently pass superficial checks. Expected behaviour: a certificate is usable only if it chains to a trusted Indian CA root, has the correct key usage/EKU, is within validity, and is not revoked.

**D. Implementation instructions.** Implement chain building with an explicit trust store (no system-wide implicit trust), signature verification at each link, basic constraints (`CA`, path length), key usage `digitalSignature`/`nonRepudiation`, extended key usage as appropriate, and subject/issuer normalisation. Return a structured result with each check, not a boolean. Handle multiple certificates in a PEM bundle. Do not pin a single vendor; trust roots are configuration with a documented update process. Reject SHA-1 signatures.

**E. Testing strategy.** Unit: valid chain, missing intermediate, wrong root, expired root, self-signed, CA:false violation, wrong key usage, SHA-1, malformed PEM, bundle order. Integration: status endpoint. Negative: cross-signed chain. Regression: existing certificate tests.

**F. Acceptance criteria.**
- [ ] Chain validation uses an explicit trust store and checks every link.
- [ ] Key usage/EKU violations are rejected.
- [ ] The result lists every check with pass/fail and reason.
- [ ] SHA-1 and malformed certificates are rejected.
- [ ] Trust-store updates are documented and versioned.
- [ ] No test relies on the host’s implicit trust.

**G. Evidence and reporting.** Report checks implemented, trust-store source, fixtures, and any CA-specific behaviour requiring confirmation.

---

<a id="dsc-03"></a>

### DSC-03 — Implement CRL revocation checking with caching and fail-closed behaviour

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **DSC-02** · External **CA CRL distribution points** · Wave **2**

**B. Context and repository investigation.** `lib/server/dsc-status.ts` sets `revocationChecked: false` (verified) and warns the user. Search for any CRL fetch, cache or scheduled refresh. Inspect the sign-off path to see whether revocation is consulted before signing.

**C. Problem definition.** A revoked DSC can currently sign. Expected behaviour: a signature is refused when the certificate is revoked, and the revocation result is stored with the evidence.

**D. Implementation instructions.** Read the CRL distribution point from the certificate, fetch over HTTPS with strict timeouts and size limits, verify the CRL signature against the issuing CA, check the serial number, and cache by CRL URL + `nextUpdate`. If the CRL is stale/unreachable, apply an explicit policy: in production, fail closed for statutory signing; in development, allow with a visible warning. Persist `revocationChecked`, source, checkedAt and status with the sign-off evidence. Add a refresh job and metrics.

**E. Testing strategy.** Unit: serial listed/not listed, bad CRL signature, expired CRL, nextUpdate, cache hit/miss, malformed CRL. Integration: sign-off blocked for revoked cert. Network failure: fail-closed in production, warned in dev. Security: SSRF guard on CRL URLs. Negative: CRL from a different CA.

**F. Acceptance criteria.**
- [ ] Revoked certificates cannot sign in production.
- [ ] CRL signature and freshness are verified.
- [ ] Unreachable CRL fails closed in production with a clear remedy.
- [ ] Every sign-off stores the revocation result and source.
- [ ] `revocationChecked` is true only when a real check succeeded.
- [ ] CRL fetching is SSRF-safe and bounded.

**G. Evidence and reporting.** Report CRL sources, cache policy, failure policy, fixtures, and any CA that requires special handling.

---

<a id="dsc-04"></a>

### DSC-04 — Add OCSP checking as the preferred revocation mechanism with CRL fallback

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **DSC-03** · External **CA OCSP responders** · Wave **2**

**B. Context and repository investigation.** Confirm there is no OCSP client today. Inspect certificate AIA extension usage, `dsc-status.ts`, and the signing provider response. Check whether the remote DSC provider already returns a revocation assertion that could be trusted or must be independently verified.

**C. Problem definition.** CRL can be hours stale and large; OCSP gives a timely answer. Expected behaviour: OCSP first, CRL fallback, and a recorded decision that an auditor can reproduce.

**D. Implementation instructions.** Implement an OCSP request builder/parser (or a vetted dependency if one is already present; otherwise hand-write with tests). Use the certificate’s AIA OCSP URL, nonce where supported, strict timeout, response signature verification and freshness (`thisUpdate`/`nextUpdate`). Map `good`, `revoked`, `unknown` and responder errors explicitly. Fall back to CRL per policy. Cache by cert serial + responder, never beyond freshness. Store the OCSP source, producedAt and result with the signature.

**E. Testing strategy.** Unit: good/revoked/unknown, bad signature, stale response, nonce mismatch, malformed ASN.1, timeout. Integration: fallback to CRL; both unavailable → fail closed. Security: SSRF, response size limit. Negative: OCSP response for a different serial.

**F. Acceptance criteria.**
- [ ] OCSP is attempted before CRL and its response signature is verified.
- [ ] `revoked` blocks signing in every environment used for statutory output.
- [ ] `unknown` is treated distinctly from `good`.
- [ ] Fallback and both-unavailable policies are documented and tested.
- [ ] Evidence records the mechanism, source and timestamp.
- [ ] No unbounded network call exists.

**G. Evidence and reporting.** Report OCSP implementation, fixtures, fallback matrix, and responder compatibility notes.

---

<a id="dsc-05"></a>

### DSC-05 — Prohibit mock signing in production and make simulation impossible to mistake

**A. Identity.** Priority **P0** · Complexity **S** · Depends on **—** · External **none** · Wave **0**

**B. Context and repository investigation.** Inspect `getSigningProvider()` and `performSignOff` in `lib/server/signoff-workflow.ts`, `lib/server/dsc-status.ts`, `lib/env.ts`, and the health/preflight endpoints. Verify today’s fallback: missing `FILING_SIGNING_*` returns `MockSigningProvider` (verified). Check whether `NODE_ENV=production` changes that.

**C. Problem definition.** A production deployment without DSC credentials can silently produce mock “signed” deliverables. That is a compliance and reputational hazard. Expected behaviour: production boot refuses mock signing for statutory actions, and any permitted mock signature is unmistakably labelled.

**D. Implementation instructions.** Add a boot assertion: if `NODE_ENV=production` and the effective provider is `mock`, fail startup for the statutory signing feature (or refuse the sign-off endpoint with a 503 and exact missing variables). Add `DSC_ALLOW_MOCK=true` as an explicit, non-default escape hatch for demos, which must stamp every artifact `SIMULATED — NOT A DIGITAL SIGNATURE`. Include provider mode in health and preflight. Make the mock metadata use a non-certificate-shaped identifier so downstream code cannot confuse it with a serial.

**E. Testing strategy.** Unit: environment/provider matrix. Integration: production + mock refuses sign-off; explicit allow produces labelled output. API: 503 envelope with remedy. UI: banner and watermark. Negative: mock metadata cannot satisfy a “real signature” check. Regression: configured remote path unaffected.

**F. Acceptance criteria.**
- [ ] Production cannot produce a mock statutory signature by default.
- [ ] The failure names the missing variables and the remedy.
- [ ] Explicit mock mode labels UI, PDF and API output as simulated.
- [ ] Health/preflight expose the provider mode.
- [ ] A real-signature predicate returns false for mock output.

**G. Evidence and reporting.** Report the environment matrix, guard location, label examples, and any deployment that would now fail (with migration guidance).

---

<a id="dsc-06"></a>

### DSC-06 — Monitor certificate expiry and drive a renewal workflow

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **DSC-02** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `validateCertificateWithThreshold(pem, 30, 7)` in `lib/server/dsc-status.ts`, `app/api/dsc/validate/route.ts`, and any notification/alert code (`lib/server/alerts.ts`, `notification-service.ts`). Determine whether expiry is only displayed or actively alerted.

**C. Problem definition.** A DSC expiring during filing season blocks statutory work. A read-only badge is not a workflow. Expected behaviour: proactive alerts at defined thresholds, a named owner, and a renewal checklist.

**D. Implementation instructions.** Add a scheduled check per tenant/certificate at 60/30/14/7/1 days and on expiry. Emit alerts through the existing notification/outbox system and expose a dashboard. Track acknowledgement and renewal status. Include the certificate fingerprint, issuer, serial and affected GSTINs. Add a renewal runbook and a test mode with a synthetic clock. Do not send secrets or full certificate PEM in notifications.

**E. Testing strategy.** Unit: threshold boundaries, timezone, already expired, no certificate. Integration: scheduler creates one alert per threshold (idempotent). API: dashboard. Negative: duplicate alerts on restart. Security: notification contains no private data.

**F. Acceptance criteria.**
- [ ] Alerts fire at each threshold exactly once per certificate.
- [ ] The dashboard shows expiry, owner, affected entities and renewal state.
- [ ] Expired certificates block statutory signing.
- [ ] Notifications contain no secrets.
- [ ] Restart/retry does not duplicate alerts.
- [ ] Runbook is exercised by a non-author.

**G. Evidence and reporting.** Report thresholds, alert channels, idempotency test, and operational ownership.

---

<a id="dsc-07"></a>

### DSC-07 — Migrate signing evidence from free-text JSON to structured, queryable records

**A. Identity.** Priority **P0** · Complexity **M** · Depends on **ARCH-09, DSC-01** · External **none** · Wave **2**

**B. Context and repository investigation.** Inspect `EngagementDeliverableSignOff` and related models in `prisma/schema.prisma`, `performSignOff`, and `lib/server/audit-trail-export.ts`. The blueprint reports metadata currently written as `JSON.stringify(...)` into `note`; verify the current code before changing it.

**C. Problem definition.** Evidence in a text column cannot be indexed, constrained or reliably certified. Expected behaviour: typed columns or a child table with schema guarantees, while preserving human notes separately.

**D. Implementation instructions.** Add `signatureHash`, `certSerial`, `certFingerprint`, `vendor`, `providerMode`, `signedAt`, `referenceKind`, `revocationStatus`, `revocationCheckedAt`, `timestampToken`, `environment` and `evidenceId`. Backfill by parsing legacy `note` JSON where safe; mark unparseable rows `legacy-unstructured`. Write new data only to structured fields. Add indexes for serial/fingerprint/date. Update export and UI. Provide a rollback migration.

**E. Testing strategy.** Unit: backfill parser, malformed legacy rows, idempotent rerun. Migration: SQLite and PostgreSQL parity; rollback. Integration: sign-off writes structured fields. API: export reads them. Negative: new write to `note` for metadata fails a check.

**F. Acceptance criteria.**
- [ ] New sign-offs store all evidence in structured fields.
- [ ] Legacy rows are backfilled or honestly marked.
- [ ] Audit export reads structured fields only.
- [ ] Both migration sets apply and roll back.
- [ ] No new metadata is written into `note`.
- [ ] Queries by fingerprint/serial are indexed and fast.

**G. Evidence and reporting.** Report schema, backfill counts, migration commands/results, export changes, and any unparseable legacy rows.

---

<a id="dsc-08"></a>

### DSC-08 — Verify signatures independently, including PDF integrity

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **DSC-01, DSC-02** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `verifySignature` in `signoff-workflow.ts`, `lib/engine/filing/crypto.ts`, `receipt-pdf.ts`, and any PDF generation. Determine whether verification only compares a hash or actually validates a CMS/PKCS#7 signature and the PDF byte range.

**C. Problem definition.** Comparing a document hash to a stored hash proves storage integrity, not that a DSC signed it. Expected behaviour: cryptographic verification of the signature and detection of any post-signing modification.

**D. Implementation instructions.** Implement detached CMS/PKCS#7 verification against the signer certificate and chain, including the signed attributes and digest algorithm. For signed PDFs, validate the ByteRange covers the whole document except the signature placeholder and that the signed digest matches. Verify the certificate was valid at signing time (not only now). Return a structured result with signer, time, algorithm, chain and revocation status. Add a public or authenticated verification page. Do not trust `verifySignature` booleans from a remote provider without independent checks.

**E. Testing strategy.** Unit: valid signature, altered byte, wrong certificate, truncated PDF, multiple signatures, timestamped signature. Integration: sign → verify → tamper → fail. API: verification response. Security: no oracle that reveals private data. Negative: hash-only metadata cannot pass.

**F. Acceptance criteria.**
- [ ] Verification proves the signature, not just a hash.
- [ ] Any post-signing modification fails.
- [ ] Certificate validity at signing time is checked.
- [ ] Signer identity and algorithm are reported.
- [ ] Hash-only/legacy records are labelled non-verifiable.
- [ ] Verification works on exported files.

**G. Evidence and reporting.** Report verification method, fixtures, PDF handling, and limits (e.g. unsupported revisions).

---

<a id="dsc-09"></a>

### DSC-09 — Add trusted timestamping and fingerprint lifecycle management

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **DSC-08** · External **RFC 3161 TSA** · Wave **3**

**B. Context and repository investigation.** Search for `timestamp`, TSA, RFC 3161 and `signedAt` usage. Inspect how `signedAt` is set (local clock?) and whether the signing provider can return a trusted timestamp. Check the audit chain’s time source.

**C. Problem definition.** A local `new Date()` is not proof of when a document was signed. Expected behaviour: a trusted timestamp token bound to the signature, plus a documented fingerprint and rotation history.

**D. Implementation instructions.** Add optional RFC 3161 timestamping through a configurable TSA. Verify the timestamp token signature, nonce and message imprint. Store the token with the signature evidence. Add a certificate fingerprint registry with first-seen/last-seen, serial, issuer and revocation state. Handle clock skew explicitly and never silently replace a failed timestamp with local time. Provide a feature flag and a clear “timestamp unavailable” state.

**E. Testing strategy.** Unit: token verification, wrong imprint, expired TSA cert, clock skew, nonce mismatch. Integration: sign with/without TSA. Negative: TSA unreachable does not fabricate a timestamp. API: evidence includes token. Security: TSA URL SSRF guard.

**F. Acceptance criteria.**
- [ ] Timestamp tokens are verified before storage.
- [ ] A failed timestamp is recorded as unavailable, never faked.
- [ ] Fingerprint history is queryable.
- [ ] TSA configuration is documented and optional.
- [ ] Clock skew is bounded and logged.
- [ ] Evidence export includes the token and verification result.

**G. Evidence and reporting.** Report TSA integration, fixtures, failure behaviour, and external account requirements.

---

<a id="dsc-10"></a>

### DSC-10 — Build DSC audit export and independent verification

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **DSC-07, DSC-08, ARCH-09** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `lib/server/audit-trail-export.ts`, `app/api/reports/audit-trail/route.ts`, `app/verify/*`, and `lib/server/receipt-audit-bundle.ts`. Determine whether DSC evidence is included and whether a third party can verify it without the app.

**C. Problem definition.** An auditor should not have to trust the vendor’s UI. Expected behaviour: a portable bundle with signatures, certificates, timestamps, revocation evidence and a verifier that runs offline.

**D. Implementation instructions.** Export a bundle containing the signed document, signature, signer certificate chain, timestamp token, revocation evidence, audit-chain segment, manifest and verification instructions. Provide a standalone verification script/endpoint that checks hashes, signature, chain, timestamp and revocation snapshot. Include a clear statement that revocation is checked as-of a stated time. Redact unrelated tenant data. Add a generated verification report. Log export as an audit event.

**E. Testing strategy.** Unit: bundle manifest, missing artifacts, tamper. Integration: export → offline verify. API: authorization and tenant isolation. Negative: bundle with a revoked cert must report failure. Accessibility: report is readable. Regression: existing audit export.

**F. Acceptance Criteria.**
- [ ] The bundle contains every artifact needed for independent verification.
- [ ] Offline verification succeeds without application access.
- [ ] Tampering or a revoked certificate fails verification.
- [ ] The report states the verification time and limitations.
- [ ] Cross-tenant export is denied and logged.
- [ ] Legacy/hash-only records are labelled.

**G. Evidence and reporting.** Report bundle format, verifier usage, test output, and what a third party still cannot prove.
