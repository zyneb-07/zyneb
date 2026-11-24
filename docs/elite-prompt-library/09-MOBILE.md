# Domain 9 — Mobile Application

**Verified baseline.** There is **no `mobile/` or Expo project** in the repository. The server-side capture contract exists: `POST /api/mobile/invoice-capture` accepts `ocrText` and creates a draft GST invoice via `lib/server/mobile-capture.ts`; a photo without text is rejected with 422. `app/api/mobile/native-features/route.ts` exists. A PWA manifest and `/offline` fallback exist, but they are not a native capture app.

Build the mobile app against the existing API contract. Do not fork invoice logic into the client; the server remains the source of truth.

---

<a id="mob-01"></a>

### MOB-01 — Create the Expo application architecture and shared contract

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **—** · External **Expo/EAS account** · Wave **3**

**B. Context and repository investigation.** Inspect `app/api/mobile/invoice-capture/route.ts`, `app/api/mobile/native-features/route.ts`, `lib/server/mobile-capture.ts`, auth routes, and the root `package.json`/workspace layout. Confirm no mobile project exists and decide whether `mobile/` is a separate package or a monorepo workspace without breaking the Next build.

**C. Problem definition.** The “capture at a client’s office” workflow is a promise without an app. Expected behaviour: a native app that authenticates, captures, extracts and submits drafts, using shared types and the existing API.

**D. Implementation instructions.** Create `mobile/` with Expo + TypeScript, React Navigation, a typed API client generated from a shared contract, environment profiles (dev/staging/prod), and a feature-flag/module gate matching the server. Share DTO types via a small `packages/contracts` or copied generated types; do not duplicate business rules. Add a mock server mode for local development. Ensure the root Next build ignores `mobile/` and CI handles it separately.

**E. Testing strategy.** Unit: API client, config, navigation guards. Component: capture screen states. E2E (Maestro/Detox): login → capture → review → submit against a stub. Build: iOS/Android compile. Regression: root build unaffected.

**F. Acceptance criteria.**
- [ ] `mobile/` builds for iOS and Android.
- [ ] API types are shared or generated, not hand-duplicated.
- [ ] Dev/staging/prod config cannot be mixed.
- [ ] The root web build is unaffected.
- [ ] A mock mode enables offline development.
- [ ] No invoice calculation logic lives only in the client.

**G. Evidence and reporting.** Report project structure, shared contract approach, build output, and platform limitations.

---

<a id="mob-02"></a>

### MOB-02 — Implement authentication and secure mobile sessions

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **MOB-01** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect `lib/server/auth-service.ts`, `lib/auth/*`, `lib/server/mfa.ts`, `lib/server/tokens.ts`, phone/OTP login, and API key auth. Determine the supported login methods and token lifetime/refresh model.

**C. Problem definition.** A mobile session stored insecurely can expose client financial data. Expected behaviour: short-lived access tokens, secure refresh, device binding, biometric unlock and remote revocation.

**D. Implementation instructions.** Use Keychain (iOS) / Keystore (Android) for tokens; never AsyncStorage. Implement OTP/password/SSO as supported, with MFA where required. Add refresh rotation and server-side device/session records with revocation. Bind sessions to a device identifier where policy allows. Add biometric gate for reopening and a screenshot/background privacy shield. Handle logout, token expiry, org switch and account disable. Do not store passwords or DSC secrets on the device.

**E. Testing strategy.** Unit: token storage adapter, refresh, expiry, revocation. Integration: login/logout/refresh against stub. Security: no tokens in logs/backups; jailbreak/root behaviour. E2E: biometric gate, background privacy. Negative: revoked refresh token, expired access token, disabled user.

**F. Acceptance criteria.**
- [ ] Tokens are stored only in platform secure storage.
- [ ] Refresh rotation and revocation work server-side.
- [ ] Backgrounding hides sensitive screens.
- [ ] A disabled/revoked user cannot continue.
- [ ] No password/DSC secret is persisted on device.
- [ ] MFA is enforced where the tenant requires it.

**G. Evidence and reporting.** Report auth flows, storage, session records, security tests, and residual risks.

---

<a id="mob-03"></a>

### MOB-03 — Build camera-based invoice capture with quality guidance

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **MOB-01** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect the capture API contract and `mobile-capture.ts` expectations. Determine image formats, size limits and whether multi-page capture is supported. Check existing upload/storage code for presigned URL patterns.

