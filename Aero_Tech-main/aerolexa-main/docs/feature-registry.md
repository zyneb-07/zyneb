# Ledgerly feature registry

Generated from `app/**/page.tsx + app/api/**/route.ts + lib/features/registry.ts` at 2026-11-21T00:00:00.000Z. Do not edit by hand; run `npm run features:generate`.

## Summary

- Features: 48
- Mapped pages: 93
- Mapped API routes: 428
- Excluded surfaces: 0
- Unmapped surfaces: 0

## Status counts

- live: 0
- beta: 24
- simulation: 1
- internal: 19
- stub: 4
- deprecated: 0

## Features

| ID | Name | Surface | Status | Owner | Evidence |
| --- | --- | --- | --- | --- | --- |
| feature-registry | Feature registry | api | beta | platform-architecture | __tests__/unit/feature-registry.test.ts<br>/api/features<br>/features |
| gst-reconciliation | GST reconciliation workbench | api | beta | gst-compliance | __tests__/unit/gst-reconciliation-dashboard.test.ts<br>/api/gst/reconciliation<br>/dashboard/gst-reconciliation |
| gst-compliance | GST compliance suite | api | beta | gst-compliance | docs/feature-registry.md |
| gst-filing | GST filing runs | api | beta | filing-platform | docs/feature-registry.md |
| e-invoicing | E-invoice generation | api | simulation | gst-compliance | __tests__/unit/e-invoicing.test.ts<br>/api/e-invoicing/generate<br>docs/MARKET_EXCELLENCE_BLUEPRINT.md |
| dsc-signing | DSC certificate status and sign-off | api | beta | dsc-evidence | __tests__/unit/dsc-status.test.ts<br>/api/dsc/validate<br>components/dsc-certificate-status.tsx |
| filing-evidence | Filing proof and verification | api | beta | dsc-evidence | docs/feature-registry.md |
| audit-evidence | Audit trail and evidence export | api | beta | dsc-evidence | __tests__/unit/audit-trail-export.test.ts<br>/api/reports/audit-trail<br>/audit |
| payroll | Payroll calculation | api | beta | payroll-compliance | __tests__/unit/payroll.test.ts<br>/api/payroll/calculate<br>/books |
| form-16 | Form 16 generation | api | beta | payroll-compliance | __tests__/unit/form16-pdf.test.ts<br>/api/tax/form-16<br>/books |
| books | Client books and ledger | api | internal | books-platform | docs/feature-registry.md |
| coa | Chart of accounts | page | internal | books-platform | docs/feature-registry.md |
| firm-collaboration | Firm collaboration | api | beta | firm-platform | __tests__/unit/firm-collaboration.test.ts<br>/api/organization/firm<br>docs/feature-registry.md |
| client-portal | Client portal | page | beta | firm-platform | docs/feature-registry.md |
| mobile-capture | Mobile invoice capture | api | beta | gst-compliance | __tests__/unit/mobile-capture.test.ts<br>/api/mobile/invoice-capture |
| compliance-operations | Compliance calendar and filing operations | page | beta | filing-platform | docs/feature-registry.md |
| notices | GST notices | api | beta | gst-compliance | docs/feature-registry.md |
| tds-recon | TDS credit reconciliation | page | beta | payroll-compliance | docs/feature-registry.md |
| assurance-checks | Assurance checks | page | beta | audit-practice | __tests__/unit/statement-verification.test.ts<br>/api/ca/statement-verification<br>/assurance |
| working-papers | Audit working papers | page | beta | audit-practice | docs/feature-registry.md |
| deliverables | Deliverables and sign-off | page | beta | audit-practice | docs/feature-registry.md |
| engagements | Engagements | page | beta | firm-platform | docs/feature-registry.md |
| statutes | Rule and rate registry | api | beta | tax-content | docs/feature-registry.md |
| ca-sources | Client imports | page | beta | books-platform | docs/feature-registry.md |
| ca-compute | Tax computations | page | beta | tax-content | docs/feature-registry.md |
| documents | Document requests | page | internal | firm-platform | docs/feature-registry.md |
| reports | Reports | page | internal | analytics-platform | docs/feature-registry.md |
| analytics | Analytics workspace | page | internal | analytics-platform | docs/feature-registry.md |
| copilot | Copilot and AI assistant | api | internal | ai-platform | docs/feature-registry.md |
| projects | Projects | page | internal | firm-platform | docs/feature-registry.md |
| notebooks | Notebooks and SQL lab | page | internal | analytics-platform | docs/feature-registry.md |
| models | Models and training | api | stub | ai-platform | docs/feature-registry.md |
| growth | Growth funnel | page | stub | growth | docs/product-surface-decisions.md |
| prompts | Prompt library | page | internal | platform-architecture | docs/elite-prompt-library/00-MASTER-INDEX.md |
| scheduled-reports | Scheduled reports | api | internal | analytics-platform | docs/feature-registry.md |
| settings | Workspace settings | page | internal | platform-architecture | docs/feature-registry.md |
| auth | Authentication and onboarding | api | internal | identity-platform | docs/feature-registry.md |
| billing | Billing and plans | api | internal | billing | docs/feature-registry.md |
| integrations | Connectors and imports | api | internal | integrations | docs/feature-registry.md |
| marketplace | Marketplace and vertical extensions | api | stub | marketplace | docs/product-surface-decisions.md |
| platform | Platform services | api | internal | platform-architecture | docs/feature-registry.md |
| public-api | Public API and docs | api | beta | platform-architecture | docs/architecture/route-contract.md |
| developer-tools | Developer tools | api | internal | platform-architecture | docs/feature-registry.md |
| operations | Firm operations | page | internal | firm-platform | docs/feature-registry.md |
| apps | Shared apps and embeds | page | internal | platform-architecture | docs/feature-registry.md |
| experiments | Experiments and studio | page | stub | growth | docs/product-surface-decisions.md |
| tax | Tax engines | api | internal | tax-content | docs/feature-registry.md |
| review-workflow | Engagement review and approval | api | beta | practice-management | __tests__/unit/review-workflow-integration.test.ts<br>/api/reviews/inbox<br>/reviews |

