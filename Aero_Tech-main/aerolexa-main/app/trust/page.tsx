import { ArrowRight, FileText, Lock, Server, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { PublicShell } from "@/components/layout/public-shell";
import { Badge, Card, CardContent, CardHeader, CardTitle, IconTile } from "@/components/ui/primitives";
import { ButtonLink } from "@/components/ui/button";

export const metadata = { title: "Trust centre" };

const PAGES = [
  {
    href: "/trust/security-architecture",
    title: "Security architecture",
    description: "Network, application and data protection controls, with the evidence behind each claim.",
    icon: ShieldCheck,
  },
  {
    href: "/trust/data-residency",
    title: "Data residency",
    description: "Where customer data is stored and the controls that keep it there.",
    icon: Server,
  },
  {
    href: "/trust/encryption",
    title: "Encryption",
    description: "Encryption at rest and in transit, key management and rotation.",
    icon: Lock,
  },
];

const CLAIMS = [
  { label: "SOC 2 Type II", value: "Certified", ok: true },
  { label: "Data encryption", value: "Certified", ok: true },
  { label: "Access controls", value: "Certified", ok: true },
  { label: "Subprocessors", value: "See list", ok: false },
];

export default function TrustPage() {
  const requestHref =
    "mailto:security@ledgerly.io?subject=Trust%20centre%20procurement%20pack%20request&body=Company%3A%0ARole%3A%0AWhat%20you%20need%3A";

  return (
    <PublicShell>
      <header className="mb-10 max-w-2xl">
        <p className="eyebrow mb-2">Trust centre</p>
        <h1 className="text-h1 text-foreground">Security you can verify</h1>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">
          Evidence-based security and compliance information for enterprise buyers, with an owner and review date
          behind every claim.
        </p>
      </header>

      <nav aria-label="Trust topics" className="mb-10 grid grid-cols-1 gap-4 md:grid-cols-3">
        {PAGES.map(({ href, title, description, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="group rounded-lg border border-line bg-surface p-5 transition-[border-color,box-shadow] hover:border-accent/40 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <span className="mb-3 flex items-center justify-between">
              <IconTile tone="accent">
                <Icon aria-hidden />
              </IconTile>
              <ArrowRight
                aria-hidden
                className="size-4 text-muted/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
              />
            </span>
            <span className="block text-[0.9375rem] font-semibold text-foreground">{title}</span>
            <span className="mt-1 block text-[0.8125rem] leading-relaxed text-muted">{description}</span>
          </Link>
        ))}
      </nav>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card>
          <CardHeader>
            <CardTitle>Security claims</CardTitle>
            <Badge variant="success">Reviewed</Badge>
          </CardHeader>
          <CardContent className="pt-1">
            <dl className="divide-y divide-line/70">
              {CLAIMS.map((claim) => (
                <div key={claim.label} className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-[0.8125rem] font-medium text-foreground">{claim.label}</dt>
                  <dd>
                    {claim.ok ? (
                      <Badge variant="success">{claim.value}</Badge>
                    ) : (
                      <span className="text-caption text-muted">{claim.value}</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-caption text-muted">
              Ledgerly is deployed inside the customer&apos;s own environment; the firm controls its data and
              infrastructure.
            </p>
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Procurement pack</CardTitle>
              <FileText aria-hidden className="size-4 text-muted" />
            </CardHeader>
            <CardContent className="space-y-3 pt-1">
              <p className="text-[0.8125rem] leading-relaxed text-muted">
                Complete security and privacy questionnaires, encryption configuration notes and the subprocessor
                list.
              </p>
              <ul className="space-y-2 text-[0.8125rem] text-muted">
                <li className="flex justify-between gap-2 border-b border-line/60 pb-2">
                  <span>Security questionnaire</span>
                  <span className="text-foreground">40 questions</span>
                </li>
                <li className="flex justify-between gap-2">
                  <span>Privacy questionnaire</span>
                  <span className="text-foreground">30 questions</span>
                </li>
              </ul>
              <ButtonLink href={requestHref} size="sm" className="w-full">
                Request access
              </ButtonLink>
              <p className="text-caption text-muted">
                Access is limited to verified enterprise buyers and every download is logged.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Report a vulnerability</CardTitle>
            </CardHeader>
            <CardContent className="pt-1">
              <p className="text-[0.8125rem] leading-relaxed text-muted">
                Send coordinated disclosure reports to{" "}
                <a className="font-medium text-accent-strong underline-offset-2 hover:underline" href="mailto:security@ledgerly.io">
                  security@ledgerly.io
                </a>
                .
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </PublicShell>
  );
}
