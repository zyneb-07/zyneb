import { Shield, Plus } from "lucide-react";

import { ArtifactGrid } from "@/components/layout/artifact-grid";
import { PageHeader } from "@/components/layout/page-header";
import { ButtonLink } from "@/components/ui/button";
import { requirePageAuth } from "@/lib/auth/guard";
import { withTenantDb } from "@/lib/server/tenant-db";

export const metadata = { title: "Reports" };

// Skip link for keyboard navigation (WCAG 2.1 AA requirement)
const skipLinkStyle = {
  position: "absolute",
  top: -1000,
  left: -1000,
  width: 1,
  height: 1,
  overflow: "hidden",
};

/** Visible skip link when focused */
function SkipLink({ children }: { children: React.ReactNode }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const handler = () => setVisible(true);
    document.addEventListener("focusin", handler);
    return () => {
      document.removeEventListener("focusin", handler);
    };
  }, []);
  return (
    <a
      href="#main-content"
      style={{ ...skipLinkStyle }}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
      className="skip-link"
    >
      {visible ? children : <span className="sr-only">Skip to main content</span>}
    </a>
  );
}

export default async function ReportsPage() {
  const ctx = await requirePageAuth();
  const reports = await withTenantDb(ctx, (db) =>
    db.report.findMany({
      where: { workspaceId: ctx.workspace.id },
      orderBy: { updatedAt: "desc" },
      include: { project: { select: { name: true } } },
      take: 200,
    }),
  );

  return (
    <div>
      <SkipLink>Skip to main content</SkipLink>
      <PageHeader
        title="Reports"
        description="Board-ready reports built from your analyses — export as printable HTML (PDF via your browser's print dialog) or schedule automated runs."
        actions={
          <ButtonLink href="/reports/new" icon={<Plus aria-hidden className="size-4" />}>
            New report
          </ButtonLink>
        }
      />
      <section id="main-content">
        <ArtifactGrid
          icon={Shield}
          emptyTitle="No reports yet"
          emptyDescription="Create your first report — it pre-fills from your dataset profile, analyses and insights, and exports as a professional printable document."
          createHref="/reports/new"
          createLabel="New report"
          items={reports.map((r) => ({
            id: r.id,
            title: r.title,
            sub: r.project?.name,
            href: `/reports/${r.id}`,
            updatedAt: r.updatedAt,
          }))}
        />
      </div>
    </div>
  );
}
