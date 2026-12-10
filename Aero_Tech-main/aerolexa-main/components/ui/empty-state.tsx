import { Inbox, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Empty state — friendly illustration + CTA (no blank screens ever).
 *
 * This module intentionally has no `"use client"` directive: server pages
 * render <EmptyState icon={SomeLucideIcon} … /> and passing a component
 * reference across a client boundary is not serializable. Being shared lets
 * both server and client trees render it without restrictions.
 */
export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-4 px-6 py-14 text-center", className)}>
      <span className="relative flex size-14 items-center justify-center rounded-2xl border border-line bg-gradient-to-b from-surface-2 to-surface text-muted shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]">
        <span
          aria-hidden
          className="absolute inset-0 rounded-2xl bg-[radial-gradient(60%_60%_at_50%_0%,rgb(var(--accent)/0.14),transparent_70%)]"
        />
        <Icon aria-hidden className="relative size-6" />
      </span>
      <div className="max-w-sm">
        <p className="text-[0.9375rem] font-semibold tracking-[-0.01em] text-foreground">{title}</p>
        {description && <p className="mx-auto mt-1.5 text-[0.8125rem] leading-relaxed text-muted">{description}</p>}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
