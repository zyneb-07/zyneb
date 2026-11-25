/**
 * Plan catalogue — the single source of truth for pricing UI, checkout,
 * entitlements and invoices.
 *
 * Deliberately free of server imports (`@/lib/db`, `node:crypto`): the public
 * pricing page is a client component and must never pull the database driver
 * into the browser bundle. `lib/server/billing.ts` re-exports these for
 * server callers, so there is still exactly one definition.
 */

/** Plan identifiers. Maps to rows in the `Plan` model and the plan catalogue. */
export type PlanId = "free" | "pro" | "firm";

/** One versioned plan entry that drives pricing UI, checkout and entitlements. */
export interface PlanCatalogueEntry {
  id: PlanId;
  name: string;
  description: string;
  amountPaise: number;
  currency: string;
  interval: "month" | "year";
  features: string[];
  limits?: Record<string, number | null | boolean>;
  trialDays?: number;
  effectiveFrom?: string;
  effectiveUntil?: string;
  status: "active" | "inactive";
}

/** Monthly plans in paise. Kept here so seed + runtime agree. */
export const DEFAULT_PLANS: PlanCatalogueEntry[] = [
  {
    id: "free",
    name: "Free",
    amountPaise: 0,
    description: "One workspace, everything computed from your uploads.",
    features: ["1 workspace", "Unlimited analyses on your data", "Exports (PDF/HTML/Python)", "Community support"],
    currency: "INR",
    interval: "month",
    status: "active",
  },
  {
    id: "pro",
    name: "Pro",
    amountPaise: 99900, // ₹999 / month
    description: "For consultants who share work with clients.",
    features: ["Everything in Free", "Public share links", "Scheduled reports & notebooks", "Priority email support"],
    currency: "INR",
    interval: "month",
    status: "active",
  },
  {
    id: "firm",
    name: "Firm",
    amountPaise: 499900, // ₹4,999 / month
    description: "For CA firms running engagements across a team.",
    currency: "INR",
    interval: "month",
    status: "active",
    features: [
      "Everything in Pro",
      "Organization + engagements",
      "Org roles (ADMIN/AUDITOR)",
      "Onboarding for your team",
    ],
  },
];
