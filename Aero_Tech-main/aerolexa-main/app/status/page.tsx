"use client";

import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { PublicShell } from "@/components/layout/public-shell";
import { Badge, Card, CardContent, CardHeader, CardTitle, Skeleton } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";

type HealthStatus = "operational" | "degraded" | "partial_outage" | "major_outage" | "unknown";

interface ComponentStatus {
  id: string;
  name: string;
  status: HealthStatus;
  lastChecked: string;
  details?: string;
}

interface Incident {
  id: string;
  title: string;
  severity: "sev1" | "sev2" | "sev3" | "sev4";
  status: "identified" | "investigating" | "monitoring" | "resolved";
  startedAt: string;
  resolvedAt?: string;
}

interface StatusPayload {
  components: ComponentStatus[];
  incidents: Incident[];
  lastUpdated: string;
}

const STATUS_LABEL: Record<HealthStatus, string> = {
  operational: "Operational",
  degraded: "Degraded performance",
  partial_outage: "Partial outage",
  major_outage: "Major outage",
  unknown: "Unknown",
};

function statusVariant(status: HealthStatus): "success" | "warning" | "critical" | "outline" {
  if (status === "operational") return "success";
  if (status === "degraded" || status === "partial_outage") return "warning";
  if (status === "major_outage") return "critical";
  return "outline";
}

function formatTimestamp(value?: string) {
  if (!value) return "just now";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export default function StatusPage() {
  const [data, setData] = useState<StatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/status", { cache: "no-store" });
      if (!response.ok) throw new Error("The status service did not respond.");
      const payload = (await response.json()) as StatusPayload;
      if (!Array.isArray(payload.components)) throw new Error("The status service returned an unexpected payload.");
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The status service could not be reached.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const components = data?.components ?? [];
  const degraded = components.filter((component) => component.status !== "operational");
  const allOperational = components.length > 0 && degraded.length === 0;
  const activeIncidents = (data?.incidents ?? []).filter((incident) => incident.status !== "resolved");

  return (
    <PublicShell>
      <header className="mb-8 max-w-2xl">
        <p className="eyebrow mb-2">System status</p>
        <h1 className="text-h1 text-foreground">Service health</h1>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">
          Current health of the services Ledgerly depends on, reported by each service&apos;s own health check.
        </p>
      </header>

      {loading ? (
        <div aria-busy="true" aria-live="polite" className="space-y-4">
          <span className="sr-only">Loading service health</span>
          <Skeleton className="h-20" />
          <Skeleton className="h-64" />
        </div>
      ) : error ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3 py-8">
            <span className="flex size-10 items-center justify-center rounded-full bg-danger/10">
              <AlertTriangle aria-hidden className="size-5 text-danger-foreground" />
            </span>
            <div>
              <p className="text-[0.9375rem] font-semibold text-foreground">Status could not be loaded</p>
              <p className="mt-1 text-[0.8125rem] text-muted">{error}</p>
            </div>
            <Button variant="secondary" onClick={() => void load()} icon={<RefreshCw aria-hidden className="size-3.5" />}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          <Card
            className={
              allOperational
                ? "border-success/30 bg-success/[0.06]"
                : "border-warning/40 bg-warning/[0.06]"
            }
          >
            <CardContent className="flex flex-wrap items-center justify-between gap-3 py-5">
              <div className="flex items-center gap-3">
                <span
                  className={
                    allOperational
                      ? "flex size-10 items-center justify-center rounded-full bg-success/15 text-success-foreground"
                      : "flex size-10 items-center justify-center rounded-full bg-warning/15 text-warning-foreground"
                  }
                >
                  {allOperational ? (
                    <CheckCircle2 aria-hidden className="size-5" />
                  ) : (
                    <AlertTriangle aria-hidden className="size-5" />
                  )}
                </span>
                <div>
                  <p className="text-h3 text-foreground">
                    {allOperational ? "All systems operational" : `${degraded.length} component${degraded.length === 1 ? "" : "s"} degraded`}
                  </p>
                  <p className="text-caption text-muted">Last updated {formatTimestamp(data?.lastUpdated)}</p>
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => void load()} icon={<RefreshCw aria-hidden className="size-3.5" />}>
                Refresh
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Components</CardTitle>
              <span className="text-caption text-muted">{components.length} services</span>
            </CardHeader>
            <CardContent className="pt-1">
              <ul className="divide-y divide-line/70">
                {components.map((component) => (
                  <li key={component.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <p className="text-[0.8125rem] font-medium text-foreground">{component.name}</p>
                      {component.details ? (
                        <p className="text-caption text-muted">{component.details}</p>
                      ) : (
                        <p className="text-caption text-muted">Checked {formatTimestamp(component.lastChecked)}</p>
                      )}
                    </div>
                    <Badge variant={statusVariant(component.status)}>{STATUS_LABEL[component.status]}</Badge>
                  </li>
                ))}
                {components.length === 0 && (
                  <li className="py-4 text-[0.8125rem] text-muted">No components are reporting yet.</li>
                )}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Incidents</CardTitle>
              <span className="text-caption text-muted">
                {activeIncidents.length === 0 ? "No active incidents" : `${activeIncidents.length} active`}
              </span>
            </CardHeader>
            <CardContent className="pt-1">
              {activeIncidents.length === 0 ? (
                <p className="py-2 text-[0.8125rem] text-muted">
                  There are no active or recently resolved incidents affecting these services.
                </p>
              ) : (
                <ul className="divide-y divide-line/70">
                  {activeIncidents.map((incident) => (
                    <li key={incident.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div>
                        <p className="text-[0.8125rem] font-medium text-foreground">{incident.title}</p>
                        <p className="text-caption text-muted">
                          Started {formatTimestamp(incident.startedAt)}
                          {incident.resolvedAt ? ` · Resolved ${formatTimestamp(incident.resolvedAt)}` : ""}
                        </p>
                      </div>
                      <Badge variant={incident.severity === "sev1" ? "critical" : "warning"}>
                        {incident.status}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </PublicShell>
  );
}
