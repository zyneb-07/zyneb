"use client";

import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useEffect, useState } from "react";

import { LazyKpiSkylineScene } from "@/components/scene/lazy-scenes";
import { CHART_PALETTE } from "@/components/ui/theme";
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

  const containerClass = cn("relative", showCanvas && "min-h-[140px]");
  const gridClass = "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4";

  if (!active) {
    return (
      <ul className={gridClass}>
        {slabs.map((s) => (
          <li key={s.label} className="min-w-0">
            <Link
              href={s.href}
              aria-label={s.ariaLabel}
              className="card block px-4 py-4 transition-shadow hover:shadow-pop focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <span className="block text-sm font-medium text-foreground">{s.label}</span>
              <span className="mt-1.5 block text-h2 tabular-nums text-foreground">{s.value.toLocaleString()}</span>
              {s.hint && <span className="mt-1 block text-xs text-muted">{s.hint}</span>}
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className={containerClass}>
      {showCanvas && cap && <LazyKpiSkylineScene slabs={slabs} cap={cap} />}
      <ul className={cn(gridClass, "relative")}>
        {slabs.map((s, i) => (
          <KpiGlassCard key={s.label} slab={s} index={i} />
        ))}
      </ul>
    </div>
  );
}

function KpiGlassCard({ slab, index }: { slab: KpiSlab; index: number }) {
  const reduced = useReducedMotion();
  const accentGlow = CHART_PALETTE[index % CHART_PALETTE.length] ?? "#5AA8AA";

  const inner = (
    <>
      {/* top light edge */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent"
      />
      {/* accent bloom */}
      <span
        aria-hidden
        className="pointer-events-none absolute -right-6 -top-8 size-24 rounded-full opacity-15 blur-lg"
        style={{ backgroundColor: accentGlow }}
      />
      <span className="block text-sm font-medium text-foreground">{slab.label}</span>
      <span className="mt-1.5 block text-h2 tabular-nums text-foreground">{slab.value.toLocaleString()}</span>
      {slab.hint && <span className="mt-1 block text-xs text-muted">{slab.hint}</span>}
      {/* the number is always real text — 3D only mirrors it */}
    </>
  );

  const cardCls =
    "relative block min-w-0 overflow-hidden rounded-md border border-line bg-surface/70 px-4 py-4 shadow-card transition-[border-color,box-shadow] duration-300 hover:border-accent/50 hover:shadow-elevated";

  return (
    <li className="min-w-0">
      <motion.div
        initial={reduced ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduced ? { duration: 0 } : { delay: staggerDelay(index), type: "spring", ...SPRING.soft }}
        style={{ height: "100%" }}
      >
        <Tilt max={6} scale={1.02} glare className={cn(cardCls, "h-full")}>
          <Link
            href={slab.href}
            aria-label={slab.ariaLabel}
            className="flex h-full flex-col rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {inner}
          </Link>
        </Tilt>
      </motion.div>
    </li>
  );
}
