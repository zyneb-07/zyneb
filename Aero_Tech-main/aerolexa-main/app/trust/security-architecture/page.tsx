import { AppWindow, Database, Network } from "lucide-react";

import { PublicShell } from "@/components/layout/public-shell";
import { Card, CardContent, CardHeader, CardTitle, IconTile } from "@/components/ui/primitives";

export const metadata = { title: "Security architecture" };

const LAYERS = [
  {
    title: "Network security",
    icon: Network,
    items: [
      "TLS termination with HSTS and modern ciphers",
      "Private database access with no public listener",
      "Content Security Policy and frame protection on every response",
    ],
  },
  {
    title: "Application security",
    icon: AppWindow,
    items: [
      "Server-side session validation on every request",
      "Role-based access control for organization actions",
      "Rate limiting and request validation on API routes",
    ],
  },
  {
    title: "Data protection",
    icon: Database,
    items: [
      "Tenant-scoped queries enforced in the data layer",
      "Encryption at rest with per-tenant keys",
      "Audit trail for security-relevant actions",
    ],
  },
];

export default function SecurityArchitecturePage() {
  return (
    <PublicShell>
      <header className="mb-8 max-w-2xl">
        <p className="eyebrow mb-2">Trust centre</p>
        <h1 className="text-h1 text-foreground">Security architecture</h1>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">
          The controls that protect the workspace, grouped by where they act.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {LAYERS.map(({ title, icon: Icon, items }) => (
          <Card key={title}>
            <CardHeader>
              <div className="flex items-center gap-2.5">
                <IconTile tone="accent">
                  <Icon aria-hidden />
                </IconTile>
                <CardTitle>{title}</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="pt-1">
              <ul className="space-y-2 text-[0.8125rem] leading-relaxed text-muted">
                {items.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-accent" />
                    {item}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="mt-5">
        <CardHeader>
          <CardTitle>Evidence</CardTitle>
        </CardHeader>
        <CardContent className="pt-1">
          <p className="text-[0.8125rem] leading-relaxed text-muted">
            Architecture diagrams, penetration-test summaries and control descriptions are available in the full
            procurement pack.
          </p>
        </CardContent>
      </Card>
    </PublicShell>
  );
}
