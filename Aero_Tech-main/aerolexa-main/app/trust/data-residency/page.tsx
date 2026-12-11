import { Globe2, ShieldCheck } from "lucide-react";

import { PublicShell } from "@/components/layout/public-shell";
import { Card, CardContent, CardHeader, CardTitle, IconTile } from "@/components/ui/primitives";

export const metadata = { title: "Data residency" };

export default function DataResidencyPage() {
  return (
    <PublicShell>
      <header className="mb-8 max-w-2xl">
        <p className="eyebrow mb-2">Trust centre</p>
        <h1 className="text-h1 text-foreground">Data residency</h1>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">
          Customer data stays inside the deployment the firm controls. This page explains the boundary and the
          controls that enforce it.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <IconTile tone="accent">
                <Globe2 aria-hidden />
              </IconTile>
              <CardTitle>Regions</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="pt-1">
            <p className="text-[0.8125rem] leading-relaxed text-muted">
              Ledgerly runs in the customer&apos;s own environment. Data is stored in the database and object storage
              the firm provisions, in the region it selects, and is never replicated to a Ledgerly-hosted store.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <IconTile tone="success">
                <ShieldCheck aria-hidden />
              </IconTile>
              <CardTitle>Residency controls</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="pt-1">
            <ul className="space-y-2 text-[0.8125rem] leading-relaxed text-muted">
              <li className="flex gap-2.5">
                <span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-accent" />
                Per-tenant data isolation at the application and database layer.
              </li>
              <li className="flex gap-2.5">
                <span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-accent" />
                Tenant-scoped queries enforced server-side on every request.
              </li>
              <li className="flex gap-2.5">
                <span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-accent" />
                Customer-controlled backup and retention policy.
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader>
          <CardTitle>Evidence</CardTitle>
        </CardHeader>
        <CardContent className="pt-1">
          <p className="text-[0.8125rem] leading-relaxed text-muted">
            Deployment topology and residency attestations are available in the full procurement pack.
          </p>
        </CardContent>
      </Card>
    </PublicShell>
  );
}
