"use client";

import { motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { LazyKpiSkylineScene } from "@/components/scene/lazy-scenes";
import { Tilt } from "@/components/ui/tilt";
import { SPRING, staggerDelay } from "@/lib/scene/motion";
import { sceneTier, type SceneCapability } from "@/lib/scene/tier";
import { cn } from "@/lib/utils";

export interface KpiSlab {
  label: string;
  value: number;
  href: string;
  /** Optional single-line footnote (e.g. "updated just now"). */
  hint?: string;
  /** Optional aria-label for screen readers. When provided, renders on the Link.
   *  Useful for conveying a metric breakdown without adding visual clutter.
   *  Example: "Open exceptions: 2 failed runs and 1 errored source". */
  ariaLabel?: string;
}

/* ---------------------------------------------------------------------------
   Slab row

   One card, one number, one unit. The label is a quiet uppercase eyebrow, the
   figure is the loudest thing on the page, and the whole card is a single link
   so the target is the full surface rather than the text.
--------------------------------------------------------------------------- */

export function KpiSlabRow({ slabs }: { slabs: KpiSlab[] }) {
  const reduced = useReducedMotion();
  const [cap, setCap] = useState<SceneCapability | null>(null);

  useEffect(() => {
    setCap(sceneTier());
  }, []);

  // Reduced-motion preference takes absolute precedence: if the OS has
  // reduced motion enabled, we treat the tier as "flat" regardless of any
  // stored override (forceTier, URL ?scene-tier, localStorage). This mirrors
  // the guarantee in computeSceneTier() and prevents decorative WebGL effects
  // when the user has requested reduced motion.
  const effectiveTier = reduced ? "flat" : (cap?.tier ?? "flat");
  const active = !!cap && effectiveTier !== "flat";
  const showCanvas = active && (!cap || cap.webgl) && slabs.some((s) => s.value > 0);

  const gridClass = "grid grid-cols-2 gap-3 lg:grid-cols-4";

  if (!active) {
    return (
      <ul className={gridClass}>
        {slabs.map((s) => (
          <li key={s.label} className="min-w-0">
            <KpiCard slab={s} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className={cn("relative", showCanvas && "min-h-[150px]")}>
      {showCanvas && cap && <LazyKpiSkylineScene slabs={slabs} cap={cap} />}
      <ul className={cn(gridClass, "relative")}>
        {slabs.map((s, i) => (
          <li key={s.label} className="min-w-0">
            <KpiCard slab={s} index={i} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function KpiCard({ slab, index = 0 }: { slab: KpiSlab; index?: number }) {
  const reduced = useReducedMotion();

  const body = (
    <Link
      href={slab.href}
      aria-label={slab.ariaLabel}
      className="group relative flex h-full flex-col justify-between overflow-hidden rounded-lg border border-line/80 bg-surface/90 p-4 shadow-card backdrop-blur-sm transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:p-5"
    >
      {/* A hairline of accent along the top edge — the only decoration. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/50 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
      />
      <span className="flex items-start justify-between gap-2">
        <span className="eyebrow">{slab.label}</span>
        <ArrowUpRight
          aria-hidden
          className="size-3.5 shrink-0 text-muted/40 transition-colors group-hover:text-accent-strong"
        />
      </span>
      <span className="mt-3 block text-[1.75rem] font-semibold leading-none tracking-[-0.035em] tabular-nums text-foreground sm:text-[2rem]">
        {slab.value.toLocaleString()}
      </span>
      {slab.hint && <span className="mt-1.5 block text-caption text-[--info-foreground]">{slab.hint}</span>}
    </Link>
  );

  if (reduced) return body;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: staggerDelay(index), type: "spring", ...SPRING.soft }}
      className="h-full"
    >
      {index % 2 === 0 ? <Tilt max={4} scale={1.01} glare={false}>{body}</Tilt> : body}
    </motion.div>
  );
}