## Surface map

| Path | Kind | Feature | Status |
| --- | --- | --- | --- |
| /api/advisor | api | copilot | internal |
| /api/ai/ab-test-integration | api | copilot | internal |
| /api/ai/agent-marketplace | api | copilot | internal |
| /api/ai/agent-orchestration | api | copilot | internal |
| /api/ai/analyze-document | api | copilot | internal |
| /api/ai/autonomous-decision-engine | api | copilot | internal |
| /api/ai/chat | api | copilot | internal |
| /api/ai/enterprise-ai-governance | api | copilot | internal |
| /api/ai/industry-knowledge-bases | api | copilot | internal |
| /api/ai/industry-models | api | copilot | internal |
| /api/alerts | api | platform | internal |
| /api/alerts/[id] | api | platform | internal |
| /api/analyses/[id] | api | analytics | internal |
| /api/analyses/[id]/diff | api | analytics | internal |
| /api/analyses/[id]/export-python | api | analytics | internal |
| /api/analyses/[id]/versions | api | analytics | internal |
| /api/analyses/[id]/versions/[versionId] | api | analytics | internal |
| /api/analytics/collaborative-workspaces | api | analytics | internal |
| /api/analytics/predictive-engine | api | analytics | internal |
| /api/analytics/scenario-modeling | api | analytics | internal |
| /api/analytics/usage-tracking | api | analytics | internal |
| /api/appearance | api | platform | internal |
| /api/apps/[shareToken] | api | apps | internal |
| /api/assistant | api | copilot | internal |
| /api/assistant/settings | api | copilot | internal |
| /api/audit | api | audit-evidence | beta |
| /api/audit/export | api | audit-evidence | beta |
| /api/auth/[...nextauth] | api | auth | internal |
| /api/auth/api-keys | api | auth | internal |
| /api/auth/api-keys/[keyId] | api | auth | internal |
| /api/auth/forgot | api | auth | internal |
| /api/auth/login | api | auth | internal |
| /api/auth/logout | api | auth | internal |
| /api/auth/mfa/verify | api | auth | internal |
| /api/auth/oidc/authorize | api | auth | internal |
| /api/auth/oidc/callback | api | auth | internal |
| /api/auth/phone/request | api | auth | internal |
| /api/auth/phone/verify | api | auth | internal |
| /api/auth/resend | api | auth | internal |
| /api/auth/reset | api | auth | internal |
| /api/auth/saml/acs | api | auth | internal |
| /api/auth/saml/authorize | api | auth | internal |
| /api/auth/signin | api | auth | internal |
| /api/auth/signup | api | auth | internal |
| /api/auth/verify | api | auth | internal |
| /api/bank/match | api | books | internal |
| /api/billing/checkout | api | billing | internal |
| /api/billing/manual | api | billing | internal |
| /api/billing/plans | api | billing | internal |
| /api/billing/verify | api | billing | internal |
| /api/billing/webhook | api | billing | internal |
| /api/books | api | books | internal |
| /api/books/[id] | api | books | internal |
| /api/books/[id]/accounts | api | books | internal |
| /api/books/[id]/adjustment-journals | api | books | internal |
| /api/books/[id]/audit | api | books | internal |
| /api/books/[id]/bank-feeds | api | books | internal |
| /api/books/[id]/carry-forward | api | books | internal |
| /api/books/[id]/closing-entries | api | books | internal |
| /api/books/[id]/coa-mapping | api | books | internal |
| /api/books/[id]/expense-rules | api | books | internal |
| /api/books/[id]/fixed-assets | api | books | internal |
| /api/books/[id]/gst-filing | api | gst-filing | beta |
| /api/books/[id]/gst-invoices | api | books | internal |
| /api/books/[id]/inventory | api | books | internal |
| /api/books/[id]/ledger | api | books | internal |
| /api/books/[id]/payroll | api | books | internal |
| /api/books/[id]/period-locks | api | books | internal |
| /api/books/[id]/reconciliation | api | books | internal |
| /api/books/[id]/statements | api | books | internal |
| /api/books/[id]/tds | api | books | internal |
| /api/books/[id]/vehicles | api | books | internal |
| /api/books/[id]/vouchers | api | books | internal |
| /api/ca/compute | api | ca-compute | beta |
| /api/ca/document-checklist | api | ca-compute | beta |
| /api/ca/ledger-anomaly | api | ca-compute | beta |
| /api/ca/mapping-profiles | api | ca-compute | beta |
| /api/ca/mapping-profiles/[id] | api | ca-compute | beta |
| /api/ca/party-recon | api | ca-compute | beta |
| /api/ca/sources | api | ca-compute | beta |
| /api/ca/sources/[id] | api | ca-compute | beta |
| /api/ca/sources/[id]/documents | api | ca-compute | beta |
| /api/ca/sources/[id]/ingest | api | ca-compute | beta |
| /api/ca/sources/[id]/profile | api | ca-compute | beta |
| /api/ca/sources/[id]/runs | api | ca-compute | beta |
| /api/ca/statement-verification | api | ca-compute | beta |
| /api/ca/tds-credit-recon | api | ca-compute | beta |
| /api/chat | api | copilot | internal |
| /api/chat/[id] | api | copilot | internal |
| /api/chat/config | api | copilot | internal |
| /api/client/documents | api | client-portal | beta |
| /api/client/token | api | client-portal | beta |
| /api/coa/accounts | api | coa | internal |
| /api/coa/accounts/[id] | api | coa | internal |
| /api/coa/tree | api | coa | internal |
| /api/comments | api | projects | internal |
| /api/comments/[id] | api | projects | internal |
| /api/compliance | api | compliance-operations | beta |
| /api/compliance/continuous-monitoring | api | compliance-operations | beta |
| /api/connectors | api | integrations | internal |
| /api/connectors/[id] | api | integrations | internal |
| /api/connectors/[id]/aggregate | api | integrations | internal |
| /api/connectors/[id]/import | api | integrations | internal |
| /api/connectors/[id]/sample | api | integrations | internal |
| /api/connectors/[id]/sync | api | integrations | internal |
| /api/connectors/[id]/syncs | api | integrations | internal |
| /api/connectors/[id]/tables | api | integrations | internal |
| /api/connectors/[id]/test | api | integrations | internal |
| /api/connectors/[id]/watermark | api | integrations | internal |
| /api/connectors/rest/import | api | integrations | internal |
| /api/connectors/webhook/[id] | api | integrations | internal |
| /api/copilot | api | copilot | internal |
| /api/dashboards | api | analytics | internal |
| /api/dashboards/[id] | api | analytics | internal |
| /api/dashboards/[id]/collab | api | analytics | internal |
| /api/dashboards/[id]/collab/update | api | analytics | internal |
| /api/dashboards/[id]/copilot | api | analytics | internal |
| /api/dashboards/[id]/duplicate | api | analytics | internal |
| /api/dashboards/[id]/embed | api | analytics | internal |
| /api/dashboards/[id]/presence | api | analytics | internal |
| /api/dashboards/[id]/publish | api | analytics | internal |
| /api/dashboards/[id]/render | api | analytics | internal |
| /api/datasets/[id] | api | analytics | internal |
| /api/datasets/[id]/ai-visuals | api | analytics | internal |
| /api/datasets/[id]/analyses | api | analytics | internal |
| /api/datasets/[id]/custom-metrics | api | analytics | internal |
| /api/datasets/[id]/custom-metrics/[metricId] | api | analytics | internal |
| /api/datasets/[id]/dax | api | analytics | internal |
| /api/datasets/[id]/dax-eval | api | analytics | internal |
| /api/datasets/[id]/export/xlsx | api | analytics | internal |
| /api/datasets/[id]/hypothesis | api | analytics | internal |
| /api/datasets/[id]/hypothesis/export | api | analytics | internal |
| /api/datasets/[id]/hypothesis/export-python | api | analytics | internal |
| /api/datasets/[id]/insights | api | analytics | internal |
| /api/datasets/[id]/kpi | api | analytics | internal |
| /api/datasets/[id]/materialize | api | analytics | internal |
| /api/datasets/[id]/measures | api | analytics | internal |
| /api/datasets/[id]/metrics | api | analytics | internal |
| /api/datasets/[id]/model/drill | api | analytics | internal |
| /api/datasets/[id]/model/field-well | api | analytics | internal |
| /api/datasets/[id]/pivot | api | analytics | internal |
| /api/datasets/[id]/query | api | analytics | internal |
| /api/datasets/[id]/replace | api | analytics | internal |
| /api/datasets/[id]/rows | api | analytics | internal |
| /api/datasets/[id]/schema | api | analytics | internal |
| /api/datasets/[id]/summary | api | analytics | internal |
| /api/datasets/[id]/transform | api | analytics | internal |
| /api/datasets/[id]/transform/save | api | analytics | internal |
| /api/datasets/[id]/values | api | analytics | internal |
| /api/datasets/[id]/versions | api | analytics | internal |
| /api/datasets/[id]/whatif | api | analytics | internal |
| /api/datasets/[id]/whatif/export | api | analytics | internal |
| /api/datasets/[id]/whatif/export-python | api | analytics | internal |
| /api/docs | api | developer-tools | internal |
| /api/document-requests | api | documents | internal |
| /api/document-requests/[id] | api | documents | internal |
| /api/dsc/sign | api | dsc-signing | beta |
| /api/dsc/validate | api | dsc-signing | beta |
| /api/e-invoicing | api | e-invoicing | simulation |
| /api/e-invoicing/generate | api | e-invoicing | simulation |
| /api/e-invoicing/status/[irn] | api | e-invoicing | simulation |
| /api/embed | api | apps | internal |
| /api/embed/status | api | apps | internal |
| /api/errors | api | platform | internal |
| /api/export/browser-health | api | integrations | internal |
| /api/export/presentations/[id]/html | api | integrations | internal |
| /api/export/presentations/[id]/pdf | api | integrations | internal |
| /api/export/reports/[id]/html | api | integrations | internal |
| /api/export/reports/[id]/pdf | api | integrations | internal |
| /api/features | api | feature-registry | beta |
| /api/features/schema | api | feature-registry | beta |
| /api/feedback | api | platform | internal |
| /api/filing-proof/verify | api | filing-evidence | beta |
| /api/governance/audit-management | api | compliance-operations | beta |
| /api/growth/funnel | api | growth | stub |
| /api/gst/entities | api | gst-compliance | beta |
| /api/gst/eway-bill/generate-payload | api | gst-compliance | beta |
| /api/gst/eway-bill/penalty | api | gst-compliance | beta |
| /api/gst/eway-bill/validate | api | gst-compliance | beta |
| /api/gst/eway-bill/validate-link | api | gst-compliance | beta |
| /api/gst/itc-recon | api | gst-compliance | beta |
| /api/gst/multi-gstin/isd-distribution | api | gst-compliance | beta |
| /api/gst/multi-gstin/return-plan | api | gst-compliance | beta |
| /api/gst/multi-gstin/validate-supply | api | gst-compliance | beta |
| /api/gst/notices | api | notices | beta |
| /api/gst/notices/[id] | api | notices | beta |
| /api/gst/notices/[id]/responses | api | notices | beta |
| /api/gst/notices/generate-response | api | notices | beta |
| /api/gst/notices/link-reconciliation | api | notices | beta |
| /api/gst/notices/sync | api | notices | beta |
| /api/gst/notices/worklist | api | notices | beta |
| /api/gst/rcm/calculate | api | gst-compliance | beta |
| /api/gst/rcm/itc-eligibility | api | gst-compliance | beta |
| /api/gst/reconciliation | api | gst-reconciliation | beta |
| /api/gst/return | api | gst-compliance | beta |
| /api/gst/suppliers/compliance-score | api | gst-compliance | beta |
| /api/gst/suppliers/monitoring/run | api | gst-compliance | beta |
| /api/gst/suppliers/onboarding/approve | api | gst-compliance | beta |
| /api/gst/suppliers/onboarding/complete-step | api | gst-compliance | beta |
| /api/gst/suppliers/onboarding/initiate | api | gst-compliance | beta |
| /api/gst/suppliers/onboarding/reject | api | gst-compliance | beta |
| /api/gst/suppliers/validate-gstin | api | gst-compliance | beta |
| /api/health | api | platform | internal |
| /api/i18n/locale-fallback | api | platform | internal |
| /api/industry | api | marketplace | stub |
| /api/industry/benchmarking-dashboards | api | marketplace | stub |
| /api/industry/complete | api | marketplace | stub |
| /api/industry/compliance | api | marketplace | stub |
| /api/industry/data-models | api | marketplace | stub |
| /api/industry/data-templates | api | marketplace | stub |
| /api/industry/integrations | api | marketplace | stub |
| /api/insights/[id] | api | analytics | internal |
| /api/insights/[id]/add-to-report | api | analytics | internal |
| /api/insights/add-to-report/reports | api | analytics | internal |
| /api/integrations/xero/authorize | api | integrations | internal |
| /api/integrations/xero/callback | api | integrations | internal |
| /api/integrations/xero/sync | api | integrations | internal |
| /api/llm/chart | api | copilot | internal |
| /api/llm/code | api | copilot | internal |
| /api/llm/status | api | copilot | internal |
| /api/llm/validate | api | copilot | internal |
| /api/me | api | platform | internal |
| /api/me/active-organization | api | platform | internal |
| /api/me/consent | api | platform | internal |
| /api/me/erase | api | platform | internal |
| /api/me/export | api | platform | internal |
| /api/me/mfa | api | platform | internal |
| /api/me/mfa/disable | api | platform | internal |
| /api/me/mfa/enable | api | platform | internal |
| /api/me/mfa/setup | api | platform | internal |
| /api/me/password | api | platform | internal |
| /api/me/phone | api | platform | internal |
| /api/me/phone/verify | api | platform | internal |
| /api/me/sessions/revoke | api | platform | internal |
| /api/metrics | api | analytics | internal |
| /api/mobile/invoice-capture | api | mobile-capture | beta |
| /api/mobile/native-features | api | mobile-capture | beta |
| /api/models/[id] | api | models | stub |
| /api/models/[id]/download | api | models | stub |
| /api/models/[id]/explain | api | models | stub |
| /api/models/[id]/export-code | api | models | stub |
| /api/models/[id]/export-python | api | models | stub |
| /api/models/[id]/predict | api | models | stub |
| /api/models/[id]/predict/batch | api | models | stub |
| /api/models/[id]/promote | api | models | stub |
| /api/notebooks/[id] | api | notebooks | internal |
| /api/notebooks/[id]/ai | api | notebooks | internal |
| /api/notebooks/[id]/collab | api | notebooks | internal |
| /api/notebooks/[id]/collab/update | api | notebooks | internal |
| /api/notebooks/[id]/export | api | notebooks | internal |
| /api/notebooks/[id]/export.ipynb | api | notebooks | internal |
| /api/notebooks/[id]/export/html | api | notebooks | internal |
| /api/notebooks/[id]/export/pdf | api | notebooks | internal |
| /api/notebooks/[id]/publish | api | notebooks | internal |
| /api/notebooks/[id]/rerun-plan | api | notebooks | internal |
| /api/notebooks/[id]/run | api | notebooks | internal |
| /api/notebooks/[id]/versions | api | notebooks | internal |
| /api/notifications | api | platform | internal |
| /api/notifications/read | api | platform | internal |
| /api/onboarding | api | platform | internal |
| /api/ops/alerts | api | operations | internal |
| /api/organization | api | firm-collaboration | beta |
| /api/organization/compliance | api | compliance-operations | beta |
| /api/organization/compliance/filing-pilot | api | compliance-operations | beta |
| /api/organization/compliance/filings | api | compliance-operations | beta |
| /api/organization/compliance/filings/[id] | api | compliance-operations | beta |
| /api/organization/compliance/filings/[id]/approval-receipt | api | compliance-operations | beta |
| /api/organization/compliance/filings/[id]/audit-bundle | api | compliance-operations | beta |
| /api/organization/compliance/filings/[id]/proof | api | compliance-operations | beta |
| /api/organization/compliance/filings/[id]/shadow | api | compliance-operations | beta |
| /api/organization/compliance/filings/[id]/verify | api | compliance-operations | beta |
| /api/organization/compliance/filings/bulk | api | compliance-operations | beta |
| /api/organization/compliance/filings/drift | api | compliance-operations | beta |
| /api/organization/compliance/nudges | api | compliance-operations | beta |
| /api/organization/compliance/reports/monthly | api | compliance-operations | beta |
| /api/organization/deliverables | api | firm-collaboration | beta |
| /api/organization/document-requests/remind | api | firm-collaboration | beta |
| /api/organization/engagements | api | firm-collaboration | beta |
| /api/organization/engagements/[id] | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/access | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/changes | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/changes/[changeId] | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/compliance | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/compliance/status | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/consents | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/data-posture | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/deliverables | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/deliverables/[versionId]/render | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/deliverables/[versionId]/working-paper-trace | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/document-requests | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/documents | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/documents/[documentId] | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/documents/[documentId]/reprocess | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/documents/[documentId]/versions | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/documents/[documentId]/versions/[versionId] | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/documents/audit | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/documents/processing | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/documents/purge | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/erasure | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/export | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/filing-go-live | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/filing-rollout | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/ledger | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/overview | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/portal | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/portal/[tokenId] | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/portal/accounts | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/portal/uploads/[uploadId] | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/reviews | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/reviews/[reviewId] | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/reviews/[reviewId]/comments | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/reviews/[reviewId]/comments/[commentId] | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/working-papers | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/working-papers/[wpId] | api | firm-collaboration | beta |
| /api/organization/engagements/[id]/working-papers/[wpId]/upload | api | firm-collaboration | beta |
| /api/organization/engagements/import | api | firm-collaboration | beta |
| /api/organization/exceptions | api | firm-collaboration | beta |
| /api/organization/exceptions/[id] | api | firm-collaboration | beta |
| /api/organization/firm | api | firm-collaboration | beta |
| /api/organization/members | api | firm-collaboration | beta |
| /api/organization/members/[userId] | api | firm-collaboration | beta |
| /api/organization/operations | api | firm-collaboration | beta |
| /api/organization/partner | api | billing | internal |
| /api/organization/partner/auto-assign | api | billing | internal |
| /api/organization/practice | api | firm-collaboration | beta |
| /api/organization/practice/economics | api | firm-collaboration | beta |
| /api/organization/practice/expenses | api | firm-collaboration | beta |
| /api/organization/practice/invoices | api | firm-collaboration | beta |
| /api/organization/practice/invoices/[id] | api | firm-collaboration | beta |
| /api/organization/practice/profitability | api | firm-collaboration | beta |
| /api/organization/practice/time-entries | api | firm-collaboration | beta |
| /api/organization/settings | api | firm-collaboration | beta |
| /api/organization/settings/report-templates | api | firm-collaboration | beta |
| /api/partnership | api | billing | internal |
| /api/partnership/advanced | api | billing | internal |
| /api/payroll | api | payroll | beta |
| /api/payroll/calculate | api | payroll | beta |
| /api/portal/[token] | api | client-portal | beta |
| /api/portal/[token]/compliance-report | api | client-portal | beta |
| /api/portal/[token]/deliverables/[versionId] | api | client-portal | beta |
| /api/portal/[token]/filings/[id]/approval-receipt | api | client-portal | beta |
| /api/portal/[token]/filings/[id]/approve | api | client-portal | beta |
| /api/portal/[token]/invoices/[id]/pay | api | client-portal | beta |
| /api/portal/[token]/invoices/[id]/verify | api | client-portal | beta |
| /api/portal/[token]/login/request | api | client-portal | beta |
| /api/portal/[token]/login/verify | api | client-portal | beta |
| /api/portal/[token]/uploads | api | client-portal | beta |
| /api/portal/[token]/uploads/sessions | api | client-portal | beta |
| /api/portal/[token]/uploads/sessions/[sessionId] | api | client-portal | beta |
| /api/portal/[token]/uploads/sessions/[sessionId]/chunks | api | client-portal | beta |
| /api/portal/[token]/uploads/sessions/[sessionId]/complete | api | client-portal | beta |
| /api/presentations | api | analytics | internal |
| /api/presentations/[id] | api | analytics | internal |
| /api/projects | api | projects | internal |
| /api/projects/[id] | api | projects | internal |
| /api/projects/[id]/demo | api | projects | internal |
| /api/projects/[id]/joins | api | projects | internal |
| /api/projects/[id]/members | api | projects | internal |
| /api/projects/[id]/members/[userId] | api | projects | internal |
| /api/projects/[id]/model | api | projects | internal |
| /api/projects/[id]/model/evaluate | api | projects | internal |
| /api/projects/[id]/model/relationships/[relationshipId] | api | projects | internal |
| /api/projects/[id]/models | api | projects | internal |
| /api/projects/[id]/notebooks | api | notebooks | internal |
| /api/prompts | api | prompts | internal |
| /api/prompts/[id] | api | prompts | internal |
| /api/public/openapi.json | api | public-api | beta |
| /api/public/v1/datasets | api | public-api | beta |
| /api/public/v1/datasets/[id] | api | public-api | beta |
| /api/public/v1/datasets/[id]/dax | api | public-api | beta |
| /api/public/v1/datasets/[id]/rows | api | public-api | beta |
| /api/public/v1/datasets/[id]/sql | api | public-api | beta |
| /api/public/v1/reports | api | public-api | beta |
| /api/region/data-residency | api | platform | internal |
| /api/render/dashboard | api | apps | internal |
| /api/render/widget | api | apps | internal |
| /api/reports | api | reports | internal |
| /api/reports/[id] | api | reports | internal |
| /api/reports/[id]/publish | api | reports | internal |
| /api/reports/[id]/render | api | reports | internal |
| /api/reports/audit-trail | api | audit-evidence | beta |
| /api/reviews/inbox | api | review-workflow | beta |
| /api/rls/rules | api | platform | internal |
| /api/sample-data | api | analytics | internal |
| /api/scheduled-notebooks | api | notebooks | internal |
| /api/scheduled-notebooks/[id] | api | notebooks | internal |
| /api/scheduled-notebooks/[id]/artifact | api | notebooks | internal |
| /api/scheduled-notebooks/[id]/run | api | notebooks | internal |
| /api/scheduled-reports | api | scheduled-reports | internal |
| /api/scheduled-reports/[id] | api | scheduled-reports | internal |
| /api/scheduled-reports/[id]/artifact | api | scheduled-reports | internal |
| /api/scheduled-reports/[id]/run | api | scheduled-reports | internal |
| /api/search | api | platform | internal |
| /api/search/analytics | api | platform | internal |
| /api/search/saved | api | platform | internal |
| /api/search/status | api | platform | internal |
| /api/signoff | api | dsc-signing | beta |
| /api/sql-lab | api | notebooks | internal |
| /api/statements/import | api | analytics | internal |
| /api/statements/match | api | analytics | internal |
| /api/statements/test/precision-recall | api | analytics | internal |
| /api/statements/validation/report | api | analytics | internal |
| /api/status | api | platform | internal |
| /api/statutes | api | statutes | beta |
| /api/statutes/ingest | api | statutes | beta |
| /api/statutes/notifications | api | statutes | beta |
| /api/statutes/notifications/[id]/draft | api | statutes | beta |
| /api/statutes/review-queue | api | statutes | beta |
| /api/statutes/rules | api | statutes | beta |
| /api/statutes/rules/resolve | api | statutes | beta |
| /api/statutes/seed | api | statutes | beta |
| /api/statutes/sources | api | statutes | beta |
| /api/streaming/real-time-integrations | api | platform | internal |
| /api/studio | api | apps | internal |
| /api/studio/meta | api | apps | internal |
| /api/tasks | api | firm-collaboration | beta |
| /api/tasks/[taskId] | api | firm-collaboration | beta |
| /api/tax/form-16 | api | form-16 | beta |
| /api/training | api | models | stub |
| /api/training/progress | api | models | stub |
| /api/upload | api | integrations | internal |
| /api/verify/approval-receipt | api | filing-evidence | beta |
| /api/vertical-extensions | api | marketplace | stub |
| /api/webhooks | api | integrations | internal |
| /api/workflow/industry-automations | api | platform | internal |
| /api/workspace | api | platform | internal |
| /api/workspace/custom-metrics | api | platform | internal |
| /api/workspace/custom-metrics/[metricId] | api | platform | internal |
| / | page | platform | internal |
| /advisor | page | copilot | internal |
| /ai/chat | page | copilot | internal |
| /analyses | page | analytics | internal |
| /analyses/[id] | page | analytics | internal |
| /analyses/new | page | analytics | internal |
| /apps/[shareToken] | page | apps | internal |
| /assurance | page | assurance-checks | beta |
| /audit | page | audit-evidence | beta |
| /books | page | books | internal |
| /ca-compute | page | ca-compute | beta |
| /ca-sources | page | ca-sources | beta |
| /channel-partners | page | billing | internal |
| /client/portal | page | client-portal | beta |
| /coa/management | page | coa | internal |
| /coa/onboarding | page | coa | internal |
| /coa/reconciliation-dashboard | page | coa | internal |
| /coa/signoff | page | dsc-signing | beta |
| /compliance | page | compliance-operations | beta |
| /compliance/filings | page | compliance-operations | beta |
| /compliance/pilot | page | compliance-operations | beta |
| /compliance/reports | page | compliance-operations | beta |
| /connectors | page | integrations | internal |
| /copilot | page | copilot | internal |
| /dashboard | page | analytics | internal |
| /dashboard/gst-reconciliation | page | gst-reconciliation | beta |
| /dashboard/workload | page | analytics | internal |
| /dashboards | page | analytics | internal |
| /dashboards/[id] | page | analytics | internal |
| /dashboards/new | page | analytics | internal |
| /datasets | page | analytics | internal |
| /datasets/[id] | page | analytics | internal |
| /datasets/[id]/detail | page | analytics | internal |
| /datasets/[id]/query | page | analytics | internal |
| /datasets/[id]/studio | page | analytics | internal |
| /datasets/[id]/transform | page | analytics | internal |
| /datasets/[id]/whatif | page | analytics | internal |
| /deliverables | page | deliverables | beta |
| /document-requests | page | documents | internal |
| /embed/[token] | page | apps | internal |
| /engagement/[engagementId] | page | platform | internal |
| /engagements | page | engagements | beta |
| /features | page | feature-registry | beta |
| /forgot-password | page | auth | internal |
| /growth | page | growth | stub |
| /gst-recon | page | gst-compliance | beta |
| /login | page | auth | internal |
| /models | page | models | stub |
| /notebooks | page | notebooks | internal |
| /notices | page | notices | beta |
| /notifications | page | settings | internal |
| /offline | page | settings | internal |
| /onboarding | page | auth | internal |
| /operations | page | operations | internal |
| /portal/[token] | page | client-portal | beta |
| /portal/[token]/login | page | client-portal | beta |
| /portal/[token]/report | page | client-portal | beta |
| /portal/signed-in | page | client-portal | beta |
| /presentations | page | analytics | internal |
| /presentations/[id] | page | analytics | internal |
| /presentations/new | page | analytics | internal |
| /pricing | page | billing | internal |
| /projects | page | projects | internal |
| /projects/[id] | page | projects | internal |
| /prompts | page | prompts | internal |
| /published-notebook | page | analytics | internal |
| /reports | page | reports | internal |
| /reports/[id] | page | reports | internal |
| /reports/new | page | reports | internal |
| /reset-password | page | auth | internal |
| /reviews | page | platform | internal |
| /reviews/[reviewId] | page | platform | internal |
| /scheduled-reports | page | scheduled-reports | internal |
| /search | page | settings | internal |
| /settings | page | settings | internal |
| /signup | page | auth | internal |
| /sql-lab | page | notebooks | internal |
| /status | page | platform | internal |
| /statutes | page | statutes | beta |
| /studio | page | notebooks | internal |
| /tasks/[taskId] | page | platform | internal |
| /tasks/my-tasks | page | platform | internal |
| /tds-recon | page | tds-recon | beta |
| /templates | page | apps | internal |
| /templates/[id] | page | apps | internal |
| /trust | page | platform | internal |
| /trust/data-residency | page | platform | internal |
| /trust/encryption | page | platform | internal |
| /trust/security-architecture | page | platform | internal |
| /verify-email | page | auth | internal |
| /verify/filing-proof | page | filing-evidence | beta |
| /verify/receipt | page | filing-evidence | beta |
| /working-papers | page | working-papers | beta |
