import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Badge } from "@/components/ui/primitives";
import { Table, TableBody, TableCell, TableHeader, TableRow, Th } from "@/components/ui/table";
import { requirePageAuth } from "@/lib/auth/guard";
import { getFeatureRegistry } from "@/lib/features/generated";
import { FEATURE_STATUSES, type FeatureStatus } from "@/lib/features/types";

export const metadata = { title: "Feature Registry" };

const statusVariant: Record<FeatureStatus, "success" | "info" | "warning" | "critical" | "default" | "outline"> = {
  live: "success",
  beta: "info",
  simulation: "warning",
  internal: "default",
  stub: "critical",
  deprecated: "outline",
};

export default async function FeatureRegistryPage() {
  await requirePageAuth();
  const registry = getFeatureRegistry();
  const features = [...registry.features].sort(
    (a, b) => a.domain.localeCompare(b.domain) || a.name.localeCompare(b.name),
  );

  return (
    <div>
      <PageHeader
        title="Feature Registry"
        description="Read-only implementation truth for every shipped surface. Status is evidence-backed; simulation and internal outputs are labelled rather than sold as certified."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <CardTitle>{registry.summary.mapped.toLocaleString()}</CardTitle>
            <CardDescription>mapped surfaces</CardDescription>
          </CardHeader>
          <CardContent className="pt-0 text-caption text-muted">
            {registry.summary.pages} pages · {registry.summary.routes} API routes
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{registry.summary.features.toLocaleString()}</CardTitle>
            <CardDescription>registry entries</CardDescription>
          </CardHeader>
          <CardContent className="pt-0 text-caption text-muted">
            {registry.summary.unmapped} unmapped · {registry.summary.excluded} excluded
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{(registry.summary.byStatus.live ?? 0) + (registry.summary.byStatus.beta ?? 0)}</CardTitle>
            <CardDescription>live or beta</CardDescription>
          </CardHeader>
          <CardContent className="pt-0 text-caption text-muted">
            {(registry.summary.byStatus.simulation ?? 0)} simulation · {(registry.summary.byStatus.stub ?? 0)} stub
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Generated</CardTitle>
            <CardDescription>{registry.generatedAt.slice(0, 10)}</CardDescription>
          </CardHeader>
          <CardContent className="pt-0 text-caption text-muted">
            Deterministic artifact · schema v{registry.schemaVersion}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {FEATURE_STATUSES.map((status) => (
          <Badge key={status} variant={statusVariant[status]}>
            {status}: {registry.summary.byStatus[status]}
          </Badge>
        ))}
      </div>

      <div className="mt-6">
        <Table>
          <TableHeader>
            <tr>
              <Th>Feature</Th>
              <Th>Domain</Th>
              <Th>Surface</Th>
              <Th>Status</Th>
              <Th>Owner</Th>
              <Th>Evidence</Th>
            </tr>
          </TableHeader>
          <TableBody>
            {features.map((feature) => (
              <TableRow key={feature.id}>
                <TableCell>
                  <span className="font-medium text-foreground">{feature.name}</span>
                  <span className="block font-mono text-[11px] text-muted">{feature.id}</span>
                </TableCell>
                <TableCell>{feature.domain}</TableCell>
                <TableCell>
                  <span className="font-mono text-[11px]">{feature.path}</span>
                  <span className="block text-muted">{feature.surface}</span>
                </TableCell>
                <TableCell>
                  <Badge variant={statusVariant[feature.status]}>{feature.status}</Badge>
                </TableCell>
                <TableCell>{feature.owner}</TableCell>
                <TableCell>
                  <span className="block max-w-[22rem] truncate text-muted" title={JSON.stringify(feature.evidence)}>
                    {[feature.evidence.test, feature.evidence.route, feature.evidence.ui, feature.evidence.docs]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <p className="mt-6 text-caption text-muted">
        Generated from <code>{registry.source}</code>. Run <code>npm run features:generate</code> after changing a
        route, page or registry entry; <code>npm run features:check</code> is the CI gate.
      </p>
    </div>
  );
}
