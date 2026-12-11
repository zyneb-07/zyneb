import { Lock } from "lucide-react";
import Link from "next/link";

import { ClientPortal } from "@/components/portal/client-portal";
import { Logo } from "@/components/ui/primitives";

export const metadata = {
  title: "Client portal",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * Public client portal, reached only through a hashed, expiring link. It sits
 * outside `(app)` on purpose: no firm shell, no navigation into the practice,
 * no session. Everything it can see comes from `/api/portal/[token]`.
 */
export default async function ClientPortalPage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-line/70">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center gap-3 px-4 sm:px-6">
          <Logo />
          <span className="hidden text-caption text-muted sm:inline">Client portal</span>
          <Link
            href={`/portal/${encodeURIComponent(token)}/login`}
            className="ml-auto inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[0.8125rem] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <Lock aria-hidden className="size-3.5" />
            Client sign-in
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <ClientPortal token={token} />
      </main>
      <footer className="border-t border-line/70 px-4 py-5 text-center text-caption text-muted sm:px-6">
        Shared securely through Ledgerly. Do not forward this link.
      </footer>
    </div>
  );
}
