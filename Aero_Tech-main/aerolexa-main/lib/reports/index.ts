/**
 * Report template barrel.
 *
 * `exports.ts` (and API routes) import the template schemas from `@/lib/reports`,
 * so every template module is re-exported here. Ambiguous names (for example
 * `BLOCKED_ITC_LABELS`, which several templates also re-declare) are imported
 * from `@/lib/engine/gstr-2b-itc` directly by consumers.
 */

export * from "./gst-reconciliation-summary";
// Several templates re-declare this label map; pin the canonical one.
export { BLOCKED_ITC_LABELS } from "./gst-reconciliation-summary";
export * from "./detailed-invoice-matching";
export * from "./tax-discrepancies";
export * from "./unmatched-purchase-invoices";
export * from "./potential-itc-exceptions";
export * from "./credit-debit-note-reconciliation";
export * from "./month-to-month-comparison";
export * from "./exception-resolution-history";
export * from "./executive-engagement-summary";
