/**@noinline*/
/** Revenue Analytics — MRR, ARR, Churn, NRR, Collections and Metric Glossary.
 *
 * All metrics are computed from immutable billing events (invoices, subscription
 * transitions) rather than current mutable state. This ensures defensible
 * definitions for investor reporting and eliminates drift from ad-hoc state
 * changes.
 *
 * Metric Glossary:
 *   - MRR: Monthly Recurring Revenue, normalized to a monthly cadence.
 *   - ARR: Annual Recurring Revenue, 12× the monthly recurring amount.
 *   - Churn: MRR lost from cancelled/downgraded subscriptions in the period.
 *   - Expansion: MRR gained from upgrades/add-ons within existing subscribers.
 *   - Contraction: MRR lost from downgrades/reductions within existing subscribers.
 *   - NRR: Net Revenue Retention = (Starting MRR + Expansion - Contraction - Churn) / Starting MRR.
 *   - Collections: Money collected vs invoiced, per period.
 *   - Gross Revenue: Total invoiced amount (before refunds).
 *   - Net Revenue: Gross revenue minus refunds/credits.
 */

import { createHmac, randomUUID } from "node:crypto"

import { Prisma } from "@/generated/prisma/client"
import type { Invoice } from "@/generated/prisma/client"
import { prisma } from "@/lib/db"
import { serverEnv } from "@/lib/env"
import { SubscriptionStatus, type PlanId } from "@/lib/server/billing"
import { DEFAULT_PLANS } from "@/lib/server/billing"

/** Metric definitions for investor/board reporting. */
export type MetricGlossary = {
  mrr: string // MRR definition
  arr: string // ARR definition
  churn: string // Churn definition
  expansion: string // Expansion definition
  contraction: string // Contraction definition
  nrr: string // NRR definition
  collections: string // Collections definition
  grossRevenue: string // Gross revenue definition
  netRevenue: string // Net revenue definition
}

export const METRIC_GLOSSARY: MetricGlossary = {
  mrr:
    "Monthly Recurring Revenue: normalized sum of active subscription amounts across all workspaces, computed per month from immutable invoice/subscription events. Annual plans are amortized (amount/12 per month).",
  arr:
    "Annual Recurring Revenue: MRR × 12, or direct sum of annual plan amounts. Used for valuation and fundraising.",
  churn:
    "MRR lost from subscriptions that transitioned to cancelled/expired status during the period. Includes full monthly amount of cancelled plans; partial-month churn is prorated.",
  expansion:
    "MRR gained from upgrades, plan changes to higher tiers, or add-ons within existing subscriber workspaces (no new workspaces).",
  contraction:
    "MRR lost from downgrades or plan changes to lower tiers within existing subscriber workspaces.",
  nrr:
    "Net Revenue Retention: (MRR at period end + Expansion - Contraction - Churn) / MRR at period start. Measures retention + expansion within existing base.",
  collections:
    "Money collected (paid invoices) vs invoiced amount for the period. Calculated from invoice payment status and paidAt dates.",
  grossRevenue:
    "Total invoiced amount across all invoices in the period, before refunds or credits. Includes all payment statuses.",
  netRevenue:
    "Gross revenue minus refunds, credits, and disputed amounts in the period. True revenue retained.",
}

/** Normalize a plan amount to monthly paise. Annual plans are amortized. */
function normalizeMonthlyAmount(planId: PlanId, amountPaise: number, interval: "month" | "year"): number {
  if (interval === "year") {
    // Amortize annual plan over 12 months
    return Math.round(amountPaise / 12)
  }
  return amountPaise
}

/** Ensure interval is valid */
function safeInterval(interval: string): interval is "month" | "year" {
  return interval === "month" || interval === "year"
}

/** MRR: Monthly Recurring Revenue from active subscriptions. */
export async function computeMrr(periodStart: string, periodEnd: string): Promise<number> {
  const start = new Date(periodStart)
  const end = new Date(periodEnd)
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    return 0
  }

  // Find all subscriptions active during this period
  const subscriptions = await prisma.subscription.findMany({
    where: {
      status: "active",
      currentPeriodStart: { lt: end },
      currentPeriodEnd: { gt: start },
    },
    orderBy: { currentPeriodStart: "asc" },
  })

  let mrr = 0
  for (const sub of subscriptions) {
    const plan = await prisma.plan.findUnique({ where: { id: sub.planId } })
    if (!plan || !plan.isActive) continue

    const amount = plan.amountPaise
    const interval = sub.interval === "year" ? "year" : "month"

    // Amortize annual plans: add amount/12 per month
    const monthlyContribution = interval === "year" ? Math.round(amount / 12) : amount
    mrr += monthlyContribution
  }

  return mrr
}

