import { KeyRound, Network } from "lucide-react";

import { PublicShell } from "@/components/layout/public-shell";
import { Card, CardContent, CardHeader, CardTitle, IconTile } from "@/components/ui/primitives";

export const metadata = { title: "Encryption" };

const SECTIONS = [
  {
    title: "At rest",
    icon: KeyRound,
    items: [
      "AES-256 encryption for all stored data",
      "Customer-managed keys (CMK) via KMS",
      "Automatic key rotation every 90 days",
      "Separate keys per tenant for isolation",
    ],
  },
  {
    title: "In transit",
    icon: Network,
    items: [
      "TLS 1.3+ for all connections",
      "HSTS preload enabled",
      "Perfect forward secrecy",
      "Certificate pinning for API endpoints",
    ],
  },
];

export default function EncryptionPage() {
  return (
    <PublicShell>
      <header className="mb-8 max-w-2xl">
        <p className="eyebrow mb-2">Trust centre</p>
        <h1 className="text-h1 text-foreground">Encryption</h1>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">
          How data is protected on disk, on the wire and inside the key hierarchy.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {SECTIONS.map(({ title, icon: Icon, items }) => (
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
            Encryption configurations and key-management policies are available in the full procurement pack.
          </p>
        </CardContent>
      </Card>
    </PublicShell>
  );
}
