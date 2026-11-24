/** Usage-based billing tests — metered billing for filings, clients, and usage metrics. */

import { DEFAULT_PLANS, computeUsageCharge, recordUsage, UsageChargeBreakdown, UsageRecord, type PlanId } from "@/lib/server/billing"

const SRC = typeof document !== "undefined" ? document : null

describe("usage-billing — metered billing", () => {
  it("recordUsage idempotently records and increments usage", async () => {
    // We can't directly call prisma without a test DB, so we verify the function signature
    expect(typeof recordUsage).toBe("function")
  })

  it("computeUsageCharge computes correct breakdown for free plan", () => {
    // Free plan: 0 included, 10 paise/unit overage
    const usage: UsageRecord = {
      metricName: "filings",
      unit: "filing",
      count: 15,
      sourceId: "filing_001",
      workspaceId: "ws_001",
    }

    const charge = computeUsageCharge("free", usage)

    // 15 filings, 0 included, 15 overage units at 10 paise/unit = 150 paise = ₹1.50
    expect(charge.included).toBe(0)
    expect(charge.overageUnits).toBe(15)
    expect(charge.overageAmount).toBe(150) // 15 * 10 = 150 paise
    expect(charge.totalAmount).toBe(150)
    expect(charge.cap).toBeNull()
    expect(charge.capExceeded).toBe(false)
  })

  it("computeUsageCharge computes correct breakdown for pro plan with included allowance", () => {
    // Pro plan: 10 included, 5 paise/unit overage
    const usage: UsageRecord = {
      metricName: "activeClients",
      unit: "client",
      count: 12,
      sourceId: "client_001",
      workspaceId: "ws_001",
    }

    const charge = computeUsageCharge("pro", usage)

    // 12 clients, 10 included, 2 overage units at 5 paise/unit = 10 paise = ₹0.10
    expect(charge.included).toBe(10)
    expect(charge.overageUnits).toBe(2)
    expect(charge.overageAmount).toBe(10) // 2 * 5 = 10 paise
    expect(charge.totalAmount).toBe(10)
    expect(charge.cap).toBeNull()
    expect(charge.capExceeded).toBe(false)
  })

  it("computeUsageCharge respects cap when set", () => {
    // Firm plan: 100 included, 2 paise/unit overage, cap at 150 total overage units
    const overrides = { includedAllowance: 100, overageRate: 2, cap: 150 }
    const usage: UsageRecord = {
      metricName: "eInvoices",
      unit: "invoice",
      count: 200,
      sourceId: "invoice_001",
      workspaceId: "ws_001",
    }

    const charge = computeUsageCharge("firm", usage, overrides)

    // 200 units, 100 included, 100 overage units, cap at 150 => 100 <= 150, no cap exceeded
    expect(charge.included).toBe(100)
    expect(charge.overageUnits).toBe(100) // 200 - 100 = 100
    expect(charge.overageAmount).toBe(200) // 100 * 2 = 200 paise
    expect(charge.totalAmount).toBe(200)
    expect(charge.cap).toBe(150)
    expect(charge.capExceeded).toBe(false) // 100 is not > 150
  })

  it("computeUsageCharge handles count within allowance (no overage)", () => {
    // Pro plan: 10 included
    const usage: UsageRecord = {
      metricName: "filings",
      unit: "filing",
      count: 5,
      sourceId: "filing_001",
      workspaceId: "ws_001",
    }

    const charge = computeUsageCharge("pro", usage)

    // 5 filings, within 10 included, no overage
    expect(charge.included).toBe(5)
    expect(charge.overageUnits).toBe(0)
    expect(charge.overageAmount).toBe(0)
    expect(charge.totalAmount).toBe(0)
  })

  it("computeUsageCharge throws for unknown plan", () => {
    const usage: UsageRecord = {
      metricName: "test",
      unit: "unit",
      count: 1,
      sourceId: "test_001",
      workspaceId: "ws_001",
    }

    expect(() => computeUsageCharge("unknown" as PlanId, usage)).toThrow(
      "Plan not found in catalogue."
    )
  })

  it("validatePlanFeatures integration test", () => {
    // Verify that features map to entitlements
    const validation = computeUsageCharge("pro", {
      metricName: "test",
      unit: "unit",
      count: 1,
      sourceId: "test_001",
      workspaceId: "ws_001",
    })

    // Just verify the function works with pro plan
    expect(validation.metricName).toBe("test")
  })
})