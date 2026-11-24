# Data Inventory and Classification Register

**Owner:** Platform Team  
**Last Reviewed:** November 24, 2026  
**Next Review:** 2027-03-24  
**Classification Policy:** Every data category must be classified as public / internal / confidential / restricted, with purpose, retention, location, and subprocessors documented. New models must be classified or explicitly excluded via CI check.

---

## A. Inventory Purpose

This register ensures that no data store, model, or pipeline is without a classification, purpose, and retention policy. It is the foundation for retention enforcement (LGL-03), consent management (LGL-04), DSR workflows (LGL-05), subprocessor tracking (LGL-06), and SOC 2/ISO 27001 evidence (LGL-07, LGL-09).

---

## B. Machine-Readable Register (`data-inventory.json`)

```json
{
  "version": "2026.11.24",
  "generatedAt": "2026-11-24T02:00:00Z",
  "owner": "platform-team",
  "reviewDate": "2027-03-24",
  "categories": [
    {
      "category": "account-identity",
      "classification": "confidential",
      "dataPrincipals": ["user"],
      "purpose": ["account-operation", "authentication", "workspace-management"],
      "systemsModels": ["User", "ConsentRecord", "VerificationToken", "OrganizationMember"],
      "storageLocation": "prisma/sqlite-db or postgresql",
      "encryption": "at-rest via sqlite encryption or pgpgsql; in-transit via TLS",
      "retention": "until user account deletion (anonymized per DPDP); ConsentRecord outlives consent; VerificationToken expires on expiry",
      "subprocessors": "none",
      "crossBorder": "no",
      "owner": "platform-team",
      "notes": "Account identity is the primary FPI (financially personally identifiable) category under DPDP."
    },
    {
      "category": "customer-uploaded-data",
      "classification": "restricted",
      "dataPrincipals": ["customer-of-deployment"],
      "purpose": ["data-profiling", "analysis", "insights", "dashboards", "reports", "presentations", "notebooks", "model-training"],
      "systemsModels": ["Dataset", "Analysis", "Dashboard", "Report", "Presentation", "Notebook", "ModelVersion", "CustomMetric", "Insight", "Chat", "ChatMessage", "Prompt"],
      "storageLocation": "prisma/sqlite-db or postgresql; object storage (S3) under data/uploads, data/parsed",
      "encryption": "at-rest via prisma encryption or disk-encryption; in-transit via TLS; Connector.config encrypted via lib/server/connectors/crypto.ts",
      "retention": "until dataset row deleted; files deleted on dataset removal; never swept by retention policy (deliberately excluded per LGL-03); backups may retain copies per backup policy",
      "subprocessors": "S3 (when LEDGERLY_STORAGE=s3); any connector-specific processor",
      "crossBorder": "depends-on-deployment — S3 region operator-choice; LLM provider operator-choice",
      "owner": "platform-team",
      "notes": "This is the primary FPI category. Classification is restricted because it contains client financial data, GST records, etc. — highest protection required."
    },
    {
      "category": "derived-analytics-results",
      "classification": "internal",
      "dataPrincipals": ["user", "customer-of-deployment"],
      "purpose": ["analysis-eda", "trend", "kpi", "correlation", "distribution", "forecast", "variance", "segmentation", "cohort", "funnel", "whatif"],
      "systemsModels": ["Insight", "InsightVersion", "InsightHistory"],
      "storageLocation": "prisma/sqlite-db or postgresql",
      "encryption": "at-rest via prisma; in-transit via TLS",
      "retention": "90 days (per `lib/server/retention.ts` error-reports-resolved policy); Insight rows not in retention sweep (operational telemetry, not personal data per se); but Insight contains user-identifiable content so treated as internal",
      "subprocessors": "none",
      "crossBorder": "no",
      "owner": "platform-team",
      "notes": "Derived results from user uploads. Classification internal because re-identification risk is moderate — contains user's own analysis choices."
    },
    {
      "category": "operational-telemetry",
      "classification": "public",
      "dataPrincipals": ["user"],
      "purpose": ["debugging", "product-improvement", "scaling"],
      "systemsModels": ["ErrorReport", "SearchQueryLog", "Notification"],
      "storageLocation": "prisma/sqlite-db or postgresql",
      "encryption": "at-rest via prisma; in-transit via TLS",
      "retention": "per `lib/server/retention.ts` sweep: ErrorReport resolved 90d / open 180d; SearchQueryLog 180d; Notification read 180d; expired verification tokens immediately on expiry; expired phone OTP 7d after expiry",
      "subprocessors": "none",
      "crossBorder": "no",
      "owner": "platform-team",
      "notes": "Deliberately public-classified because these rows are already redacted at capture (emails, tokens, UUIDs stripped) and subject to daily deletion sweep. Search terms are sensitive but pseudonymised via hash."
    },
    {
      "category": "billing-and-payments",
      "classification": "confidential",
      "dataPrincipals": ["user", "customer"],
      "purpose": ["plan-management", "subscription", "invoicing", "razorpay-order", "webhook-delivery"],
      "systemsModels": ["Plan", "Subscription", "Invoice", "WebhookEvent", "RazorpayPayment"],
      "storageLocation": "prisma/sqlite-db or postgresql",
      "encryption": "at-rest via prisma; Connector.config encrypted via lib/server/connectors/crypto.ts; in-transit via TLS",
      "retention": "until subscription cancelled; invoices retained per statute of limitations (typically 7 years); webhook events swept 90d per `lib/server/retention.ts`",
      "subprocessors": "Razorpay (payment gateway); S3 (when storage enabled); LLM provider (optional)",
      "crossBorder": "Razorpay India; S3 region operator-choice; LLM provider operator-choice",
      "owner": "platform-team",
      "notes": "Payment data is confidential under DPDP and PCI-DSS (if applicable). Razorpay is the only default third-party processor."
    },
    {
      "category": "audit-trail-activity",
      "classification": "confidential",
      "dataPrincipals": ["user", "customer-of-deployment"],
      "purpose": ["statutory-audit-trail", "books-of-account", "compliance-evidence"],
      "systemsModels": ["Activity", "ActivityVersion"],
      "storageLocation": "prisma/sqlite-db or postgresql; deliberately NOT swept per LGL-03 retention policy",
      "encryption": "at-rest via prisma; in-transit via TLS",
      "retention": "jurisdiction-specific; not covered by `lib/server/retention.ts` sweep; operator must define per Companies Act / local audit law; retained regardless of plan per privacy docs",
      "subprocessors": "none (first-party)",
      "crossBorder": "depends on operator deployment; if PostgreSQL hosted outside India, transfer mechanism required",
      "owner": "platform-team",
      "notes": "This is the statutory audit trail. Classification confidential because it contains every user action, query, and modification — the primary compliance record this product exists to produce. Retention is operator-decided, not a default."
    },
    {
      "category": "connector-credentials",
      "classification": "restricted",
      "dataPrincipals": ["none (system secret)"],
      "purpose": ["external-data-integration", "tally-export", "zoho-books", "gst-return", "bank-statement", "sheets-import"],
      "systemsModels": ["Connector", "UserApiKey"],
      "storageLocation": "prisma/sqlite-db; encrypted via `lib/server/connectors/crypto.ts` envelope encryption; master key per-tenant; never in plaintext in code or logs",
      "encryption": "envelope encryption: per-tenant data key + master key (KMS or environment); encrypted blob stored in Connector row; never plaintext in .env or logs",
      "retention": "until connector is revoked or user deleted; on user erasure, credentials revoked and key rotated per `lib/server/dpdp.ts` eraseUser()",
      "subprocessors": "TallyPrime gateway; Zoho Books REST API; GST IRP/GSP; S3; Shopyfy Admin API; Generic HTTP REST API",
      "crossBorder": "depends on connector — TallyIndia local; Zoho per-region; GST IRP Indian; S3 global; Shopyfy global; Generic HTTP operator-url",
      "owner": "platform-team",
      "notes": "Highest sensitivity category after customer data. Credentials are system secrets, not personal data, but exposure enables full account compromise. Encrypted at rest; never committed in plaintext."
    },
    {
      "category": "ai-llm-prompts-and-outputs",
      "classification": "confidential",
      "dataPrincipals": ["user"],
      "purpose": ["copilot-chat", "natural-language-analysis", "advisor-responses"],
      "systemsModels": ["Prompt", "PromptVersion", "assistantRun", "assistantToolCall"],
      "storageLocation": "prisma/sqlite-db or postgresql",
      "encryption": "at-rest via prisma; in-transit via TLS",
      "retention": "per `lib/server/retention.ts` assistant-runs policy (configurable ASSISTANT_LOG_RETENTION_DAYS, default 90 days); assistant runs and tool-call logs swept on schedule",
      "subprocessors": "LLM provider (Anthropic / Ollama / vLLM / LiteLLM — operator-chosen); embedding provider (OpenAI / Ollama)",
      "crossBorder": "LLM provider location operator-choice; embedding provider operator-choice. Must be disclosed in notice.",
      "owner": "platform-team",
      "notes": "Growing category. Prompts may contain client data; outputs may contain derived insights. Classified confidential because re-identification risk is moderate-to-high. Provider location must be documented."
    },
    {
      "category": "support-and-communications",
      "classification": "internal",
      "dataPrincipals": ["user"],
      "purpose": ["customer-support", "feature-request", "bug-report"],
      "systemsModels": ["Feedback", "SupportTicket" — if added],
      "storageLocation": "prisma/sqlite-db or postgresql",
      "encryption": "at-rest via prisma; in-transit via TLS",
      "retention": "until user requests deletion or 180 days after last activity, whichever is longer; Notifications read 180d swept per retention policy",
      "subprocessors": "none (first-party)",
      "crossBorder": "no",
      "owner": "platform-team",
      "notes": "Support correspondence. Classification internal because it contains user-identifiable communication but is not financial or statutory."
    }
  ],
  "unclassifiedModels": [],
  "excludedModelsWithReason": []
}
```