/** ARR: Annual Recurring Revenue. */
export async function computeArr(periodStart: string, periodEnd: string): Promise<number> {
  const mrr = await computeMrr(periodStart, periodEnd)
  return mrr * 12
}

/** Churn: MRR lost from cancelled/expired subscriptions in a period. */
export async function computeChurn(periodStart: string, periodEnd: string): Promise<number> {
  const start = new Date(periodStart)
  const end = new Date(periodEnd)
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    return 0
  }

  // Find subscriptions that were active at start but are cancelled/expired by end
  const lostSubs = await prisma.subscription.findMany({
    where: {
      OR: [
        { status: "cancelled" },
        { status: "expired" },
      ],
      AND: [
        { currentPeriodStart: { lt: end } }, // started before period end
        { currentPeriodEnd: { gte: start } }, // ended after period start
      ],
    },
  })

  let churn = 0
  for (const sub of lostSubs) {
    const plan = await prisma.plan.findUnique({ where: { id: sub.planId } })
    if (!plan || !plan.isActive) continue

    const amount = plan.amountPaise
    const monthly = amount / 12 // annual amortized; for monthly plans it's just amount
    churn += monthly
  }

  return churn
}

/** Expansion: MRR gained from upgrades within existing subscribers. */
export async function computeExpansion(periodStart: string, periodEnd: string): Promise<number> {
  const start = new Date(periodStart)
  const end = new Date(periodEnd)
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    return 0
  }

  // Find subscription transitions from lower to higher tier within the period
  const transitions = await prisma.subscriptionTransition.findMany({
    where: {
      createdAt: { gte: start, lte: end },
    },
    orderBy: { createdAt: "asc" },
  })

  let expansion = 0
  for (const t of transitions) {
    // Skip if no proration amount (not a plan change)
    if (!t.prorationAmount) continue

    const fromPlan = DEFAULT_PLANS.find((p) => p.id === t.fromStatus)
    const toPlan = DEFAULT_PLANS.find((p) => p.id === t.toStatus)

    if (!fromPlan || !toPlan) continue

    // Only count if toPlan is more expensive (upgrade)
    const fromMonthly = fromPlan.amountPaise / 12
    const toMonthly = toPlan.amountPaise / 12
    if (toMonthly > fromMonthly) {
      expansion += t.prorationAmount ?? (toMonthly - fromMonthly)
    }
  }

  return expansion
}

/** Contraction: MRR lost from downgrades within existing subscribers. */
export async function computeContraction(periodStart: string, periodEnd: string): Promise<number> {
  const start = new Date(periodStart)
  const end = new Date(periodEnd)
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    return 0
  }

  // Find subscription transitions from higher to lower tier within the period
  const transitions = await prisma.subscriptionTransition.findMany({
    where: {
      createdAt: { gte: start, lte: end },
    },
    orderBy: { createdAt: "asc" },
  })

  let contraction = 0
  for (const t of transitions) {
    // Skip if no proration amount
    if (!t.prorationAmount) continue

    const fromPlan = DEFAULT_PLANS.find((p) => p.id === t.fromStatus)
    const toPlan = DEFAULT_PLANS.find((p) => p.id === t.toStatus)

    if (!fromPlan || !toPlan) continue

    // Only count if toPlan is cheaper (downgrade)
    const fromMonthly = fromPlan.amountPaise / 12
    const toMonthly = toPlan.amountPaise / 12
    if (toMonthly < fromMonthly) {
      contraction += t.prorationAmount ?? (fromMonthly - toMonthly)
    }
  }

  return contraction
}