**C. Problem definition.** Poor photos produce poor OCR and wrong drafts. Expected behaviour: guided capture with edge detection, blur/glare warnings, multi-page support and a review-before-upload step.

**D. Implementation instructions.** Implement camera and library capture with document edge detection (or a crop UI), perspective correction, resolution/compression targets, blur/glare/darkness checks, multi-page ordering and retake. Show a thumbnail review before extraction. Upload via a resumable/presigned path with progress and cancel. Preserve the original; send only the processed image for OCR. Work offline by queueing the local file.

**E. Testing strategy.** Unit: quality checks, compression, file naming. Component: capture states. E2E: permission denied, cancel, retake, multi-page, offline. Device: low-light/blur fixtures. Security: no gallery access beyond selection.

**F. Acceptance criteria.**
- [ ] Users get actionable guidance for blur/glare/crop.
- [ ] Multi-page capture preserves order.
- [ ] Uploads are resumable and cancellable.
- [ ] Originals are preserved locally until sync succeeds.
- [ ] Permissions are requested with rationale and denial handled.
- [ ] Image size meets the documented budget.

**G. Evidence and reporting.** Report capture flow, quality thresholds, device tests, and image-size measurements.

---

<a id="mob-04"></a>

### MOB-04 — Run OCR on-device and submit only extracted text by default

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **MOB-03** · External **ML Kit / Vision (on-device)** · Wave **3**

**B. Context and repository investigation.** Inspect `mobile-capture.ts` (expects `ocrText`, no server OCR) and the native-features route. Confirm the server contract and confidence fields. Decide whether the app uses ML Kit (Android), Vision (iOS), or a cross-platform wrapper; document the data flow.

**C. Problem definition.** Uploading every image to a server/vendor increases privacy risk. Expected behaviour: on-device OCR by default, with the extracted text posted to the existing endpoint; images stay local unless the user opts into server OCR.

**D. Implementation instructions.** Integrate on-device OCR with language hints (English + Hindi where supported), block/page structure and confidence. Map OCR output to the API `ocrText` contract while preserving line breaks and table structure. Post text + device metadata (model, OCR version) and let the server extract fields. Provide a fallback to server OCR only with explicit consent. Cache OCR results per image hash. Do not send images by default.

**E. Testing strategy.** Unit: text formatting, language selection, confidence mapping. Integration: on-device result → API draft. Device: clean/blurred/multi-page/Devanagari. Negative: no text → 422 with actionable message. Privacy: no image upload without opt-in.

**F. Acceptance criteria.**
- [ ] OCR runs on-device by default.
- [ ] Only text and metadata are sent to the existing endpoint.
- [ ] Images are uploaded only with explicit opt-in.
- [ ] Language and confidence are recorded.
- [ ] Zero-text captures produce the documented 422 and guidance.
- [ ] OCR results are cached by image hash.

**G. Evidence and reporting.** Report engine, languages, data flow, device results, and accuracy dependency on OCR-10.

---

<a id="mob-05"></a>

### MOB-05 — Build an offline-first capture queue with idempotent submission

**A. Identity.** Priority **P1** · Complexity **L** · Depends on **MOB-04** · External **none** · Wave **3**

**B. Context and repository investigation.** Inspect the capture API, any idempotency support, and `lib/server/gst-invoices.ts` for duplicate handling. Determine whether the server accepts a client-generated request ID.

**C. Problem definition.** Client-site connectivity is unreliable; losing a capture loses billable work. Expected behaviour: captures persist locally, submit exactly once, and survive app restart and airplane mode.

**D. Implementation instructions.** Add a local SQLite queue with states `captured`, `ocr_done`, `queued`, `uploading`, `submitted`, `failed`, `needs_review`. Store images in app-private storage and metadata in SQLite. Generate a client request ID and require server-side idempotency. Retry with exponential backoff and a max age. Show queue status and manual retry. Encrypt local data where the platform supports it. Never delete a capture until the server confirms persistence.

**E. Testing strategy.** Unit: state machine, idempotency key, retry policy. Integration: airplane mode → capture → reconnect → submit exactly once. Recovery: app kill mid-upload. Negative: duplicate request, expired session, storage full. Security: local data encrypted/private.

