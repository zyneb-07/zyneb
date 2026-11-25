"use client"

import { DEFAULT_PLANS, type PlanCatalogueEntry, type PlanId } from "@/lib/plans"

export default function PricingPage() {
  const pricingTiers = DEFAULT_PLANS.map((plan): { tier: PlanId; entry: PlanCatalogueEntry } => ({
    tier: plan.id,
    entry: plan,
  }))

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white shadow border-b" aria-label="Main navigation">
        <div className="max-w-7xl mx-auto px-4 py-6">
          <div className="flex flex-col sm:flex-row items-center justify-between">
            <h1 className="text-3xl font-bold text-gray-900">
              Ledgerly — India&apos;s first GST Reconciliation Engine
            </h1>
            <div className="hidden sm:block flex items-center gap-4">
              <a href="/features" className="text-gray-600 hover:text-blue-600 transition-colors">
                Features
              </a>
              <a href="/pricing" className="text-blue-600 font-medium">
                Pricing
              </a>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto py-12 px-4">
        <div className="grid max-w-3xl mx-auto space-y-12">
          {/* Pricing Tiles Section */}
          <section className="space-y-8">
            {pricingTiers.map(({ tier, entry }) => (
              <div
                key={tier}
                className="bg-white rounded-xl shadow-sm border"
                style={{
                  borderColor:
                    tier === "pro"
                      ? "#3b82f6"
                      : tier === "firm"
                        ? "#18181b"
                        : "#6b7280",
                }}
              >
                <div className="p-6">
                  <h3 className="text-xl font-medium text-gray-900 mb-2">
                    {entry.name}
                  </h3>
                  <p className="text-base text-gray-500 mb-4">
                    {entry.description}
                  </p>
                  <div
                    className="text-3xl font-bold"
                    style={{
                      color:
                        tier === "pro"
                          ? "#059669"
                          : tier === "firm"
                            ? "#dc2626"
                            : "#6b7280",
                    }}
                  >
                    ₹{entry.amountPaise / 100} / {entry.interval}
                  </div>
                  <ul className="space-y-2 text-sm text-gray-700">
                    {entry.features.map((feature) => (
                      <li
                        key={feature}
                        className="flex items-start"
                        style={{ color: tier === "free" ? "#9ca3af" : undefined }}
                      >
                        <svg
                          className="flex-shrink-0 text-gray-400 shrink-0"
                          aria-hidden="true"
                          xmlns="http://www.w3.org/2000/svg"
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                        >
                          <path fill="currentColor" d="M2 6h4l2-3h6l2 3h4M2 2a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2H2zm0 2h4v12H2V6zm8-2h4v12h-4V6zM12 2a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-4zm0 2h4v12h-4V6zm4 4h4v8h-4v-8zm0-8h4v12h-4V6z" />
                        </svg>
                        {feature}
                      </li>
                    ))}
                  </ul>
                  {entry.limits && Object.entries(entry.limits).length > 0 && (
                    <div className="mt-4 pt-4 border-t border-gray-200 text-xs text-gray-500">
                      {Object.entries(entry.limits).map(([key, limit]) => (
                        <div
                          key={key}
                          className="flex justify-between items-center mb-1"
                          style={{ color: tier === "free" ? "#9ca3af" : undefined }}
                        >
                          <span>
                            {key.replace(/([A-Z])/g, " $1").trim()}
                          </span>
                          {limit === null ? (
                            <span className="text-green-600">Unlimited</span>
                          ) : (
                            <span>{limit}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {entry.trialDays && entry.trialDays > 0 && (
                    <p className="mt-3 text-sm text-blue-600">
                      ✦ {entry.trialDays}-day free trial
                    </p>
                  )}
                </div>
              </div>
            ))}
          </section>
        </div>
      </main>
    </div>
  )
}