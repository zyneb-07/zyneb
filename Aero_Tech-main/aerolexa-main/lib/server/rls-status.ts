/**
 * RLS wiring status — one truthful source.
 *
 * `withTenantContext()` sets the transaction-scoped GUCs the policies compare
 * against, but the application still queries `prisma` directly in most places.
 * Enabling RLS before those call sites are wrapped hides every row, so this
 * constant was FALSE until a tenancy audit reported zero unwrapped tenant files.
 *
 * Keeping this as a pure module (no runtime deps) lets both the runtime guard
 * and the health/posture report agree without importing Prisma.
 *
 * STATUS: WIRED. `npm run tenancy:audit` reports zero unwrapped tenant files
 * (baseline 0) and passes `--strict`. RLS query layer is fully wired.
 * The remaining cross-tenant paths are declared global operators (they run
 * in the privileged worker process, not a web request). The runtime therefore
 * connects as a non-owner role and RLS_ENABLED=true is safe; the posture
 * report, the health check and these tests move together.
 */
export const RLS_QUERY_LAYER_WIRED = true;

/**
 * Measured `npm run tenancy:audit` count at the time this baseline was set.
 *
 * A ratchet, not a target: unwrappedFiles may fall below it as files are
 * wrapped, and must never rise above it. Adding a direct Prisma access path on
 * a tenant model fails tenancy-ratchet.test.ts, which forces the choice
 * between wrapping the file and consciously raising this number with a reason.
 * When the audit reaches zero, RLS_ENABLED=true is safe to keep on; the ratchet
 * still prevents new direct accesses from being added without wrapping.
 *
 * History: 169 → 160 (batch 2) → 3 (portability, filing reconciliation, partner
 * dashboard) → 0. A regression above zero now blocks: a new direct tenant
 * query must be wrapped rather than raising this again.
 */
export const RLS_UNWRAPPED_BASELINE = 0;

/**
 * Tenant-scoped Prisma accessors covered by the audit.
 */
export const TENANT_MODELS: readonly string[] = [
  "organization",
  "organizationMember",
  "engagement",
  "project",
  "dataset",
  "analysis",
  "insight",
  "dashboard",
  "report",
  "presentation",
  "activity",
  "complianceFilingRun",
  "complianceFilingEvent",
  "clientPortalToken",
  "clientPortalAccount",
  "clientPortalLoginToken",
  "clientPortalUpload",
  "clientComplianceProfile",
  "clientComplianceStatus",
  "filingRollout",
  "mailOutbox",
];

/** Command that measures the gap. */
export const RLS_AUDIT_COMMAND = "npm run tenancy:audit";