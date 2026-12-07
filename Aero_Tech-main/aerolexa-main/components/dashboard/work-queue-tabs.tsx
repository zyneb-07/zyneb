"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/primitives";
import { Tabs } from "@/components/ui/tabs";
import type { CockpitItem } from "@/lib/server/firm-cockpit";

interface WorkQueueTabsProps {
  items: CockpitItem[];
}

const CATEGORIES = [
  { key: "filings", label: "Filings", filter: (i: CockpitItem) => i.kind === "filing" },
  { key: "deliverables", label: "Deliverables", filter: (i: CockpitItem) => i.kind === "deliverable" },
  { key: "invoices", label: "Invoices", filter: (i: CockpitItem) => i.kind === "invoice" },
  { key: "document-requests", label: "Document requests", filter: (i: CockpitItem) => i.kind === "document-request" },
  { key: "gst", label: "GST", filter: (i: CockpitItem) => i.kind === "gst" },
  { key: "all", label: "All", filter: () => true },
] as const;

function severityVariant(severity: string) {
  return severity === "critical" ? "critical" : severity === "warning" ? "warning" : "info";
}

function WorkItemList({ items }: { items: CockpitItem[] }) {
  if (items.length === 0) {
    return (
      <p className="text-caption text-muted py-4">
        No items in this category.
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.id}>
          <Link
            href={item.href}
            className="card flex items-start justify-between gap-3 px-3 py-2.5 transition-shadow hover:shadow-pop"
          >
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-foreground" title={item.title}>
                {item.title}
              </span>
              <span className="block truncate text-caption text-muted" title={item.detail}>
                {item.detail}
              </span>
              {item.dueDate && (
                <span className="block text-caption text-muted">
                  Due: {item.dueDate}
                </span>
              )}
            </span>
            <Badge variant={severityVariant(item.severity)} className="shrink-0">
              {item.severity === "critical" ? "Critical" : item.severity === "warning" ? "Warning" : "Info"}
            </Badge>
          </Link>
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
  }));

  const filteredItems = CATEGORIES.find((c) => c.key === activeKey)?.filter
    ? items.filter(CATEGORIES.find((c) => c.key === activeKey)!.filter)
    : items;

  return (
    <div>
      {/* Desktop tabs — hidden on mobile */}
      <div className="hidden md:block">
        <Tabs
          items={tabItems}
          active={activeKey}
          onChange={key => setActiveKey(key)}
        >
          <WorkItemList items={filteredItems} />
        </Tabs>
      </div>

      {/* Mobile accordion — visible on small screens */}
      <div className="md:hidden space-y-2">
        {CATEGORIES.map((cat) => {
          const catItems = items.filter(cat.filter);
          const [expanded, setExpanded] = useState(false);
          return (
            <details
              key={cat.key}
              className="card"
              open={expanded}
              onToggle={() => setExpanded(!expanded)}
            >
              <summary className="flex cursor-pointer items-center justify-between px-3 py-2.5 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                <span>{cat.label}</span>
                <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-caption tabular-nums text-muted">
                  {catItems.length}
                </span>
              </summary>
              <div className="px-3 pb-3 pt-1">
                <WorkItemList items={catItems} />
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}