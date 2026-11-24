import { AlertTriangle, BadgeCheck, FlaskConical, Lock } from "lucide-react";

import { Badge, type BadgeVariant } from "@/components/ui/primitives";
import { CAPABILITY_LABELS, type CapabilityMeta } from "@/lib/compliance/capability";
import { cn } from "@/lib/utils";

const variantByStatus: Record<CapabilityMeta["status"], BadgeVariant> = {
  live: "success",
  beta: "info",
  simulation: "warning",
  internal: "default",
};

const IconByStatus = {
  live: BadgeCheck,
  beta: BadgeCheck,
  simulation: FlaskConical,
  internal: Lock,
} as const;

export function CapabilityBadge({
  capability,
  className,
}: {
  capability: CapabilityMeta;
  className?: string;
}) {
  const Icon = IconByStatus[capability.status];
  const label = CAPABILITY_LABELS[capability.status];
  return (
    <Badge
      variant={variantByStatus[capability.status]}
      className={cn("gap-1", className)}
      aria-label={`${label}: ${capability.reason}`}
      title={capability.reason}
    >
      <Icon aria-hidden className="size-3" />
      <span>{label}</span>
      {capability.simulated && <span className="font-normal">· simulated</span>}
    </Badge>
  );
}

/**
 * Shown wherever a simulated compliance result is rendered. It is deliberately
 * not dismissible and uses a text label, so it still works without colour and
 * is announced by screen readers.
 */
export function CapabilityNotice({
  capability,
  className,
}: {
  capability: CapabilityMeta;
  className?: string;
}) {
  if (!capability.simulated) return null;
  return (
    <div
      role="alert"
      className={cn(
        "flex gap-2 rounded-md border border-[#F08A5D]/50 bg-[#F08A5D]/10 px-3 py-2 text-sm text-[#8A3F12] dark:text-[#F5A878]",
        className,
      )}
    >
      <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div>
        <p className="font-medium">Simulation — this is not a portal receipt.</p>
        <p className="mt-0.5 text-caption">{capability.reason}</p>
        <p className="mt-1 text-caption">
          Reference kind: <code>{capability.referenceKind}</code>. Do not present this as a GSTN-issued or
          government-issued acknowledgement.
        </p>
      </div>
    </div>
  );
}
