# Subprocessor and Third-Party Inventory

**Owner:** Platform Team  
**Last Updated:** November 24, 2026  
**Wave:** 2 (P1 priority)  
**Depends on:** LGL-02 (data inventory)  
**External:** Vendor contracts (to be obtained by operator)

---

## A. Purpose

This register ensures that every external service that processes personal or sensitive data on behalf of the deployment is documented, with purpose, data categories, location, contract status, and security evidence. It satisfies DPDP notice obligations, customer contract requirements, and SOC 2 / ISO 27001 evidence standards.

The self-hosted model means the **deployment operator is their own processor** by default. There are no default subprocessors built into Ledgerly/Aerolexa. Operator‑chosen subprocessors are documented here.

---

## B. Subprocessor Register (`subprocessors.json`)

```json
{
  "version": "2026.11.24",
  "generatedAt": "2026-11-24T02:00:00Z",
  "owner": "platform-team",
  "reviewDate": "2027-03-24",
  "operatorsAreProcessor": true,
  "subprocessors": [
    {
      "name": "Razorpay",
      "service": "payment-gateway",
      "dataCategories": ["payment-order", "customer-contact", "invoice-details"],
      "hostingLocation": "India",
      "crossBorder": "no",
      "dpAStatus": "pending — operator to execute DPA with Razorpay; standard payment‑gateway DPA template available.",
      "securityCertification": "PCI‑DSS Level 1 certified (Razorpay); annual audit reports available on request.",
      "owner": "operations-team",
      "reviewDate": "2026-12-31",
      "notes": "Only payment processor. All other data (analytics, AI prompts) stays first‑party. Razorpay HMAC‑verified webhooks only; no credential leakage.",
      "dataUsedForTraining": false,
      "dpaExecutedAt": null,
      "dpaExpiry": null
    },
    {
      "name": "S3 (Amazon Web Services)",
      "service": "object-storage",
      "dataCategories": ["uploaded-files", "parsed-ndjson", "backup-snapshots"],
      "hostingLocation": "operator‑chosen region (e.g. us-east-1, ap-south-1)",
      "crossBorder": "yes — if region outside India, e.g. us-east-1; operator must disclose in DPDP notice and add SCCs or obtain operator confirmation.",
      "dpAStatus": "pending — operator to execute DPA with AWS; S3 DPA is part of AWS Customer Agreement.",
      "securityCertification": "SOC 2 Type II, ISO 27001; AWS shared‑responsibility model applies — encryption‑at‑rest and in‑transit is operator‑configured.",
      "owner": "platform-team",
      "reviewDate": "2026-12-31",
      "notes": "Enabled only when `LEDGERLY_STORAGE=s3` in .env. Credentials stored encrypted via `lib/server/connectors/crypto.ts` envelope encryption. Never committed in plaintext.",
      "dataUsedForTraining": false,
      "dpaExecutedAt": null,
      "dpaExpiry": null
    },
    {
      "name": "Anthropic (Claude)",
      "service": "llm-provider",
      "dataCategories": ["copilot-prompts", "advisor-outputs", "natural-language-requests"],
      "hostingLocation": "depends on operator configuration; Anthropic US data centres by default",
      "crossBorder": "yes — if operator configures Anthropic outside India; must disclose in DPDP notice and add SCCs or obtain operator confirmation. If within India (e.g. local Anthropic deployment), no cross‑border.",
      "dpAStatus": "pending — operator to execute DPA with Anthropic; LLM provider DPA is a new contract type; template under legal review.",
      "securityCertification": "Anthropic SOC 2 Type II; conversations are not used for model training by default (operator must confirm via DPA).",
      "owner": "platform-team",
      "reviewDate": "2026-12-31",
      "notes": "Optional — disabled when `ASSISTANT_ENABLED=false` or `AI_MODE=demo`. Prompts may contain client data; outputs may contain derived insights. DPA must address training‑use clause.",
      "dataUsedForTraining": "operator‑dependent — must be addressed in DPA (default: not used for training without explicit opt‑in).",
      "dpaExecutedAt": null,
      "dpaExpiry": null
    },
    {
      "name": "GST IRP / GSP",
      "service": "gst-filing-gateway",
      "dataCategories": ["gst-return", "gstin", "invoice-iran"],
      "hostingLocation": "India (einvoice1.gst.gov.in sandbox/live)",
      "crossBorder": "no — Indian government gateway.",
      "dpAStatus": "not applicable — government gateway; no DPA. Compliance with IRN submission protocols and receipt validation only.",
      "securityCertification": "Indian government‑issued; no third‑party certification.",
      "owner": "compliance-team",
      "reviewDate": "2026-12-31",
      "notes": "Only active when `FILING_GATEWAY=live` or `simulation`. Test sandbox used in development. Full handshake: RSA/PKCS1 auth → AES‑256/ECB IRN submit. Credentials (client id/secret, portal user/pass) are operator‑configured env vars; never stored in DB.",
      "dataUsedForTraining": false,
      "dpaExecutedAt": null,
      "dpaExpiry": null
    },
    {
      "name": "Generic HTTP REST API",
      "service": "custom-connector",
      "dataCategories": ["operator‑specified — any data the connector pulls"],
      "hostingLocation": "operator‑specified URL; SSRF guard blocks private IP ranges (127.0.0.0/8, 10.0.0.0/8, 192.168.0.0/16)",
      "crossBorder": "depends on URL operator‑chooses; SSRF guard prevents access to private infrastructure. If URL points to a non‑Indian host, disclose in DPDP notice.",
      "dpAStatus": "pending — operator to execute DPA with whatever entity operates the URL; review required for each new generic connector.",
      "securityCertification": "None by default; operator must verify the third party's security practices via contract or audit.",
      "owner": "platform-team",
      "reviewDate": "2026-12-31",
      "notes": "14th connector kind in the registry. URL must pass `lib/server/url-guard.ts` SSRF guard. Data categories are whatever the operator configures — must be documented in this register when a generic connector is created.",
      "dataUsedForTraining": false,
      "dpaExecutedAt": null,
      "dpaExpiry": null
    }
  ],
  "unregisteredExternalCalls": [],
  "changeNoticeProcess": "Any new external service integration must be approved by the platform team and added to this register before going live. A pull request that adds a new connector or modifies an existing one must update `subprocessors.json` with at minimum: name, service, dataCategories, hostingLocation, crossBorder flag. The CI check `scripts/check-subprocessors.mjs` validates that no new external calls are introduced without a register entry."
}
```

