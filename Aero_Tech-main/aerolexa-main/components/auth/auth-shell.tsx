import { CheckCircle2 } from "lucide-react";
import Link from "next/link";

import { LazyAmbientScene } from "@/components/scene/lazy-scenes";
import { Logo } from "@/components/ui/primitives";

const PROOF_POINTS = [
  "Every number traces back to the file you uploaded",
  "GST, TDS, ROC and income-tax work in one workspace",
  "Client-ready reports and decks from the same data",
];

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <main className="relative min-h-screen bg-background lg:grid lg:grid-cols-[1.05fr_minmax(0,1fr)]">
      {/* Brand panel — the product's promise, not a second form. Hidden below
          lg so the form owns the whole screen on a phone. */}
      <aside className="relative hidden overflow-hidden border-r border-line/70 bg-surface lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_0%_0%,rgb(var(--accent)/0.16),transparent_60%),radial-gradient(90%_70%_at_100%_100%,rgb(var(--info)/0.10),transparent_65%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:linear-gradient(to_right,rgb(var(--line)/0.5)_1px,transparent_1px),linear-gradient(to_bottom,rgb(var(--line)/0.5)_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(70%_60%_at_30%_30%,black,transparent)]"
        />

        <div className="relative">
          <Link href="/" aria-label="Ledgerly home" className="inline-flex">
            <Logo />
          </Link>
        </div>

        <div className="relative max-w-md">
          <p className="eyebrow mb-4">Deterministic analytics</p>
          <p className="text-[2.125rem] font-semibold leading-[1.15] tracking-[-0.03em] text-foreground">
            From raw data to <span className="text-accent-strong">boardroom decisions</span>.
          </p>
          <ul className="mt-8 space-y-3">
            {PROOF_POINTS.map((point) => (
              <li key={point} className="flex items-start gap-2.5 text-[0.875rem] leading-relaxed text-muted">
                <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-strong" />
                {point}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex items-center gap-3 text-caption text-muted">
          <span className="flex size-1.5 rounded-full bg-success" aria-hidden />
          All systems operational
          <span aria-hidden className="text-muted/40">·</span>
          <Link href="/trust" className="transition-colors hover:text-foreground">
            Security &amp; trust
          </Link>
        </div>
      </aside>

      {/* Form column */}
      <div className="relative flex min-h-screen flex-col items-center justify-center px-4 py-12 sm:px-8">
        <LazyAmbientScene className="pointer-events-none absolute inset-0" />

        <div className="relative z-10 w-full max-w-[26rem]">
          <Link href="/" aria-label="Ledgerly home" className="mb-8 flex justify-center lg:hidden">
            <Logo />
          </Link>

          <section className="card mat-panel p-6 sm:p-7">
            <h1 className="text-h2 text-foreground">{title}</h1>
            {subtitle && <p className="mt-1.5 text-[0.875rem] leading-relaxed text-muted">{subtitle}</p>}
            <div className="mt-6">{children}</div>
          </section>

          {footer && <div className="mt-5 text-center text-[0.8125rem] text-muted">{footer}</div>}

          <p className="mt-8 text-center text-caption leading-relaxed text-muted/80">
            Your data stays in your workspace.{" "}
            <Link href="/trust" className="underline decoration-line underline-offset-2 hover:text-foreground">
              How we protect it
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
