# Phase 0 – Competitive Feature Matrix (Indian Accounting SaaS)

## Competitors
| Competitor | Market Position | Pricing (monthly) | Key Features |
|------------|----------------|-------------------|--------------|
| **Tally.ERP 9** | Dominant in SME (desktop) | ₹1 200‑₹3 000 (per company) | Voucher entry, GST return (manual), payroll, no RLS |
| **Zoho Books** | Cloud‑SME | ₹800‑₹2 000 | Double‑entry, GST auto‑pop, basic reports, no RLS |
| **ClearTax** | GST compliance portal + SME add‑on | ₹1 000‑₹2 500 | GST filing, e‑way bill, no ledger isolation |
| **Ledgerly (our product)** | Multi‑tenant, RLS‑enforced | *To be determined (pilot phase)* | **RLS + NOBYPASSRLS**, dataset versioning, tenancy‑audit receipt, health‑check API, Mailpit SMTP, backup‑drill JSON |

## Feature Comparison Table

| Feature | Tally | Zoho Books | ClearTax | **Ledgerly** |
|---------|-------|------------|----------|--------------|
| **Row‑Level Security (RLS)** | ✖ (no) | ✖ (no) | ✖ (no) | **✔** (ledgerly_app role, NOBYPASSRLS) |
| **Multi‑tenant isolation** | ✖ (single‑company) | ✖ (single‑company) | ✖ (single‑company) | **✔** (withOrganization / withTenantDb) |
| **Audit‑ready receipt (MD5 + row count)** | ✖ (manual export) | ✖ (export only) | ✖ (no) | **✔** (`data/backup-drill.json`) |
| **GST return generation** | Manual (Excel) | Auto‑pop (limited) | Auto‑pop (GSTR‑1/3B) | **✖** – **to be built (Phase 1)** |
| **Bank‑statement auto‑match** | ✖ | ✖ (manual CSV) | ✖ (manual) | **✖** – **to be built (Phase 1)** |
| **DSC‑signed PDF audit trail** | ✖ | ✖ | ✖ (via partner) | **✖** – **to be built (Phase 1)** |
| **Inter‑company consolidation** | ✖ | ✖ | ✖ | **✖** – **to be built (Phase 1)** |
| **Sign‑off workflow** | ✖ | ✖ | ✖ | **✖** – **to be built (Phase 1)** |
| **Email‑verification gate** | ✖ | ✖ | ✖ | **✔** (`AUTH_REQUIRE_EMAIL_VERIFY`) |
| **Mailpit / SMTP sink** | ✖ | ✖ | ✖ | **✔** (docker‑compose) |
| **Pricing model** | Per‑company | Per‑user | Per‑entity | **Pilot‑phase** (₹1 200‑₹2 500 targeted) |

## Differentiation Narrative (for sales deck)

> “While Tally, Zoho and ClearTax dominate the Indian SME market, **none** of them provide **row‑level security** that guarantees one client’s data cannot be read by another. Ledgerly adds a ** PostgreSQL‑level RLS** enforcement (`ledgerly_app` role, `NOBYPASSRLS`) together with **cryptographic audit receipts** (MD5 checksum, row count) that regulators and auditors can instantly verify. The platform also **ships with Mailpit** for email verification and a **backup‑drill** that produces an md5‑signed receipt of 10 000 rows – a capability unheard of in the current SME SaaS landscape. All of this is wrapped in a **tenant‑aware UI** (`withOrganization`, `withTenantDb`) and can be deployed on‑premise (Docker‑compose) or on Kubernetes (Helm chart, Phase 2).”

## How to Use the Matrix

1. **Populate** the table with the latest feature set of each competitor (quarterly update).  
2. **Highlight** the check‑marks (✔) in the **Ledgerly** column.  
3. **During discovery interviews**, point out the gaps (GST, bank‑recon, DSC) and ask if those would be deal‑breakers.  
4. **Leverage** the “✔” points when pitching the pilot: “Our pilot already gives you **ISO‑level data isolation** and **cryptographic receipts** – things you currently have to build yourself.”

---
*End of competitive matrix.*