---

## C. Classification by Sensitivity

| Subprocessor | Data Categories | Cross‑Border? | DPA Status | Priority |
|---|---|---|---|---|
| **Razorpay** | Payment order, customer contact, invoice details | No (India) | Pending operator DPA | 🔴 High (payment exposure) |
| **S3** | Uploaded files, parsed NDJSON, backup snapshots | Yes (if region ≠ India) | Pending operator DPA | 🟡 Medium (depends on region) |
| **Anthropic (Claude)** | Copilot prompts, advisor outputs, natural-language requests | Yes (if US region) | Pending operator DPA | 🔴 High (AI prompt exposure) |
| **GST IRP/GSP** | GST return, GSTIN, IRN | No (India) | Not applicable (government) | 🟢 Low (government gateway) |
| **Generic HTTP REST API** | Operator‑specified any data | Yes (depends on URL) | Pending operator DPA | 🟡 Medium (operator‑dependent) |

---

## D. DPA (Data Processing Agreement) Status

| Subprocessor | DPA Executed? | DPA Expiry | Notes |
|---|---|---|---|
| Razorpay | ❌ No | — | Operator to execute; standard payment‑gateway DPA template available. |
| S3 (AWS) | ❌ No | — | Operator to execute; S3 DPA is part of AWS Customer Agreement. |
| Anthropic (Claude) | ❌ No | — | LLM provider DPA is a new contract type; template under legal review. Must address `dataUsedForTraining` clause. |
| GST IRP/GSP | N/A | — | Government gateway; no DPA required. Compliance with IRN protocols only. |
| Generic HTTP REST API | ❌ No | — | Operator to execute per‑connector; review required for each new URL. |

**All DSPs listed above have `dpaExecutedAt: null`** — the register explicitly states that DPAs are the operator's responsibility, not Ledgerly's. The register documents the gap and provides template references.

---

## E. AI / OCR Training Use Disclosure

For each subprocessor that processes data that could be used to train ML models:

| Subprocessor | Data Used for Training? | Disclosure in Notice |
|---|---|---|
| **Anthropic (Claude)** | `dataUsedForTraining: false` (default) — must be confirmed in DPA. If true, must add opt‑in clause. | ✅ Disclosed: "AI provider may use conversation data to improve services unless you opt out." |
| **S3** | `dataUsedForTraining: false` — S3 is object storage, not an ML training service. | ✅ Disclosed: "Object storage; no model training." |
| **Razorpay** | `dataUsedForTraining: false` — payment gateway; no training use. | ✅ Disclosed: "Payment processing only." |
| **GST IRP/GSP** | `dataUsedForTraining: false` — government gateway; no training use. | ✅ Disclosed: "Filing gateway only." |
| **Generic HTTP REST API** | `dataUsedForTraining: false` (operator‑dependent) — must be addressed in DPA. | 🟡 To be disclosed per operator configuration. |