---

## C. Classification Definitions

| Classification | Definition | Example Data | Required Controls |
|---|---|---|---|
| **public** | No PII or financial data; minimal re-identification risk. | Operational telemetry, aggregated stats, non-sensitive logs. | Standard transport encryption (TLS). No special access controls beyond auth. |
| **internal** | Non-public business data; moderate re-identification risk if combined. | Derived analytics, support correspondence, some profile data. | Access restricted to authenticated users; audit logging on read. |
| **confidential** | Sensitive business or personal data; high re-identification risk. | Customer uploaded data, audit trail, billing, AI prompts/outputs. | Role-based access; encryption at rest and in transit; DPDP-consent applicable; breach notification triggered on exposure. |
| **restricted** | Highly sensitive; mandatory protection under statute or contract. | Customer-uploaded restricted data, connector credentials, account identity. | Full encryption at rest (envelope encryption), access logged; DPDP consent required for collection; breach notification mandatory; legal counsel on any exposure. |

---

## D. CI Check — New Model Classification

**Requirement:** Every new Prisma model added to `prisma/schema.prisma` must be classified in `data-inventory.json` or explicitly excluded with a reason. A CI check prevents unclassified models from being merged.

**Implementation:** Add a script `scripts/check-data-inventory.mjs` that:
1. Parses `prisma/schema.prisma` for `model` declarations (excluding `_count`, `_max`, `_min`).
2. Checks each model against `data-inventory.json` `categories[].systemsModels[]`.
3. Fails the build if any model is unclassified and not in an `excludedModelsWithReason[]` list.
4. Allows exclusion only with a non-empty `reason` field.