**F. Acceptance criteria.**
- [ ] Captures survive app restart and airplane mode.
- [ ] Exactly one server draft is created per capture.
- [ ] Failed items are visible and retryable.
- [ ] Data is not deleted before confirmed persistence.
- [ ] Local storage is app-private/encrypted where supported.
- [ ] Storage-full and permission errors are handled.

**G. Evidence and reporting.** Report queue schema, state machine, idempotency contract, and recovery tests.

---

<a id="mob-06"></a>

### MOB-06 — Implement reliable background synchronization

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **MOB-05** · External **OS background APIs** · Wave **4**

**B. Context and repository investigation.** Inspect the queue and API limits, auth refresh, and device APIs available in Expo. Determine whether background fetch is permitted for the chosen workflow and what the OS limits are.

**C. Problem definition.** Foreground-only sync forces users to keep the app open; aggressive OS limits can silently stop uploads. Expected behaviour: best-effort background sync with honest status and a foreground fallback.

**D. Implementation instructions.** Use the platform background task API with a bounded work window, network/battery constraints, and a single-flight lock. Refresh auth before work. Sync oldest-first with per-item retry and a global cap. Surface last-sync time and pending count. Do not promise guaranteed background execution. Stop on auth failure and prompt re-login. Log sync outcomes without content.

**E. Testing strategy.** Unit: scheduler, single-flight, backoff. Integration: background task stub. Device: low battery, no network, OS kill. Negative: expired token, too many items. Regression: foreground sync.

**F. Acceptance criteria.**
- [ ] Background sync never runs concurrently with itself.
- [ ] Pending items and last sync are visible.
- [ ] Auth failure stops sync and prompts re-login.
- [ ] Battery/network constraints are respected.
- [ ] Foreground sync remains reliable when background is unavailable.
- [ ] No content is written to logs.

**G. Evidence and reporting.** Report platform limits, scheduling, device tests, and honesty of UI status.

---

<a id="mob-07"></a>

### MOB-07 — Resolve sync conflicts without losing data

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **MOB-05, MOB-06** · External **none** · Wave **4**

**B. Context and repository investigation.** Inspect draft invoice update semantics, server timestamps/versioning, and review-task states. Determine what happens if an invoice is edited on the web while a mobile draft is pending.

**C. Problem definition.** Last-write-wins can overwrite a reviewer’s correction or duplicate an invoice. Expected behaviour: explicit conflict detection with a deterministic resolution and audit trail.

**D. Implementation instructions.** Add version/ETag or `updatedAt` concurrency checks on draft update. On conflict, fetch the server version, show a field-level diff, and let the user keep local, keep server or merge. Never silently overwrite. If the invoice was already posted, create a correction/review task instead. Persist both versions and the chosen resolution. Add a conflict count metric.

**E. Testing strategy.** Unit: conflict detection, merge rules. Integration: web edit + mobile submit. API: version mismatch returns 409 with current state. Negative: silent overwrite. Recovery: conflict after app restart. Audit: resolution recorded.

**F. Acceptance Criteria.**
- [ ] Concurrent edits produce a 409/conflict task, never silent overwrite.
- [ ] The user sees a field-level diff.
- [ ] Resolution is audited and both versions retained.
- [ ] Posted invoices cannot be overwritten by a mobile draft.
- [ ] App restart preserves unresolved conflicts.
- [ ] Conflict rate is measurable.

**G. Evidence and reporting.** Report concurrency model, conflict UX, tests, and remaining ambiguity.

---

<a id="mob-08"></a>

### MOB-08 — Harden device security and data-at-rest protection

**A. Identity.** Priority **P1** · Complexity **M** · Depends on **MOB-02, MOB-05** · External **MDM (optional)** · Wave **4**

**B. Context and repository investigation.** Inspect local storage, auth, screenshot handling and any jailbreak detection. Check the tenant security policy surface and whether firms can require device controls.

**C. Problem definition.** Mobile devices are lost and shared; client financial data and session tokens need protection beyond a login screen. Expected behaviour: encrypted local data, privacy screens, root/jailbreak signals and remote wipe/revocation.

