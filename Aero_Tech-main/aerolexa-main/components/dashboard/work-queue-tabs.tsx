"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge } from "@/components/ui/primitives";
import { Tabs } from "@/components/ui/tabs";
import type { CockpitItem } from "@/lib/server/firm-cockpit";
import { cn } from "@/lib/utils";

interface WorkQueueTabsProps {
  items: CockpitItem[];
}

const CATEGORIES = [
  { key: "all", label: "All", filter: () => true },
  { key: "filings", label: "Filings", filter: (i: CockpitItem) => i.kind === "filing" },
  { key: "deliverables", label: "Deliverables", filter: (i: CockpitItem) => i.kind === "deliverable" },
  { key: "invoices", label: "Invoices", filter: (i: CockpitItem) => i.kind === "invoice" },
  { key: "document-requests", label: "Documents", filter: (i: CockpitItem) => i.kind === "document-request" },
  { key: "gst", label: "GST", filter: (i: CockpitItem) => i.kind === "gst" },
] as const;

function severityVariant(severity: string) {
  return severity === "critical" ? "critical" : severity === "warning" ? "warning" : "info";
}

function severityDot(severity: string) {
  return severity === "critical" ? "bg-danger" : severity === "warning" ? "bg-warning" : "bg-info";
}

function severityLabel(severity: string) {
  return severity === "critical" ? "Overdue" : severity === "warning" ? "Due soon" : "Scheduled";
}

function WorkItemLink({ item }: { item: CockpitItem }) {
  return (
    <Link
      href={item.href}
      className="group flex items-center gap-3 rounded-lg border border-transparent px-3 py-2.5 transition-colors hover:border-line/70 hover:bg-surface-2/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", severityDot(item.severity))} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[0.8125rem] font-medium text-foreground" title={item.title}>
            {item.title}
          </span>
        </span>
        <span className="mt-0.5 block truncate text-caption text-muted" title={item.detail}>
          {item.detail}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2.5">
        {item.dueDate && (
          <span className="hidden text-caption tabular-nums text-muted sm:inline">
            Due {new Date(item.dueDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
          </span>
        )}
        <Badge variant={severityVariant(item.severity)}>{severityLabel(item.severity)}</Badge>
        <ChevronRight
          aria-hidden
          className="size-3.5 text-muted/30 transition-colors group-hover:text-muted"
        />
      </span>
    </Link>
  );
}

function WorkItemList({ items }: { items: CockpitItem[] }) {
  if (items.length === 0) {
    return <p className="px-3 py-6 text-center text-[0.8125rem] text-muted">Nothing in this category.</p>;
  }
  return (
    <ul className="divide-y divide-line/50">
      {items.map((item) => (
        <li key={item.id}>
          <WorkItemLink item={item} />
        </li>
      ))}
    </ul>
  );
}

export function WorkQueueTabs({ items }: WorkQueueTabsProps) {
  const [activeKey, setActiveKey] = useState("all");

  const tabItems = CATEGORIES.map((cat) => ({
    key: cat.key,
    label: cat.label,
    count: cat.key === "all" ? items.length : items.filter(cat.filter).length,
  })).filter((tab) => tab.key === "all" || tab.count > 0);

  const activeFilter = CATEGORIES.find((c) => c.key === activeKey)?.filter ?? (() => true);
  const filteredItems = items.filter(activeFilter);

  return (
    <div>
      {/* Desktop tabs — hidden on mobile */}
      <div className="hidden md:block">
        <Tabs items={tabItems} active={activeKey} onChange={(key) => setActiveKey(key)}>
          <WorkItemList items={filteredItems} />
        </Tabs>
      </div>

      {/* Mobile accordion — visible on small screens */}
      <div className="space-y-2 md:hidden">
        {CATEGORIES.map((cat) => {
          const catItems = items.filter(cat.filter);
          return (
            <details key={cat.key} className="group rounded-lg border border-line/70 bg-surface" open={cat.key === "all"}>
              <summary className="flex cursor-pointer list-none items-center justify-between px-3.5 py-3 text-[0.8125rem] font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
                <span>{cat.label}</span>
                <span className="flex items-center gap-2">
                  <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] tabular-nums text-muted">
                    {catItems.length}
                  </span>
                  <ChevronRight
                    aria-hidden
                    className="size-4 text-muted transition-transform group-open:rotate-90"
                  />
                </span>
              </summary>
              <div className="border-t border-line/60 px-1.5 py-1.5">
                <WorkItemList items={catItems} />
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
