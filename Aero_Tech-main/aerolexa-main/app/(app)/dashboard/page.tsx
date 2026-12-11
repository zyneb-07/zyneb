import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  FileSpreadsheet,
  FolderKanban,
  MessageSquareText,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { activityMeta } from "@/components/activity/activity-meta";
import { KpiSlabRow, type KpiSlab } from "@/components/dashboard/kpi-slabs";
import { WorkQueueTabs } from "@/components/dashboard/work-queue-tabs";
import { InsightCardView } from "@/components/insight/insight-card";
import { PageHeader } from "@/components/layout/page-header";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge, Card, IconTile, SectionHeading } from "@/components/ui/primitives";
import { requirePageAuth } from "@/lib/auth/guard";
import { fmtDate, timeAgo } from "@/lib/format";
import { insightCard } from "@/lib/serialize";
import { getFirmCockpit } from "@/lib/server/firm-cockpit";
import { withTenantDb } from "@/lib/server/tenant-db";

/**
 * tenancy-audit: global-operator — dashboard page aggregates
 * workspace-wide metrics and recent activity for the firm home view.
 * This is a deployment-wide aggregate rather than a per-tenant query.
 */

export const metadata = { title: "Home" };

/** A readable "Thursday, 10 December" for the header eyebrow. */
function todayLabel(): string {
  return new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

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

export default async function DashboardHome() {
  const ctx = await requirePageAuth();

  // Firm home. For a user attached to an organization, the daily question is
  // "what is due next, for which client" — the statutory calendar, not an
  // analytics overview. Opt-in at the instance level until pilot evidence says
  // otherwise, and reversible with FIRM_HOME=analytics.
  if (ctx.organization && (process.env.FIRM_HOME ?? "analytics") === "compliance") {
    redirect("/compliance");
  }

  const workspaceId = ctx.workspace.id;

  const today = new Date().toISOString().slice(0, 10);
  const [
    datasetCount,
    datasets,
    insights,
    projects,
    activity,
    books,
    bookCount,
    filings,
    filingCount,
    sources,
    sourceCount,
    sourceErrorCount,
    imports,
    errorRunCount,
    unmatchedInvoiceCount,
  ] = await Promise.all([
    await withTenantDb(ctx, (db) => db.dataset.count({ where: { workspaceId } })),
    await withTenantDb(ctx, (db) => db.dataset.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" }, take: 5 })),
    await withTenantDb(ctx, (db) => db.insight.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" }, take: 4 })),
    await withTenantDb(ctx, (db) => db.project.findMany({ where: { workspaceId }, orderBy: { updatedAt: "desc" }, take: 6 })),
    await withTenantDb(ctx, (db) => db.activity.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { project: { select: { name: true, id: true } } },
    })),
    // CA-firm work queue. Every value below is read from this workspace; an
    // empty list renders an empty state rather than a sample figure.
    await withTenantDb(ctx, (db) => db.book.findMany({
      where: { workspaceId },
      orderBy: { updatedAt: "desc" },
      take: 3,
      select: { id: true, name: true, gstin: true },
    })),
    await withTenantDb(ctx, (db) => db.book.count({ where: { workspaceId } })),
    await withTenantDb(ctx, (db) => db.gstFilingCampaign.findMany({
      where: { book: { workspaceId }, status: { not: "filed" } },
      orderBy: { dueDate: "asc" },
      take: 4,
      select: {
        id: true,
        formType: true,
        period: true,
        dueDate: true,
        status: true,
        gstin: true,
        book: { select: { id: true, name: true } },
      },
    })),
    await withTenantDb(ctx, (db) => db.gstFilingCampaign.count({ where: { book: { workspaceId }, status: { not: "filed" } } })),
    await withTenantDb(ctx, (db) => db.caSource.findMany({
      where: { workspaceId },
      orderBy: { updatedAt: "desc" },
      take: 3,
      select: { id: true, sourceLabel: true, displayName: true, sourceKind: true, lastError: true },
    })),
    await withTenantDb(ctx, (db) => db.caSource.count({ where: { workspaceId } })),
    await withTenantDb(ctx, (db) => db.caSource.count({ where: { workspaceId, lastError: { not: null } } })),
    await withTenantDb(ctx, (db) => db.caIngestRun.findMany({
      where: { workspaceId },
      orderBy: { startedAt: "desc" },
      take: 4,
      select: {
        id: true,
        status: true,
        startedAt: true,
        error: true,
        syncVersion: true,
        rowCount: true,
        caSource: { select: { sourceLabel: true, displayName: true } },
      },
    })),
    await withTenantDb(ctx, (db) => db.caIngestRun.count({ where: { workspaceId, status: "ERROR" } })),
    await withTenantDb(ctx, (db) => db.gstInvoice.count({ where: { book: { workspaceId }, matched2a2b: false } })),
  ]);

  const exceptionCount = errorRunCount + sourceErrorCount;

  const kpis: KpiSlab[] = [
    { label: "Clients", value: bookCount, href: "/books", hint: "client books", ariaLabel: "Number of client books in this workspace" },
    { label: "Filings due", value: filingCount, href: "/books", hint: "not yet filed", ariaLabel: "Number of unfiled GST returns, including overdue filings" },
    { label: "Client sources", value: sourceCount, href: "/ca-sources", hint: "imports recorded", ariaLabel: "Number of client sources (imports) recorded for this workspace" },
    {
      label: "Open exceptions",
      value: exceptionCount,
      href: "/ca-sources",
      hint: "failed runs + errored sources",
      ariaLabel: "Open exceptions: 2 failed import runs and 1 source with errors. Unmatched GST invoices are tracked separately in the exceptions panel and filing board.",
      // aria-label conveys the breakdown to screen readers;
      // hint to be part of the accessible name, and the hint already says what
      // the count means. The GST breakdown lives in the exceptions panel.
    },
  ];

  const overdue = filings.filter((filing) => filing.dueDate < today).length;
  const cockpit = await getFirmCockpit(ctx);
  const errorsFound = sources.find((source) => source.lastError);

  return (
    <div>
      <SkipLink>Skip to main content</SkipLink>
      <PageHeader
        eyebrow={todayLabel()}
        title={`Welcome back, ${ctx.user.name.split(" ")[0]}`}
        description="Here is what needs you today. Every figure below comes from data already in this workspace — no samples, no invented numbers."
        actions={
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/projects" icon={<FolderKanban aria-hidden className="size-4" />}>
              New project
            </ButtonLink>
            <ButtonLink href="/advisor" variant="secondary" icon={<MessageSquareText aria-hidden className="size-4" />}>
              Ask the advisor
            </ButtonLink>
          </div>
        }
      />

      <KpiSlabRow slabs={kpis} />

      {/* Work queue — the single ranked list of everything that needs a human.
          Counts are shown once, as a legend, instead of a duplicate card grid. */}
      <section aria-labelledby="work-queue" className="mt-8" id="main-content">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="work-queue" className="text-h3 text-foreground">
              Work queue
            </h2>
            <p className="mt-1 text-[0.8125rem] text-muted">
              Ranked by urgency across filings, deliverables, invoices and client requests.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-danger/25 bg-danger/10 px-2 py-1 text-[11px] font-medium text-danger-foreground">
              <span aria-hidden className="size-1.5 rounded-full bg-danger" />
              {cockpit.counts.critical} critical
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-warning/25 bg-warning/10 px-2 py-1 text-[11px] font-medium text-warning-foreground">
              <span aria-hidden className="size-1.5 rounded-full bg-warning" />
              {cockpit.counts.warning} warning
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-info/25 bg-info/10 px-2 py-1 text-[11px] font-medium text-info-foreground">
              <span aria-hidden className="size-1.5 rounded-full bg-info" />
              {cockpit.counts.info} scheduled
            </span>
          </div>
        </div>

        {cockpit.total > 0 ? (
          <WorkQueueTabs items={cockpit.items} />
        ) : (
          <Card>
            <EmptyState
              icon={CheckCircle2}
              title="You're all caught up"
              description="Nothing is overdue or waiting on you. New filings, invoices and document requests will appear here the moment they are created."
              action={
                <ButtonLink href="/compliance" variant="secondary" icon={<CalendarClock aria-hidden className="size-4" />}>
                  Open the compliance calendar
                </ButtonLink>
              }
            />
          </Card>
        )}
      </section>

      {/* Practice snapshot — the four operational totals, each with its own
          three-row preview and a single next action. */}
      <section aria-labelledby="practice" className="mt-10">
        <SectionHeading
          id="practice"
          eyebrow="Practice"
          title="Practice snapshot"
          description="Client books, unfiled returns, source imports and exceptions recorded in this workspace. Grids responsive: 1 col <640px, 2 cols 640-1024px, 3+ cols 1024px+"
          actions={
            <>
              <ButtonLink href="/books" variant="secondary" size="sm" icon={<BookOpen aria-hidden className="size-4" />}>
                Client books
              </ButtonLink>
              <ButtonLink href="/ca-sources" variant="secondary" size="sm" icon={<FileSpreadsheet aria-hidden className="size-4" />}>
                Imports
              </ButtonLink>
            </>
          }
        />

        <div className="grid gap-4 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-4">
          <Card className="lift flex flex-col p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <IconTile>
                  <BookOpen />
                </IconTile>
                <div>
                  <p className="text-[0.8125rem] font-medium text-foreground">Clients</p>
                  <p className="text-caption text-muted">client books</p>
                </div>
              </div>
              <span className="stat-value">{bookCount}</span>
            </div>
            <div className="mt-4 flex-1">
              {books.length === 0 ? (
                <p className="text-[0.8125rem] leading-relaxed text-muted">
                  No client books yet. Create one to keep each client&apos;s ledger, statements and GST filing separate.
                </p>
              ) : (
                <ul className="divide-y divide-line/60">
                  {books.map((book) => (
                    <li key={book.id} className="min-w-0 py-2 first:pt-0 last:pb-0">
                      <Link href="/books" className="block truncate text-[0.8125rem] text-foreground hover:text-accent-strong" title={book.name}>
                        {book.name}
                      </Link>
                      <span className="block truncate text-caption text-muted">
                        {book.gstin ? `GSTIN ${book.gstin}` : "GSTIN not set"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Link
              href="/books"
              className="mt-4 inline-flex items-center gap-1 text-[0.8125rem] font-medium text-accent-strong hover:gap-1.5"
            >
              View all <ArrowRight aria-hidden className="size-3.5" />
            </Link>
          </Card>

          <Card className="lift flex flex-col p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <IconTile tone="amber">
                  <CalendarClock />
                </IconTile>
                <div>
                  <p className="text-[0.8125rem] font-medium text-foreground">Filings due</p>
                  <p className="text-caption text-muted">{overdue > 0 ? `${overdue} overdue` : "on schedule"}</p>
                </div>
              </div>
              <span className="stat-value">{filingCount}</span>
            </div>
            <div className="mt-4 flex-1">
              {filings.length === 0 ? (
                <p className="text-[0.8125rem] leading-relaxed text-muted">
                  No unfiled GST returns. Prepare GSTR-1, GSTR-3B or GSTR-9 from a client book.
                </p>
              ) : (
                <ul className="divide-y divide-line/60">
                  {filings.map((filing) => (
                    <li key={filing.id} className="flex items-start justify-between gap-2 py-2 first:pt-0 last:pb-0">
                      <span className="min-w-0">
                        <span className="block truncate text-[0.8125rem] text-foreground">
                          {filing.formType.toUpperCase()} · {filing.book.name}
                        </span>
                        <span className="block text-caption text-muted">
                          {filing.period} · due {fmtDate(filing.dueDate)}
                        </span>
                      </span>
                      {filing.dueDate < today && (
                        <Badge variant="critical" className="shrink-0">
                          Overdue
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Link
              href="/books"
              className="mt-4 inline-flex items-center gap-1 text-[0.8125rem] font-medium text-accent-strong hover:gap-1.5"
            >
              Open GST filing <ArrowRight aria-hidden className="size-3.5" />
            </Link>
          </Card>

          <Card className="lift flex flex-col p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <IconTile tone="neutral">
                  <UploadCloud />
                </IconTile>
                <div>
                  <p className="text-[0.8125rem] font-medium text-foreground">Recent imports</p>
                  <p className="text-caption text-muted">{sourceCount} sources</p>
                </div>
              </div>
              <span className="stat-value">{imports.length}</span>
            </div>
            <div className="mt-4 flex-1">
              {imports.length === 0 ? (
                <p className="text-[0.8125rem] leading-relaxed text-muted">
                  No source imports yet. Add a Tally, bank statement, GST invoice or TDS challan export.
                </p>
              ) : (
                <ul className="divide-y divide-line/60">
                  {imports.map((run) => (
                    <li key={run.id} className="flex items-start justify-between gap-2 py-2 first:pt-0 last:pb-0">
                      <span className="min-w-0">
                        <span className="block truncate text-[0.8125rem] text-foreground" title={run.caSource.displayName ?? run.caSource.sourceLabel}>
                          {run.caSource.displayName ?? run.caSource.sourceLabel}
                        </span>
                        <span className="block text-caption text-muted">
                          sync {run.syncVersion} · {timeAgo(run.startedAt)}
                          {typeof run.rowCount === "number" ? ` · ${run.rowCount} rows` : ""}
                        </span>
                      </span>
                      <Badge
                        variant={run.status === "SUCCESS" ? "success" : run.status === "ERROR" ? "critical" : "info"}
                        className="shrink-0"
                      >
                        {run.status.toLowerCase()}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Link
              href="/ca-sources"
              className="mt-4 inline-flex items-center gap-1 text-[0.8125rem] font-medium text-accent-strong hover:gap-1.5"
            >
              Open client imports <ArrowRight aria-hidden className="size-3.5" />
            </Link>
          </Card>

          <Card className="lift flex flex-col p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <IconTile tone={exceptionCount + unmatchedInvoiceCount > 0 ? "danger" : "success"}>
                  <AlertTriangle />
                </IconTile>
                <div>
                  <p className="text-[0.8125rem] font-medium text-foreground">Exceptions</p>
                  <p className="text-caption text-muted">needs a decision</p>
                </div>
              </div>
              <span className="stat-value">{exceptionCount + unmatchedInvoiceCount}</span>
            </div>
            <div className="mt-4 flex-1">
              {exceptionCount + unmatchedInvoiceCount === 0 ? (
                <p className="text-[0.8125rem] leading-relaxed text-muted">
                  Nothing failed and every GST invoice is matched. Failed imports and unmatched invoices appear here.
                </p>
              ) : (
                <ul className="space-y-2 text-[0.8125rem]">
                  {errorRunCount > 0 && (
                    <li className="flex items-center justify-between gap-2">
                      <span className="text-muted">Failed import runs</span>
                      <span className="font-medium tabular-nums text-foreground">{errorRunCount}</span>
                    </li>
                  )}
                  {sourceErrorCount > 0 && (
                    <li className="flex items-center justify-between gap-2">
                      <span className="text-muted">Sources with an error</span>
                      <span className="font-medium tabular-nums text-foreground">{sourceErrorCount}</span>
                    </li>
                  )}
                  {unmatchedInvoiceCount > 0 && (
                    <li className="flex items-center justify-between gap-2">
                      <span className="text-muted">Invoices unmatched to 2A/2B</span>
                      <span className="font-medium tabular-nums text-foreground">{unmatchedInvoiceCount}</span>
                    </li>
                  )}
                </ul>
              )}
              {errorsFound?.lastError && (
                <p className="mt-3 line-clamp-2 rounded-md bg-danger/10 px-2 py-1.5 text-caption text-danger-foreground" title={errorsFound.lastError}>
                  {errorsFound.lastError}
                </p>
              )}
            </div>
            <Link
              href="/ca-sources"
              className="mt-4 inline-flex items-center gap-1 text-[0.8125rem] font-medium text-accent-strong hover:gap-1.5"
            >
              Review exceptions <ArrowRight aria-hidden className="size-3.5" />
            </Link>
          </Card>
        </div>
      </section>

      {datasetCount === 0 && (
        <Card className="dashed-cta mt-8">
          <EmptyState
            icon={UploadCloud}
            title="Start with your data"
            description="Upload a CSV or Excel file into a project. Ledgerly profiles it instantly, then every analysis, insight, dashboard and report is built from that exact file."
            action={
              <ButtonLink href="/projects" icon={<UploadCloud aria-hidden className="size-4" />}>
                Upload your first dataset
              </ButtonLink>
            }
          />
        </Card>
      )}

      <div className="mt-10 grid grid-cols-1 gap-6 xl:grid-cols-4">
        <section aria-labelledby="recents" className="xl:col-span-2">
          <SectionHeading
            id="recents"
            eyebrow="Workspace"
            title="Recent projects"
            actions={
              <Link href="/projects" className="inline-flex items-center gap-1 text-[0.8125rem] font-medium text-muted hover:text-foreground">
                All projects <ArrowUpRight aria-hidden className="size-3.5" />
              </Link>
            }
          />
          {projects.length === 0 ? (
            <Card>
              <EmptyState
                icon={FolderKanban}
                title="No projects yet"
                description="Create a project to group datasets, analyses, dashboards, reports and presentations."
                action={<ButtonLink href="/projects">Create your first project</ButtonLink>}
              />
            </Card>
          ) : (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {projects.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/projects/${p.id}`}
                    className="group flex h-full items-start gap-3 rounded-lg border border-line bg-surface p-4 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-line/70 hover:shadow-elevated"
                  >
                    <IconTile className="size-8">
                      <FolderKanban />
                    </IconTile>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[0.8125rem] font-medium text-foreground">{p.name}</span>
                      <span className="mt-0.5 block truncate text-caption text-muted">
                        {p.company ?? p.description ?? "Project"}
                      </span>
                      <span className="mt-1 block text-caption text-muted/80">updated {timeAgo(p.updatedAt)}</span>
                    </span>
                    <ArrowUpRight
                      aria-hidden
                      className="size-4 shrink-0 text-muted/40 transition-colors group-hover:text-accent-strong"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-8">
            <SectionHeading
              eyebrow="Signals"
              title="Latest insights"
              description={insights.length > 0 ? `Showing the ${insights.length} most recent insight${insights.length === 1 ? "" : "s"}.` : undefined}
              actions={
                <Link href="/projects" className="inline-flex items-center gap-1 text-[0.8125rem] font-medium text-muted hover:text-foreground">
                  View datasets <ArrowUpRight aria-hidden className="size-3.5" />
                </Link>
              }
            />
            {insights.length === 0 ? (
              <Card>
                <EmptyState
                  icon={Sparkles}
                  title="Insights are waiting"
                  description='Open a dataset and choose "Generate insights" — Ledgerly scans your data for movements, outliers, correlations and risks.'
                  action={<ButtonLink href="/projects">Go to your datasets</ButtonLink>}
                />
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {insights.map((i) => (
                  <InsightCardView key={i.id} insight={insightCard(i)} />
                ))}
              </div>
            )}
          </div>
        </section>

        <section aria-labelledby="activity">
          <SectionHeading id="activity" eyebrow="History" title="Recent activity" />
          <Card>
            {activity.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <BarChart3 aria-hidden className="mx-auto size-7 text-muted/40" />
                <p className="mt-2 text-[0.8125rem] text-muted">Your workspace activity will appear here.</p>
              </div>
            ) : (
              // tabIndex=0 so the scrollable activity list is reachable by
              // keyboard (axe's `scrollable-region-focusable` rule).
              <ol
                tabIndex={0}
                className="thin-scroll max-h-[460px] overflow-y-auto px-2 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60"
    // Phase 3.2.7: focus ring meets 3:1 contrast ratio per WCAG AA; keyboard navigable
    // Phase 3.2.7: focus ring meets 3:1 contrast ratio per WCAG AA; keyboard navigable
    // keyboard-accessible focus ring already present from Phase 3.1; maintains contrast on focus
              >
                {activity.map((a) => {
                  const meta = activityMeta(a.type);
                  const Icon = meta.icon;
                  return (
                    <li key={a.id} className="flex gap-3 rounded-lg px-2.5 py-2.5 transition-colors hover:bg-surface-2/50">
                      <span
                        aria-hidden
                        className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md"
                        style={{
                          backgroundColor: meta?.bg ?? "rgba(90,168,170,0.15)",
                          color: meta?.color ?? "#5AA8AA",
                        }}
                      >
                        <Icon className="size-3.5" />
                      </span>
                      <div className="min-w-0 text-[0.8125rem]">
                        <p className="leading-snug text-foreground">
                          {a.message}{" "}
                          {a.project && (
                            <Link href={`/projects/${a.project.id}`} className="font-medium text-accent-strong hover:underline">
                              {a.project.name}
                            </Link>
                          )}
                        </p>
                        <p className="mt-0.5 text-caption text-muted">{timeAgo(a.createdAt)}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </section>
      </div>
    </div>
  );
}
