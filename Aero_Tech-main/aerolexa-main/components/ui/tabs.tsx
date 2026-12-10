"use client";

import { useId, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export interface TabItem {
  key: string;
  label: ReactNode;
  count?: number;
}

/**
 * Segmented tabs. A single inset track with a raised active pill reads as one
 * control instead of a row of underlined links, which keeps dense screens calm.
 * Arrow-key navigation and the tab/tabpanel wiring are unchanged.
 */
export function Tabs({
  items,
  active,
  onChange,
  children,
  className,
}: {
  items: TabItem[];
  active: string;
  onChange: (key: string) => void;
  children?: ReactNode;
  className?: string;
}) {
  const baseId = useId();
  return (
    <div className={className}>
      <div
        role="tablist"
        aria-label="Sections"
        className="thin-scroll -mx-1 mb-4 flex items-center gap-1 overflow-x-auto rounded-lg border border-line/80 bg-surface-2/60 p-1"
      >
        {items.map((item) => {
          const selected = item.key === active;
          return (
            <button
              key={item.key}
              role="tab"
              id={`${baseId}-tab-${item.key}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${item.key}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(item.key)}
              onKeyDown={(e) => {
                const idx = items.findIndex((i) => i.key === item.key);
                let next: number | null = null;
                if (e.key === "ArrowRight") next = (idx + 1) % items.length;
                if (e.key === "ArrowLeft") next = (idx - 1 + items.length) % items.length;
                if (next !== null) {
                  e.preventDefault();
                  onChange(items[next]!.key);
                }
              }}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-[0.8125rem] font-medium transition-[background-color,color,box-shadow] duration-150",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
                selected
                  ? "bg-surface text-foreground shadow-sm ring-1 ring-line/80"
                  : "text-muted hover:bg-surface/60 hover:text-foreground",
              )}
            >
              {item.label}
              {typeof item.count === "number" && (
                <span
                  className={cn(
                    "rounded px-1.5 py-px text-[11px] tabular-nums",
                    selected ? "bg-accent/12 text-accent-strong" : "bg-surface-3/70 text-muted",
                  )}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`${baseId}-panel-${active}`} aria-labelledby={`${baseId}-tab-${active}`}>
        {children}
      </div>
    </div>
  );
}
