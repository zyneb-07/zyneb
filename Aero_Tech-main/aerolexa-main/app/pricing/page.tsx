"use client";

import { Check } from "lucide-react";

import { PublicShell } from "@/components/layout/public-shell";
import { Badge, Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/primitives";
import { ButtonLink } from "@/components/ui/button";
import { DEFAULT_PLANS } from "@/lib/plans";
import { cn } from "@/lib/utils";

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

function limitLabel(key: string) {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (char) => char.toUpperCase())
    .trim();
}

export default function PricingPage() {
  const featured = DEFAULT_PLANS.find((plan) => plan.id === "pro")?.id;

  return (
    <PublicShell>
      <header className="mx-auto mb-10 max-w-2xl text-center">
        <p className="eyebrow mb-2">Pricing</p>
        <h1 className="text-h1 text-foreground">Plans that scale with the practice</h1>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">
          Start on the free workspace, then add seats, filings and client books as the firm grows. Every plan includes
          the full reconciliation engine and audit trail.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {DEFAULT_PLANS.map((plan) => {
          const isFeatured = plan.id === featured;
          return (
            <Card
              key={plan.id}
              className={cn(
                "flex flex-col",
                isFeatured && "border-accent/50 shadow-elevated ring-1 ring-accent/30",
              )}
            >
              <CardHeader className="items-start">
                <div>
                  <CardTitle className="text-h3">{plan.name}</CardTitle>
                  <p className="mt-1 text-[0.8125rem] leading-relaxed text-muted">{plan.description}</p>
                </div>
                {isFeatured && <Badge variant="accent">Most popular</Badge>}
              </CardHeader>

              <CardContent className="flex-1 pt-2">
                <p className="flex items-baseline gap-1.5">
                  <span className="text-[1.75rem] font-semibold tracking-[-0.03em] tabular-nums text-foreground">
                    {plan.amountPaise === 0 ? "Free" : inr.format(plan.amountPaise / 100)}
                  </span>
                  {plan.amountPaise > 0 && <span className="text-caption text-muted">/ {plan.interval}</span>}
                </p>
                {plan.trialDays && plan.trialDays > 0 ? (
                  <p className="mt-1 text-caption text-accent-strong">{plan.trialDays}-day free trial</p>
                ) : (
                  <p className="mt-1 text-caption text-muted">No card required to start</p>
                )}

                <ul className="mt-5 space-y-2">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2 text-[0.8125rem] leading-relaxed text-foreground">
                      <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-success-foreground" />
                      {feature}
                    </li>
                  ))}
                </ul>

                {plan.limits && Object.keys(plan.limits).length > 0 && (
                  <dl className="mt-4 space-y-1.5 border-t border-line/70 pt-4 text-caption">
                    {Object.entries(plan.limits).map(([key, limit]) => (
                      <div key={key} className="flex items-center justify-between gap-2">
                        <dt className="text-muted">{limitLabel(key)}</dt>
                        <dd className="font-medium text-foreground">{limit === null ? "Unlimited" : limit}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </CardContent>

              <CardFooter>
                <ButtonLink
                  href="/signup"
                  variant={isFeatured ? "primary" : "secondary"}
                  className="w-full"
                >
                  {plan.id === "free" ? "Start free" : `Choose ${plan.name}`}
                </ButtonLink>
              </CardFooter>
            </Card>
          );
        })}
      </div>

      <div className="mt-10 rounded-lg border border-line bg-surface-2/60 px-5 py-4 text-[0.8125rem] leading-relaxed text-muted">
        Prices are exclusive of taxes. Firm plans are billed per workspace; filing volumes and client books are listed
        per plan above. Need a custom deployment or a purchase order?{" "}
        <a
          className="font-medium text-accent-strong underline-offset-2 hover:underline"
          href="mailto:sales@ledgerly.io?subject=Ledgerly%20plan%20enquiry"
        >
          Talk to sales
        </a>
        .
      </div>
    </PublicShell>
  );
}