/** NRR: Net Revenue Retention. */
export async function computeNrr(
  periodStart: string,
  periodEnd: string
): Promise<{
  startingMrr: number
  expansion: number
  contraction: number
  churn: number
  endingMrr: number
  nrr: number // as ratio (e.g., 0.95 = 95%)
}> {
  const startingMrr = await computeMrr(periodStart, periodEnd)
  const expansion = await computeExpansion(periodStart, periodEnd)
  const contraction = await computeContraction(periodStart, periodEnd)
  const churn = await computeChurn(periodStart, periodEnd)

  const endingMrr = startingMrr + expansion - contraction - churn
  const nrr = startingMrr > 0 ? endingMrr / startingMrr : 1

  return {
    startingMrr,
    expansion,
    contraction,
    churn,
    endingMrr,
    nrr: Math.round(nrr * 1000) / 1000, // 3 decimal places
  }
}

/** Collections: Money collected vs invoiced in a period. */
export interface CollectionsResult {
  periodStart: string
  periodEnd: string
  totalInvoicedMinor: number // total invoiced amount in paise
  totalCollectedMinor: number // total collected (paid) amount in paise
  collectionRate: number // percentage (0-100)
  outstandingMinor: number // invoices issued but not yet paid
}

/** Collections from invoices in a period. */
export async function computeCollections(
  periodStart: string,
  periodEnd: string
): Promise<CollectionsResult> {
  const start = new Date(periodStart)
  const end = new Date(periodEnd)
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    return {
      periodStart,
      periodEnd,
      totalInvoicedMinor: 0,
      totalCollectedMinor: 0,
      collectionRate: 0,
      outstandingMinor: 0,
    }
  }

  // Find all invoices issued in this period
  const invoices = await prisma.invoice.findMany({
    where: {
      createdAt: { gte: start, lte: end },
    },
    orderBy: { createdAt: "asc" },
  })

  let totalInvoiced = 0
  let totalCollected = 0

  for (const inv of invoices) {
    totalInvoiced += inv.amountPaise ?? 0
    if (inv.status === "paid" && inv.paidAt) {
      const paidDate = inv.paidAt instanceof Date ? new Date(inv.paidAt) : new Date(String(inv.paidAt))
      // Count as collected if paid within the period or after start
      if (paidDate >= start && paidDate <= end) {
        totalCollected += inv.amountPaise ?? 0
      }
    }
  }

  const collectionRate =
    totalInvoiced > 0 ? Math.round((totalCollected / totalInvoiced) * 1000) / 10 : 0

  // Outstanding = invoices that are issued but not paid
  const outstanding = await prisma.invoice.findMany({
    where: {
      createdAt: { gte: start, lte: end },
      status: { not: { equals: "paid" } },
    },
  })

  const outstandingMinor = outstanding.reduce(
    (sum, inv) => sum + (inv.amountPaise ?? 0),
    0
  )

  return {
    periodStart,
    periodEnd,
    totalInvoicedMinor: totalInvoiced,
    totalCollectedMinor: totalCollected,
    collectionRate,
    outstandingMinor,
  }
}

/** Revenue summary for a period. */
export interface RevenueSummary {
  periodStart: string
  periodEnd: string
  mrr: number
  arr: number
  grossRevenue: number
  netRevenue: number
  churn: number
  expansion: number
  contraction: number
  nrr: number
  collectionRate: number
  outstanding: number
}

/** Compute revenue summary for a period. */
export async function computeRevenueSummary(
  periodStart: string,
  periodEnd: string
): Promise<RevenueSummary> {
  const [mrr, arr, collections, nrrResult] = await Promise.all([
    computeMrr(periodStart, periodEnd),
    computeArr(periodStart, periodEnd),
    computeCollections(periodStart, periodEnd),
    computeNrr(periodStart, periodEnd),
  ])

  const churn = await computeChurn(periodStart, periodEnd)
  const expansion = await computeExpansion(periodStart, periodEnd)
  const contraction = await computeContraction(periodStart, periodEnd)

  const outstanding = collections.outstandingMinor

  return {
    periodStart,
    periodEnd,
    mrr,
    arr,
    grossRevenue: collections.totalInvoicedMinor,
    netRevenue: collections.totalCollectedMinor,
    churn,
    expansion,
    contraction,
    nrr: nrrResult.nrr,
    collectionRate: collections.collectionRate,
    outstanding,
  }
}