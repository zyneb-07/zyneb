import Link from "next/link";
import type { ReactNode } from "react";

import { ButtonLink } from "@/components/ui/button";
import { Logo } from "@/components/ui/primitives";

/**
 * Chrome for the public (unauthenticated) surfaces: pricing, trust centre and
 * the status page. Kept deliberately small — one header, one content column,
 * one footer — so these pages stop inventing their own navigation and padding.
 */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="glass sticky top-0 z-20 border-b border-line/70">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            aria-label="Ledgerly — home"
            className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <Logo />
          </Link>
          <nav aria-label="Public" className="ml-4 hidden items-center gap-1 md:flex">
            {[
              { href: "/pricing", label: "Pricing" },
              { href: "/trust", label: "Trust centre" },
              { href: "/status", label: "Status" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-md px-2.5 py-1.5 text-[0.8125rem] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ButtonLink href="/login" variant="ghost" size="sm">
              Sign in
            </ButtonLink>
            <ButtonLink href="/signup" variant="primary" size="sm">
              Get started
            </ButtonLink>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-12 lg:px-8">{children}</main>

      <footer className="border-t border-line/70">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-3 px-4 py-6 text-caption text-muted sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} Ledgerly · Deterministic financial analytics</p>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-4">
            <Link href="/pricing" className="transition-colors hover:text-foreground">
              Pricing
            </Link>
            <Link href="/trust" className="transition-colors hover:text-foreground">
              Security
            </Link>
            <Link href="/status" className="transition-colors hover:text-foreground">
              System status
            </Link>
            <Link href="/login" className="transition-colors hover:text-foreground">
              Sign in
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