**D. Implementation instructions.** Encrypt queue/database with platform keychain-backed keys. Block screenshots on sensitive screens where the OS allows; show a privacy shield in the app switcher. Detect root/jailbreak and report (do not silently brick). Support remote session revocation and local wipe on logout/account disable. Disable clipboard for sensitive fields. Add an optional tenant policy requiring biometrics/MDM. Do not store DSC private keys on the device.

**E. Testing strategy.** Unit: storage encryption config, policy evaluation. Device: app-switcher screenshot, rooted device, lost-device revocation. Security: key extraction attempt, logs. Negative: policy violation is reported, not bypassed. Regression: normal capture.

**F. Acceptance criteria.**
- [ ] Local queue data is encrypted with a keychain-backed key.
- [ ] Sensitive screens are protected in the app switcher.
- [ ] Remote revocation wipes local session/data.
- [ ] Root/jailbreak is detected and reported per policy.
- [ ] Sensitive fields are excluded from clipboard.
- [ ] No DSC private key exists on device.

**G. Evidence and reporting.** Report controls, device tests, policy options, and residual risks.

---

<a id="mob-09"></a>

### MOB-09 — Add privacy-respecting crash reporting and product analytics

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **MOB-01** · External **crash/analytics vendor** · Wave **4**

**B. Context and repository investigation.** Inspect existing error tracking (`lib/server/error-tracking.ts`), privacy docs, and consent. Determine what telemetry is permitted and whether the mobile app needs a separate DPA.

**C. Problem definition.** Crash visibility is essential, but invoice content must never leak into telemetry. Expected behaviour: crash reports with stack traces and device context, scrubbed of PII/financial data, plus minimal activation analytics.

**D. Implementation instructions.** Integrate a crash reporter with symbol upload, release/version tagging and breadcrumbs that exclude content, OCR text, tokens and filenames. Add opt-in analytics for activation events (`app_open`, `capture_started`, `ocr_completed`, `draft_submitted`, `review_resolved`) with no invoice values. Provide a kill switch and tenant-level disable. Document retention and subprocessor. Test scrubbing.

**E. Testing strategy.** Unit: scrubbing filters. Integration: forced crash appears with no content. Privacy: token/GSTIN/amount never present. Consent: disabled tenant emits nothing. Regression: release symbolication.

**F. Acceptance criteria.**
- [ ] Crash reports symbolicate for each release.
- [ ] No invoice content, token, GSTIN or filename appears in telemetry.
- [ ] Analytics are opt-in and tenant-disableable.
- [ ] Retention and subprocessor are documented.
- [ ] A forced crash is traceable without content leakage.
- [ ] Scrubbing is tested, not assumed.

**G. Evidence and reporting.** Report events, scrubbing rules, vendor/DPA, and test evidence.

---

<a id="mob-10"></a>

### MOB-10 — Automate mobile release, signing and staged rollout

**A. Identity.** Priority **P2** · Complexity **M** · Depends on **MOB-01…09** · External **Apple/Google developer accounts; EAS** · Wave **4**

**B. Context and repository investigation.** Inspect existing CI workflows, versioning, changelog and release process. Determine whether any mobile signing assets exist (none expected). Check the web release gates that should also apply to mobile.

**C. Problem definition.** Manual mobile releases are slow and error-prone, and a bad build cannot be recalled. Expected behaviour: reproducible builds, signed artifacts, staged rollout and a tested rollback/kill-switch path.

**D. Implementation instructions.** Add an EAS build/release workflow with environment profiles, version/build number automation, signing secret management, changelog and release notes. Gate on typecheck, unit tests, E2E smoke and the shared contract. Use internal track → staged rollout → production. Add feature flags for risky features and a server-side minimum-version gate. Document rollback (halt rollout, server compatibility). Never store signing keys in the repo.

**E. Testing strategy.** CI dry run, build reproducibility, version bump, signature verification. Staged rollout config test. Negative: build with missing secret fails safely. Compatibility: old app version against new server.

**F. Acceptance criteria.**
- [ ] Builds are reproducible and signed via CI secrets.
- [ ] Version/build numbers are automatic and traceable to a commit.
- [ ] Staged rollout and halt are documented and tested.
- [ ] A server minimum-version gate protects incompatible clients.
- [ ] Signing keys are never committed.
- [ ] Release notes are generated from the changelog.

**G. Evidence and reporting.** Report pipeline, signing, rollout, compatibility test, and store-account steps outside the repo.