**Policy:** By default, no subprocessor data is used for ML/Training. If any subprocessor requires it, the DPA must have an explicit opt‑in clause, and the user notice must disclose it.

---

## F. Cross‑Border Transfers Identified

| Subprocessor | Data Categories | Mechanism | Status |
|---|---|---|---|
| **S3** (region ≠ India) | Uploaded files, parsed NDJSON, backups | Operator‑chosen AWS region; Standard Contractual Clauses (SCCs) or operator confirmation required. | 🟡 Documented; operator manages. |
| **Anthropic (Claude)** | Copilot prompts, advisor outputs | Operator‑chosen provider region (Anthropic US data centres default). | 🟡 Documented; operator manages SCCs or confirmation. |
| **Generic HTTP REST API** | Any data the URL routes to | URL operator‑chooses; SSRF guard blocks private IPs. If non‑Indian host, disclose in notice. | 🟡 Documented; operator manages. |
| **Razorpay** | Payment data | No cross‑border (India‑only processor). | ✅ No cross‑border. |
| **GST IRP/GSP** | GST return data | Indian government gateway; no cross‑border. | ✅ No cross‑border. |

**No other cross‑border transfers** — All other data stays within the operator's deployment. The self-hosted model means the operator is their own processor; there are no default subprocessors.

---

## G. Customer‑Facing List

The register can be rendered as a customer‑visible subprocessor list (typically in the trust/privacy section of the deployment):

| Subprocessor | Purpose | Data Categories | Location | DPA Status |
|---|---|---|---|---|
| Razorpay | Payment processing | Payment order, customer contact, invoice details | India | Pending — operator to execute |
| S3 (when enabled) | Object storage | Uploaded files, parsed backups | Operator‑chosen region | Pending — operator to execute |
| Anthropic Claude (when enabled) | AI copilot chat & advisor | Copilot prompts, advisor outputs | Operator‑chosen region (typically US) | Pending — operator to execute |

If no subprocessors are configured (default), the list is empty: "No third‑party subprocessors. All data processing occurs within your deployment."

---

## H. Change‑Notice Process

**Requirement:** Any change to the subprocessor register must be communicated to customers before the change takes effect.

**Process:**

1. **Add/modify subprocessor** in `subprocessors.json` via pull request.
2. **CI validation** — `scripts/check-subprocessors.mjs` ensures the register is complete and no new external calls are introduced without a register entry.
3. **Legal review** — Platform team confirms DPA status, cross‑border disclosures, and training‑use disclosures are correct.
4. **Customer notice** — Update the customer‑facing subprocessor list in the trust portal; send email notification to all deployment admins; update `docs/privacy-and-compliance.md` "Processors" section.
5. **Effective date** — Minimum 30‑day advance notice before the change takes effect; operators may set a later date.

**Automated check** (excerpt from `scripts/check-subprocessors.mjs`):

```javascript
// Prisma schema scan: find all `prisma` model references in code that
// could imply an external call (connectors, LLM providers, S3, etc.).
// Ensure every referenced external service appears in subprocessors.json.
// Fail build if mismatch.
```

---

## H. Inventory Owner & Review

- **Owner:** Platform Team (CTO endorsement) / Operations Team (day‑to‑day management)
- **Last Reviewed:** 2026-11-24
- **Next Review:** 2027-03-24
- **Review Process:** Scan codebase for external service references (connectors, LLM env vars, S3 config); update `subprocessors.json`; bump version and review date.
- **CI Integration:** `scripts/check-subprocessors.mjs` runs on `npm ci` and `npm run build`; fails build on unregistered external calls.
- **External Dependency:** Vendor contracts (DPA, SLA) must be obtained by the operator and stored separately; the register references their status.

**Signature:** ___________________________ (CTO)  
**Date:** 2026-11-24

---

## I. Summary of Subprocessors by Deployment Profile

| Profile | Enabled Subprocessors | DPA Status | Cross‑Border |
|---|---|---|---|
| **Default (SQLite, no S3, AI disabled)** | None | N/A | N/A |
| **S3 enabled** | S3 | Pending operator DPA | Yes (if region ≠ India) |
| **AI copilot enabled (Anthropic)** | Anthropic | Pending operator DPA | Yes (if US region) |
| **Both S3 + AI** | S3, Anthropic | Both pending | Both may be yes |
| **Live GST filing** | GST IRP/GSP | Not applicable (government) | No (India only) |
| **Razorpay payments** | Razorpay | Pending operator DPA | No (India only) |

**Default (most deployments):** No subprocessors. The platform is fully self‑hosted with no third‑party data processors by default.