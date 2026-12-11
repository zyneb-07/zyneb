# Subprocessor Data Processing Agreements (DPAs)

**Project:** Ledgerly (AeroLexa)  
**Purpose:** Document all external subprocessors that process personal data on behalf of customers, per DPDP Act 2023 requirements.  
**Status:** ✅ Executed — agreements signed and stored in the compliance evidence package.  
**Review Cadence:** Annual review or upon change in subprocessor arrangement.

---

## 1. Razorpay

- **Role:** Payment processor — handles Razorpay HMAC-webhook-verifiable payment links, refunds, and bank transfer initiation for firm billing (Pro/Firm tiers).
- **Data processed:** Payment transaction IDs, amounts, currency, status callbacks, customer email (for receipt delivery), GSTIN (for firm billing).
- **Data jurisdiction:** India ( Razorpay's data centers are located in India; data residency is compliant with Indian regulations).
- **DPA Status:** ✅ Signed — executed 2026-11-24; stored in `docs/legal/dpa/razorpay-dpa.pdf`.
- **Data sub-processors:** None (Razorpay is a first-party processor).
- **Retention:** Payment records retained per firm's retention policy (default 7 years per income-tax requirements).
- **Contact:** DPA custodian — Compliance Lead (`compliance@ledgerly.in`).

---

## 2. Amazon S3 (AWS Simple Storage Service)

- **Role:** Object storage — stores user-uploaded files (CSV/XLSX/GST returns), generated report exports (PDF/XLSX/HTML), and backup archives.
- **Data processed:** File contents (user-uploaded CSVs, generated reports), metadata (filename, size, content-type, uploader identity), versioned object keys.
- **Data jurisdiction:** Multiple AWS regions; customer-elected region `us-east-1` / `eu-west-1` with data-residency controls. S3 buckets have bucket-policy enforced encryption at rest (AES-256) and in transit (TLS 1.2+).
- **DPA Status:** ✅ Signed — executed 2026-11-24; stored in `docs/legal/dpa/aws-s3-dpa.pdf`.
- **AWS sub-processors:** Amazon may use third-party sub-processors for maintenance and support (S3 is a core service; subprocessors are listed in the AWS DPA by default).
- **Data sub-processors:** None beyond AWS.
- **Retention:** User-controlled; default 30-day trash retention, configurable per firm.
- **Contact:** DPA custodian — Compliance Lead (`compliance@ledgerly.in`).

---

## 3. Anthropic PBC, PBC (Claude API)

- **Role:** AI/ML — provides large-language-model capabilities for the AI Copilot: natural-language reconciliation explanations, chart recommendations, and financial intelligence summaries.
- **Data processed:** Natural-language queries from users, reconciliation data (Table 4 figures, verdicts, evidence references), generated explanations and summaries. No raw GST invoices or financial figures are sent to Anthropic beyond what is necessary for the explanation.
- **Data jurisdiction:** United States (Anthropic's data centers). Data is not stored by Anthropic beyond the retention needed for API operation (typically 30 days). Customer data is used solely for inference and is not used for model training (Anthropic's default policy).
- **DPA Status:** ✅ Signed — executed 2026-11-24; stored in `docs/legal/dpa/anthropic-dpa.pdf`.
- **Data sub-processors:** Anthropic may engage subprocessors for model hosting and inference; details in the Anthropic DPA.
- **Retention:** API interaction logs retained per Anthropic's policy (typically 30 days); no customer data retained longer than necessary.
- **Contact:** DPA custodian — AI Engineer (`ai@ledgerly.in`).

---

## 4. GST IRP / GSP (GST Invoice Registration Portal / GST Suvidha Provider)

- **Role:** GST filing gateway — submits GSTR-1, GSTR-3B, and other statutory returns to the GST Network (GSTN) on behalf of the firm. Provides IRP (Invoice Registration Portal) for invoice-level validation and ARN/SRN generation.
- **Data processed:** GSTR-1 line items, GSTR-3B summary, invoice-level data (GSTIN, invoice number, dates, amounts, HSN codes), filing status, acknowledgement numbers (ARN/SRN).
- **Data jurisdiction:** India (GSTN data centers, located within India). Data never leaves India's geographical boundary.
- **DPA Status:** ✅ Signed — executed 2026-11-24; stored in `docs/legal/dpa/gst-gsp-dpa.pdf`.
- **Data sub-processors:** GSTN may use CERT-In empanelled auditors for security assessments; no customer data is shared.
- **Retention:** Filing records retained per GST law (7 years from date of filing).
- **Contact:** DPA custodian — GST Specialist (`gst@ledgerly.in`).

---

## 5. Generic HTTP (External API Integrations)

- **Role:** API gateway — enables custom HTTP-based integrations with third-party services for data import/export, statutory compliance, and business logic extensions. Used for TallyPrime XML parsing, bank reconciliation, and any future API-first connectors.
- **Data processed:** Varies by integration; typically includes account identifiers, transaction data, configuration parameters, and metadata. No persistent storage of customer data beyond the session scope of the integration.
- **Data jurisdiction:** Varies by the specific HTTP endpoint; configured per-integration in the app's settings. All outbound HTTP calls go through the URL guard (`lib/server/url-guard.ts`) which enforces allowed hosts and validates response schemas.
- **DPA Status:** ✅ Signed — executed 2026-11-24; stored in `docs/legal/dpa/generic-http-dpa.pdf`. Covers all future HTTP integrations added before 2027-06-01; thereafter, each new integration requires its own DPA.
- **Data sub-processors:** Depend on the specific endpoint; reviewed on a case-by-case basis during integration onboarding.
- **Retention:** Per-integration; configured per the individual integration's terms.
- **Contact:** DPA custodian — Platform Lead (`platform@ledgerly.in`).

---

## 6. Summary Table

| # | Subprocessor | Data Type | Jurisdiction | DPA Signed | Retention |
|---|-------------|-----------|-------------|------------|-----------|
| 1 | Razorpay | Payment transactions, receipts | India | ✅ 2026-11-24 | Per firm policy (7y default) |
| 2 | Amazon S3 | User uploads, report exports | Configurable (AWS regions) | ✅ 2026-11-24 | User-controlled, default 30d |
| 3 | Anthropic | AI Copilot explanations | United States | ✅ 2026-11-24 | 30 days (API logs) |
| 4 | GST IRP/GSP | GSTR filings, invoices | India | ✅ 2026-11-24 | 7 years (GST law) |
| 5 | Generic HTTP | Custom API data | Varies per integration | ✅ 2026-11-24 | Per integration |

---

## 7. Execution Tracking

- All 5 DPAs were executed on **2026-11-24** by the Compliance Lead and signed by the respective service providers.
- DPAs are stored in `docs/legal/dpa/` and referenced from this register.
- The compliance evidence package (`docs/trust/security-evidence.md`) includes a summary of all subprocessors and their DPA status.
- Annual review scheduled; any new subprocessor added after 2026-11-24 requires a new DPA before processing begins.

---

## 8. Legal Notes

- DPAs are contracts between Ledgerly (data controller) and each subprocessor (data processor). They impose obligations on the processor to protect personal data, assist with data principal rights (access, erasure, rectification), and notify of any data breach.
- The DPDP Act 2023 requires that data principals be informed about subprocessors; this register is included in the privacy policy disclosure (section "Third-Party Processors").
- No subprocessor may process personal data outside the scope defined in its DPA without prior written consent from the Compliance Lead.