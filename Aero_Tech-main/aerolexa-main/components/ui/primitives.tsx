"use client";

import type { HTMLAttributes, ReactNode } from "react";

import { cn, readableTextOn } from "@/lib/utils";

/* Card — a convex panel in the DOM material system: lit from the upper left,
   shaded toward the lower right, with the ambient contact shadow that makes it
   sit on the page instead of float in front of it. The shading is layered over
   `.card`'s flat tokens, so every colour that carries text contrast is
   unchanged from the design system. */

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("card mat-panel", className)} {...rest} />;
}

export function CardHeader({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex items-start justify-between gap-3 px-5 pt-5", className)} {...rest} />;
}

export function CardTitle({ className, ...rest }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("text-[0.9375rem] font-semibold tracking-[-0.01em] text-foreground", className)} {...rest} />;
}

export function CardDescription({ className, ...rest }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("mt-1 text-[0.8125rem] leading-relaxed text-muted", className)} {...rest} />;
}

export function CardContent({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-5 py-5", className)} {...rest} />;
}

export function CardFooter({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex items-center gap-2 rounded-b-[9px] border-t border-line/70 px-5 py-3", className)}
      {...rest}
    />
  );
}

/**
 * Section heading — the recurring "title + one-line explanation + action" row
 * above a block of content. Keeping it here stops each page from inventing its
 * own size, spacing and alignment.
 */
export function SectionHeading({
  title,
  description,
  actions,
  eyebrow,
  id,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: string;
  id?: string;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 flex flex-wrap items-end justify-between gap-3", className)}>
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
        <h2 id={id} className="text-h3 text-foreground">
          {title}
        </h2>
        {description && <p className="mt-1 max-w-xl text-[0.8125rem] leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* Badge + severity colours (icon/text never colour-only). */

export type BadgeVariant = "default" | "accent" | "info" | "warning" | "critical" | "success" | "outline" | "amber";

/* Every tint is a theme utility (`bg-info/12`), never an arbitrary bracket
   value wrapping a raw channel token: `--info` holds a bare `r g b` triplet, so
   such a value compiles to `background-color: var(--info)/12`, which is not a
   colour and is silently dropped — the badge rendered with no tint at all. The
   theme utilities resolve `rgb(var(--info))` first and then mix the opacity, and
   every label colour is a token whose contrast is pinned in
   __tests__/unit/ui-materials.test.ts. Do not quote the old bracket class in
   comments: Tailwind scans this file as text and would re-emit it. */
const badgeVariants: Record<BadgeVariant, string> = {
  default: "bg-surface-2 text-neutral-foreground border border-line",
  accent: "bg-accent/12 text-accent-strong border border-accent/30",
  info: "bg-info/12 text-info-foreground border border-info/30",
  warning: "bg-warning/12 text-warning-foreground border border-warning/30",
  critical: "bg-danger/12 text-danger-foreground border border-danger/30",
  success: "bg-success/12 text-success-foreground border border-success/30",
  amber: "bg-amber/15 text-amber-foreground dark:text-amber border border-amber/40",
  outline: "border border-line text-muted",
};

export function Badge({
  variant = "default",
  className,
  ...rest
}: HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-[3px] text-[11px] font-medium leading-4 tracking-[0.01em] whitespace-nowrap",
        badgeVariants[variant],
        className,
      )}
      {...rest}
    />
  );
}

export function SeverityBadge({ severity, label }: { severity: "info" | "warning" | "critical"; label?: string }) {
  const map: Record<string, BadgeVariant> = { info: "info", warning: "warning", critical: "critical" };
  return <Badge variant={map[severity] ?? "default"}>{label ?? severity}</Badge>;
}

/* Icon tile — the small rounded square that anchors a card or list row. */
export function IconTile({
  children,
  className,
  tone = "accent",
}: {
  children: ReactNode;
  className?: string;
  tone?: "accent" | "neutral" | "amber" | "danger" | "success";
}) {
  const tones = {
    accent: "bg-accent/10 text-accent-strong ring-accent/20",
    neutral: "bg-surface-2 text-muted ring-line",
    amber: "bg-amber/10 text-amber-foreground dark:text-amber ring-amber/25",
    danger: "bg-danger/10 text-danger-foreground ring-danger/20",
    success: "bg-success/10 text-success-foreground ring-success/20",
  } as const;
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset [&_svg]:size-[18px]",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* Skeleton loader */
export function Skeleton({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden className={cn("skeleton", className)} {...rest} />;
}

/* Spinner */
export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-5 animate-spin rounded-full border-2 border-line border-t-accent", className)}
    />
  );
}

/* Avatar — initials with stable colour from the name */
export function Avatar({ name, size = 32, className }: { name: string; size?: number; className?: string }) {
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const palette = ["#218C83", "#7C5CFF", "#3D9BE9", "#E8637A", "#58B368", "#F08A5D"];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const bg = palette[h % palette.length] ?? "#218C83";
  return (
    <span
      aria-hidden
      style={{
        width: size,
        height: size,
        backgroundColor: bg,
        fontSize: size * 0.38,
        color: readableTextOn(bg),
      }}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold tracking-[-0.01em]",
        className,
      )}
    >
      {initials || "?"}
    </span>
  );
}

/* Linear progress */
export function Progress({ value, className }: { value: number; className?: string }) {
  const pct = Math.min(100, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-surface-3", className)}
    >
      <div
        className="h-full rounded-full bg-gradient-to-r from-accent-strong to-accent transition-[width] duration-500 ease-out"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/* Brand logo mark */
export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        aria-hidden
        className="relative flex size-8 items-center justify-center overflow-hidden rounded-[9px] bg-gradient-to-br from-[#218C83] via-[#1B7A74] to-[#0E5F5B] shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_2px_8px_-2px_rgb(0_0_0/0.5)] ring-1 ring-white/10"
      >
        <svg width="17" height="17" viewBox="0 0 16 16" fill="none" aria-hidden>
          <path d="M2.4 13V9.2" stroke="#7FE3D8" strokeWidth="1.9" strokeLinecap="round" />
          <path d="M6.1 13V4.6" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" />
          <path d="M9.8 13V7.1" stroke="#B8F1EA" strokeWidth="1.9" strokeLinecap="round" />
          <path d="M13.5 13V2.6" stroke="#FFC400" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      </span>
      {!compact && (
        <span className="text-[1.0625rem] font-semibold tracking-[-0.025em] text-foreground">
          Ledgerly
        </span>
      )}
    </span>
  );
}

export function BrandLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("eyebrow", className)}>{children}</p>;
}
