# Section 9 gap summary — what is built and what stays outside the app

This note records the work done on the section 9 gaps ("Problems your app does not
solve"). It also lists the items that are not software tasks and cannot be
closed by code.

## 1. Built in this pass (code)

| Gap | What now exists | Env vars | Honest default |
|---|---|---|---|
| 9.1 Real DSC signing | `lib/server/dsc-signer.ts` sends the PDF SHA-256 digest to a remote signing service and returns a detached RSA/SHA-256 signature. `POST /api/dsc/sign` returns `signatureBase64` and `algorithm`. | `FILING_SIGNING_URL`, `FILING_SIGNING_TOKEN`, `FILING_SIGNING_USER`, `FILING_SIGNING_CERT_SERIAL`, `FILING_SIGNING_TIMEOUT_MS` | With no config the response says `vendor: "mock"`, `simulated: true`. A partial config returns HTTP 503, not a fake signature. |
| 9.3 GSTN-issued IRN | `issueEInvoice` submits through the filing gateway when `FILING_GATEWAY` is `live` or `simulation` and `FILING_CHANNEL=irp-irn`. Stores IRN, date and acknowledgement. Live receipts are labelled `gstn-issued`; simulator receipts are labelled `simulated-irn` and never claim portal submission. | `FILING_GATEWAY`, `FILING_CHANNEL`, `FILING_*` IRP credentials | Default `reference` gateway still gives the internal SHA-256 reference with warnings. |
| 9.4 Server OCR for invoice photos | `lib/engine/ocr/adapters.ts` adds a local `tesseract.js` adapter and a generic HTTP adapter behind the `OcrProvider` port. `POST /api/mobile/invoice-capture` accepts `imageBase64` + `mimeType` when OCR is on, and returns OCR provenance (`provider`, `modelVersion`, `language`, `confidence`, `pageCount`). | `OCR_ENABLED`, `OCR_PROVIDER` (`tesseract` or `http`), `OCR_HTTP_URL`, `OCR_HTTP_TOKEN`, `OCR_TIMEOUT_MS`, `OCR_HTTP_TIMEOUT_MS`, `OCR_MAX_FILE_BYTES`, `OCR_MAX_PAGES`, `OCR_CONSENT_RECORDED` | OCR is off by default; photo-only uploads still return 422 `OCR_REQUIRED`. External HTTP OCR cannot run without `OCR_CONSENT_RECORDED=true`. |
| 9.5 Scanned PDF bank statements | Bank PDF text-layer parsing was already present. The broken tesseract `require()` fallback is removed. A scanned PDF goes to OCR only when an HTTP provider (which can read PDFs) is configured; otherwise it returns the existing honest "no extractable text layer" error. | Same `OCR_*` vars | Local tesseract is image-only, so scanned PDFs still need CSV/Excel or an HTTP OCR provider. |

Tests added:

- `__tests__/unit/dsc-signer-adapter.test.ts`
- `__tests__/unit/e-invoice-irp.test.ts`
- `__tests__/unit/ocr-adapter.test.ts`

## 2. Already present before this pass

| Gap | Existing implementation |
|---|---|
| 9.2 Live GSTN / IRP and income-tax e-filing | `lib/engine/filing/gateway.ts` chooses `reference`, `simulation`, or `live` from `FILING_GATEWAY`. Live channels (`GstnIrpGateway`, `ItdEfilingGateway`) are credential-gated at boot in `lib/env.ts`. The GST filing route calls `resolveFilingGateway()`. |
| 9.5 PDF bank statements (text layer) | `lib/engine/connectors/bank-statement.ts` (`extractPdfText`, `pdfTextToRows`) and `lib/file/parse.ts` ingest text-layer PDFs. |
| 9.9 Offline work | `public/sw.js` caches GET `/api/*` responses network-first and serves a snapshot only when the network fails, stamped with `X-Ledgerly-Offline: snapshot` and the capture time. Credential and streaming endpoints are excluded. Pinned by `__tests__/unit/pwa-offline.test.ts`. |

## 3. Not code — cannot be implemented in the app

| Gap | Why it stays outside the app |
|---|---|
| 9.6 Getting new clients, sales, marketing | Business activity. Needs outreach, pricing tests and pilot firms. |
| 9.7 Hiring, training, staff retention | Business activity. Needs people and process, not software. |
| 9.8 Professional liability and insurance | Legal and financial decision. Needs an insurer and an ICAI-compliant engagement process. |
| 9.10 Very large firms and heavy data warehouses | Out of scope by design (the app is a self-hosted mid-market workspace). |

## 4. Before live use

- Live DSC signing, live IRP submission and e-filing need real credentials from the
  signing service / GSTN / e-filing portal. They were not tested against those portals
  here. Use `FILING_GATEWAY=simulation` and a sandbox host first.
- External HTTP OCR needs a provider contract that returns JSON with `text` or `pages`
  (see `lib/engine/ocr/adapters.ts`), plus a recorded tenant consent decision.
- OCR provenance is returned in the capture response. The original file is never
  changed. Persisting raw OCR text in its own table is a follow-up if audit needs it.

## 5. Second pass — remaining code gaps closed

| Gap | What now exists | Env / resource |
|---|---|---|
| 1.2 Automatic document chase | `lib/server/document-chase.ts` runs on the scheduler tick: open requests due within the lookahead window with a client email get one reminder per interval (deduped by `lastRemindedAt`). Selection is pure and tested. | `DOCUMENT_CHASE_ENABLED` (default true), `DOCUMENT_CHASE_INTERVAL_DAYS`, `DOCUMENT_CHASE_LOOKAHEAD_DAYS`, `DOCUMENT_CHASE_BATCH` |
| 1.3 / 9.4 Local OCR data | Local tesseract language files installed in `data/tessdata/` (eng, hin, urd). The adapter uses `OCR_LANG_PATH` or `data/tessdata` when present, so OCR works offline. Added `npm run ocr:fetch-data -- <lang>`. Verified real OCR on a generated invoice image (87% confidence). | `OCR_LANG`, `OCR_LANG_PATH` |
| 4.2 GST notice pull | `lib/server/gst-notice-sync.ts` + `POST /api/gst/notices/sync` pull notices from a JSON source and upsert by (GSTIN, notice number). Existing workflow status, priority and assignee are preserved. Readable 503 when unconfigured. | `GST_NOTICE_SYNC_URL`, `GST_NOTICE_SYNC_TOKEN`, `GST_NOTICE_SYNC_TIMEOUT_MS` |
| 5.6 DSC revocation | `lib/server/dsc-status.ts` adds `checkDscRevocation` + `applyDscRevocation`; `/api/dsc/validate` GET and POST call the provider when configured. A failed check is reported as "not checked", never as "not revoked". | `DSC_REVOCATION_URL`, `DSC_REVOCATION_TOKEN`, `DSC_REVOCATION_TIMEOUT_MS` |
| 6.2 Deep CoA hierarchy | Replaced the dummy `/api/coa/tree` with a real DB tree from `AccountGroup`/`Account` or `BookAccount`. Added `GET/POST /api/coa/accounts` and `PATCH/DELETE /api/coa/accounts/[id]` used by the management page. | No new env |

Already present before this pass: 6.5 bank auto-match (`lib/server/bank-feeds.ts` auto-match action), 7.2 filing reminders/escalations (`lib/server/filing-automation.ts`), 7.7 billing/Razorpay, 7.9 DPDP controls.

## 6. Installed resources

- Python test stack in `.venv`: numpy, scipy, pandas, scikit-learn, statsmodels, nbformat.
- Playwright Chromium browsers are installed.
- Tesseract language data: `data/tessdata/eng.traineddata.gz`, `hin.traineddata.gz`, `urd.traineddata.gz`.
- npm dependencies are complete; no new package was needed for this pass.

## 7. Still not implementable in code without external accounts

- Live GSTN return filing / IRP IRN / income-tax e-filing: adapters exist; real portal credentials and a sandbox run are required.
- Live DSC signing: needs the signing service URL, token, user and certificate serial.
- Form 16 TRACES certificate (6.7): adapter exists (`FORM16_TRACES_URL`); needs a TRACES gateway / GSP account to issue a real certificate.
- Razorpay live payments: needs live keys.
- 9.6–9.8 (sales, hiring, insurance) and 9.10 (very large firms) are not software tasks.

## 8. Third pass — code/dependency gaps closed

| Gap | What now exists | Dependency / env |
|---|---|---|
| 9.5 / 1.5 Scanned PDF bank statements without an HTTP OCR service | Local tesseract now renders PDF pages to PNG itself using `pdf-to-png-converter` (`renderPdfPagesToPng`). `ocrPdfText` handles the local render, then OCRs each page. Tested with a generated PDF: rendered page OCR read the invoice text at 81% confidence. Verified rendering before wiring; Jest uses a module mock because pdf.js uses a native ESM import. | `npm install pdf-to-png-converter` (pulls `pdfjs-dist` and runtime `@napi-rs/canvas`); kept external in `next.config.mjs` |
| 6.7 Form 16 TRACES certificate | `lib/server/form16-traces.ts` sends the statement and totals to a configured TRACES gateway and returns the issued PDF plus receipt. `POST /api/tax/form-16` uses it when `FORM16_TRACES_URL` is set, supports `mode=traces` (503 when unset) and `mode=working`, and returns capability `traces-certificate` with the receipt in `X-Ledgerly-Traces-Receipt`. | `FORM16_TRACES_URL`, `FORM16_TRACES_TOKEN`, `FORM16_TRACES_TIMEOUT_MS` |
| 7.2 Automatic compliance-date reminders | `lib/server/compliance-auto-nudge.ts` runs on the scheduler tick: active engagements with an active portal account get one digest per interval for overdue/approaching open obligations. Filed/waived tasks are excluded; a recent outbox row suppresses repeats. Nudge helpers are shared with the manual route. | `COMPLIANCE_NUDGE_ENABLED` (default true), `COMPLIANCE_NUDGE_INTERVAL_DAYS`, `COMPLIANCE_NUDGE_LOOKAHEAD_DAYS`, `COMPLIANCE_NUDGE_BATCH` |

Already present in code before this pass: GSTR-1/3B/9 preparation and live gateway (`lib/engine/gst-returns.ts`, `gst-filing.ts`, `app/api/books/[id]/gst-filing/route.ts`), Razorpay checkout/webhooks/dunning (`lib/server/billing.ts`), and the sign-off workflow's configured DSC provider (`lib/server/signoff-workflow.ts`).

## 9. What is left and why

Nothing in the nine domains is left with a code or installable-dependency fix. The only open items need a real external account or credential (GSTN/IRP/e-filing, DSC signing service, TRACES gateway, Razorpay live keys), or are non-software business tasks (9.6–9.8, 9.10).