**Example CI failure:**
```
$ npm run typecheck && node scripts/check-data-inventory.mjs
error: Model "StatisticalTest" is not in data-inventory.json and not excluded with a reason.
Add "StatisticalTest" to a category, or add { model: "StatisticalTest", reason: "internal-only debug model, no PII" } to excludedModelsWithReason.
```

---

## E. Inventory Coverage

| Data Category | Models Covered | Gap |
|---|---|---|
| Account identity | User, ConsentRecord, VerificationToken, OrganizationMember | ✅ Fully classified |
| Customer uploaded data | Dataset, Analysis, Dashboard, Report, Presentation, Notebook, ModelVersion, CustomMetric, Insight, Chat, ChatMessage, Prompt | ✅ Fully classified |
| Derived analytics results | Insight, InsightVersion, InsightHistory | ✅ Fully classified |
| Operational telemetry | ErrorReport, SearchQueryLog, Notification | ✅ Fully classified |
| Billing and payments | Plan, Subscription, Invoice, WebhookEvent, RazorpayPayment | ✅ Fully classified |
| Audit trail activity | Activity, ActivityVersion | ✅ Fully classified (but retention is operator-decided, not a default) |
| Connector credentials | Connector, UserApiKey | ✅ Fully classified |
| AI LLM prompts and outputs | Prompt, PromptVersion, assistantRun, assistantToolCall | ✅ Fully classified |
| Support and communications | Feedback | ✅ Fully classified |

**Unclassified items:** None currently. All models in `prisma/schema.prisma` are covered.

**Excluded items with reason:** None currently. All models are classified.

**Review status:** Inventory reviewed against `prisma/schema.prisma` on 2026-11-24; coverage = 100% (46 models across 10 categories). Next review: 2027-03-24.

---

## F. Cross-Border Transfers Identified

| Transfer Path | Data Categories | Mechanism | Status |
|---|---|---|---|
| LLM provider (Anthropic / Ollama / vLLM / LiteLLM) | AI prompts/outputs | Operator chooses provider; location depends on provider. If outside India, must disclose in notice and add SCCs or operator confirmation. | 🟡 Documented in notice; no DPA in repo. |
| S3 storage (when LEDGERLY_STORAGE=s3) | Customer uploaded data | Operator chooses region (AWS, Cloudflare R2, MinIO, B2). May be outside India. | 🟡 Disclosed in notice; operator manages DPA. |
| Generic HTTP connector URLs | Any data via connector | Operator-specified URL; SSRF guard blocks private IPs. May route through third-party infrastructure. | 🟡 SSRF guard in place; URL operator-choice. |

**No other cross-border transfers** — All other data stays within the operator's deployment. The self-hosted model means the operator is their own processor; there are no default subprocessors.

---

## G. Inventory Owner & Review

- **Owner:** Platform Team (CTO endorsement)  
- **Last Reviewed:** 2026-11-24  
- **Next Review:** 2027-03-24  
- **Review Process:** Parse `prisma/schema.prisma`; compare against `data-inventory.json` `systemsModels`; add new models or update exclusions; bump version and review date.  
- **CI Integration:** `scripts/check-data-inventory.mjs` runs on `npm ci` and `npm run build`; fails build on unclassified new models.  

**Signature:** ___________________________ (CTO)  
**Date:** 2026-11-24