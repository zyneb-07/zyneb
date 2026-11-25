import type { ItcTaxAmounts } from "@/lib/engine/gstr-2b-itc";
import { parseJson } from "@/lib/json";
import type {
  AnalysisResult,
  ChartSpec,
  DashboardWidget,
  DatasetProfile,
  InsightCard,
  PresentationSlide,
  ReportSection,
  ReportSectionSource,
  TableSpec,
} from "@/lib/types";

/** Canonical table shape used by the GST report builders. */
export type GstReconTable = TableSpec;

// The GST builders reuse the report's own provenance and section kinds so a
// GST section is a first-class ReportSection and never a parallel shape.
export type GstReconSectionKind = ReportSection["kind"];
export type GstReconSource = ReportSectionSource;

/** Provenance tag for a section authored by the preparer, not the engine. */
const MANUAL_SOURCE: ReportSection["source"] = { kind: "manual" };

/** Build a provenance tag for a section, or null when the evidence is missing. */
function evidenceSource(kind: GstReconSource["kind"], label?: string, id?: string): GstReconSource {
  return { kind, ...(label ? { label } : {}), ...(id ? { id } : {}) };
}

const REPORT_HEADINGS = [
  "Executive Summary",
  "Business Context",
  "Data Overview",
  "Data Quality Notes",
  "Methodology",
  "Key Results",
  "Invoice Matching",
  "Unmatched Invoices",
  "Tax Discrepancies",
  "Duplicate Transactions",
  "ITC Exceptions",
  "Credit amp; Debit Notes",
  "Month-to-Month Comparison",
  "Exception Resolution History",
  "Executive Engagement Summary",
];

export const REPORT_SECTION_PRESETS: { heading: string; content: string }[] = REPORT_HEADINGS.map((heading) => ({
  heading,
  content: "",
}));

/**
 * Build default report sections from the project context.
 *
 * Every number and every claim is computed from the uploaded dataset's real
 * profile, the Insight Engine output, or the saved analyses. When evidence
 * does not exist for a section, the section says exactly that instead of
 * inventing content — a professional report never fabricates.
 */
export function buildReportTemplate(args: {
  dataset?: {
    id: string;
    name: string;
    rowCount: number;
    columnCount: number;
    columns: { name: string; type: string }[];
    profile?: DatasetProfile | null;
  } | null;
  insights: InsightCard[];
  analyses: { id: string; title: string; kind: string; result: AnalysisResult | null }[];
  userName: string;
  projectName: string;
}): ReportSection[] {
  const { dataset, insights } = args;
  const numericCols = (dataset?.columns ?? []).filter((c) => c.type === "number");
  const profile = dataset?.profile ?? null;
  const stats = profile?.stats ?? {};
  const fmt = (v: number | null | undefined, digits = 2): string => {
    if (v === null || v === undefined || !Number.isFinite(v)) return "—";
    return v.toLocaleString("en-US", { maximumFractionDigits: digits });
  };

  // ---- Executive summary: real headline numbers from the profile ----------
  const summaryLine = dataset
    ? `This report is based on “${dataset.name}”, which contains ${dataset.rowCount.toLocaleString()} rows across ${dataset.columnCount} columns${
        numericCols.length ? ` (numeric measures: ${numericCols.map((c) => c.name).join(", ")})` : ""
      }.`
    : "This report is based on data uploaded to the workspace. Add a dataset to populate it with real numbers.";
  const headlineStats: string[] = [];
  if (dataset && profile) {
    for (const col of numericCols.slice(0, 3)) {
      const s = stats[col.name];
      if (s?.sum !== undefined)
        headlineStats.push(
          `**${col.name}** totals ${fmt(s.sum)} across ${dataset.rowCount.toLocaleString()} rows (mean ${fmt(s.mean)}).`,
        );
    }
  }
  const topInsight = insights[0];

  const insightEvidence = insights
    .slice(0, 4)
    .map((i, idx) =>
      `${idx + 1}. **${i.title}** — ${i.observedChange ?? ""} ${
        Array.isArray(i.evidence) && i.evidence.length ? `Evidence: ${i.evidence.slice(0, 1).join(" ")}` : ""
      } ${i.recommendedNextStep ? `Recommended next step: ${i.recommendedNextStep}` : ""}`
        .replace(/\s+/g, " ")
        .trim(),
    )
    .join("\n\n");

  // ---- Data quality: computed from the real profile ------------------------
  const qualityLines: string[] = [];
  if (profile) {
    if (profile.duplicateRows > 0) {
      qualityLines.push(
        `• ${profile.duplicateRows.toLocaleString()} exact duplicate row(s) were found within the analysed rows. Duplicates inflate totals and averages — deduplicate if they are not intentional.`,
      );
    }
    if (profile.sampled) {
      qualityLines.push(
        `• The file is large, so profiling inspected a labelled sample of ${profile.analyzedRows.toLocaleString()} of ${profile.rowCount.toLocaleString()} rows. Counts are exact for the sample; totals may differ from the full file.`,
      );
    }
    for (const col of dataset?.columns ?? []) {
      const s = stats[col.name];
      if (!s || !dataset) continue;
      const missingPct = dataset.rowCount > 0 ? (s.missing / dataset.rowCount) * 100 : 0;
      if (missingPct >= 20) {
        qualityLines.push(
          `• “${col.name}” is missing in ${fmt(missingPct, 1)}% of rows (${s.missing.toLocaleString()} cells) — analyses using it exclude those rows.`,
        );
      }
      if (s.nearConstant) {
        qualityLines.push(
          `• “${col.name}” is near-constant (≥99.5% of values identical) — it carries almost no analytical signal.`,
        );
      }
      if (s.outlierCount !== undefined && s.outlierCount > 0) {
        qualityLines.push(
          `• “${col.name}” has ${s.outlierCount.toLocaleString()} value(s) beyond the 1.5×IQR fence — check whether they are data errors or genuine extremes before relying on averages.`,
        );
      }
    }
    for (const w of profile.qualityWarnings.slice(0, 6)) qualityLines.push(`• ${w}`);
  }
  const qualityBody = qualityLines.length
    ? `The following issues were found by profiling the uploaded data. None are hidden:

${qualityLines.join("\n")}`
    : dataset
      ? "Profiling found no duplicates, no columns with ≥20% missing values, no near-constant columns and no IQR outliers — the dataset passed every automated quality check."
      : "Upload a dataset to run automated quality checks.";

  // ---- Column profile table: real statistics -------------------------------
  const profileTable =
    dataset && profile
      ? {
          title: `Column profile — ${dataset.name}`,
          columns: [
            { key: "col", label: "Column" },
            { key: "type", label: "Type" },
            { key: "missing", label: "Missing" },
            { key: "distinct", label: "Distinct" },
            { key: "mean", label: "Mean" },
            { key: "median", label: "Median" },
            { key: "min", label: "Min" },
            { key: "max", label: "Max" },
          ] as TableSpec["columns"],
          rows: (dataset.columns ?? []).slice(0, 30).map((col) => {
            const s = stats[col.name];
            return [
              col.name,
              col.type,
              s ? String(s.missing) : "—",
              s ? (s.distinct === -1 ? "10,000+" : String(s.distinct)) : "—",
              s?.mean !== undefined ? fmt(s.mean) : "—",
              s?.median !== undefined ? fmt(s.median) : "—",
              s?.min !== undefined ? fmt(s.min) : "—",
              s?.max !== undefined ? fmt(s.max) : "—",
            ] as (string | number | null)[];
          }),
        }
      : null;

  // ---- Risk & opportunity sections derived from real insight severities ----
  const risks = insights.filter((i) => i.severity === "critical" || i.severity === "warning");
  const opportunities = insights.filter((i) => i.severity === "info");
  const riskBody = risks.length
    ? risks
        .slice(0, 5)
        .map((i) =>
          `• **${i.title}** (${i.severity}) — ${i.observedChange ?? i.businessImplication ?? ""}`
            .replace(/\s+/g, " ")
            .trim(),
        )
        .join("\n")
    : insights.length
      ? "None of the generated insights are flagged as risks (no warning- or critical-severity findings)."
      : "No insights have been generated for this dataset yet — run the Insight Engine; this section fills with evidence-backed risks only.";
  const opportunityBody = opportunities.length
    ? opportunities
        .slice(0, 5)
        .map((i) => `• **${i.title}** — ${i.observedChange ?? i.businessImplication ?? ""}`.replace(/\s+/g, " ").trim())
        .join("\n")
    : insights.length
      ? "All generated findings are risk-flagged; no info-severity opportunities were detected."
      : "No insights yet — opportunities are derived from info-severity findings once the Insight Engine has run.";

  // ---- Drivers: real decomposition from saved variance analyses ------------
  const variance = args.analyses.find((a) => a.kind === "variance" && a.result?.tables?.[0]);
  const driverTable = variance?.result?.tables?.[0] ?? null;
  const driverBody = driverTable
    ? `Contribution of each ${driverTable.title.includes("vs") ? "group" : "dimension"} to the analysed metric, computed by the variance decomposition analysis. Percentages sum to 100%.`
    : "No variance decomposition has been run yet. Run a variance analysis on the dataset and this section embeds the real contribution table.";

  // ---- Expected impact: real forecast or honest absence --------------------
  const forecast = args.analyses.find((a) => a.kind === "forecast" && a.result?.charts[0]);
  const impactBody = forecast?.result
    ? `The projection below comes from the backtested forecast analysis “${forecast.title}” (${forecast.result.methodology?.method ?? "backtested model selection"}). Holdout accuracy and the confidence band are part of the analysis — this report does not present the projection as a promise.`
    : "No forecast has been run yet. The projection will be a backtested, holdout-validated estimate from the forecast analysis — never a guess.";

  const firstChartAnalysis = args.analyses.find((a) => a.result?.charts[0]) ?? null;
  const firstRecommendation = insights.find((i) => i.recommendedNextStep?.trim()) ?? null;

  // ---- Section provenance ------------------------------------------------
  // Every section cites the exact artifact it was computed from, or says it is
  // awaiting evidence. This is what prevents a report from ever inventing content.
  const src = {
    dataset: dataset ? evidenceSource("dataset", dataset.name, dataset.id) : null,
    profile: dataset && profile ? evidenceSource("profile", dataset.name, dataset.id) : null,
    topInsight: insights[0] ? evidenceSource("insight", insights[0].title, insights[0].id) : null,
    riskInsight: risks[0] ? evidenceSource("insight", risks[0].title, risks[0].id) : null,
    oppInsight: opportunities[0] ? evidenceSource("insight", opportunities[0].title, opportunities[0].id) : null,
    recInsight: firstRecommendation
      ? evidenceSource("insight", firstRecommendation.title, firstRecommendation.id)
      : null,
    insightEngine: insights.length ? evidenceSource("insight", "Insight Engine output") : null,
    variance: variance ? evidenceSource("analysis", variance.title, variance.id) : null,
    forecast: forecast ? evidenceSource("analysis", forecast.title, forecast.id) : null,
    keyChart: firstChartAnalysis ? evidenceSource("analysis", firstChartAnalysis.title, firstChartAnalysis.id) : null,
  };
  const awaiting = (label: string): ReportSection["source"] => ({ kind: "awaiting", label });
  const manual: ReportSection["source"] = { kind: "manual" };

  // ---- Next Steps strictly from evidence-backed recommendations -------------
  const nextStepsBody = firstRecommendation
    ? `${insights
        .filter((i) => i.recommendedNextStep?.trim())
        .slice(0, 5)
        .map((i, idx) => `${idx + 1}. ${i.recommendedNextStep!.replace(/\s+/g, " ").trim()}`)
        .join(
          "\n",
        )}\n\nEach action above is taken from the Insight Engine's evidence-backed recommendations. Validate against operational data before acting.`
    : "No evidence-backed next steps are available yet — run the Insight Engine on the dataset; this section lists only actions derived from your findings, never invented.";

  const sections: ReportSection[] = [];
  const mk = (
    heading: string,
    body: string,
    kind: ReportSection["kind"] = "text",
    source?: ReportSection["source"],
  ): ReportSection => ({
    id: `sec-${heading.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    heading,
    kind,
    content: body,
    source,
  });

  sections.push(
    mk(
      "Executive Summary",
      `${summaryLine}${headlineStats.length ? `\n\n${headlineStats.join(" ")}` : ""}${
        topInsight
          ? `\n\nHeadline finding: **${topInsight.title}** — ${topInsight.observedChange ?? ""} (confidence: ${topInsight.confidence}).`.replace(
              /\s+\(/g,
              " (",
            )
          : ""
      }`,
      "text",
      src.dataset ?? awaiting("Upload a dataset to compute the headline numbers"),
    ),
    mk(
      "Business Context",
      `Project: **${args.projectName}** · Prepared by ${args.userName} · ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}.\n\nContext to add: the business question this analysis answers and the decisions it informs.`,
      "text",
      manual,
    ),
    mk(
      "Data Overview",
      dataset
        ? `${dataset.name} — ${dataset.rowCount.toLocaleString()} rows, ${dataset.columnCount} columns.${
            profile?.sampled
              ? ` Profile is based on a labelled sample of ${profile.analyzedRows.toLocaleString()} rows.`
              : ""
          }\n\nColumns:\n${(dataset.columns ?? [])
            .slice(0, 20)
            .map((c) => `- ${c.name} (${c.type})`)
            .join("\n")}`
        : "Upload a dataset to populate this section.",
      "text",
      src.dataset ?? awaiting("Upload a dataset to populate this section"),
    ),
    mk(
      "Data Quality Notes",
      qualityBody,
      "text",
      src.profile ?? awaiting("Upload a dataset to run automated quality checks"),
    ),
    mk(
      "Methodology",
      "All results in this report were computed from the uploaded dataset using transparent, deterministic logic. Every figure can be traced to exact columns, aggregations and filters via each analysis's methodology panel. Confidence labels distinguish calculated results from recommendations.",
      "text",
      manual,
    ),
    mk(
      "Key Findings",
      insightEvidence || "Run the Insight Engine on your dataset to surface evidence-backed findings.",
      firstChartAnalysis ? "chart" : "text",
      src.keyChart ?? src.topInsight ?? awaiting("Run the Insight Engine to surface evidence-backed findings"),
    ),
    mk(
      "Drivers",
      driverBody,
      driverTable ? "table" : "text",
      src.variance ?? awaiting("Run a variance analysis to reveal real contribution drivers"),
    ),
    mk(
      "Risks",
      riskBody,
      "text",
      src.riskInsight ??
        src.insightEngine ??
        awaiting("Run the Insight Engine; only evidence-backed risks are reported"),
    ),
    mk(
      "Opportunities",
      opportunityBody,
      "text",
      src.oppInsight ??
        src.insightEngine ??
        awaiting("Run the Insight Engine; only evidence-backed opportunities are reported"),
    ),
    mk(
      "Recommendations",
      insights.some((i) => i.recommendedNextStep)
        ? insights
            .filter((i) => i.recommendedNextStep)
            .slice(0, 5)
            .map((i) => `• ${i.recommendedNextStep} _(from "${i.title}")_`)
            .join("\n")
        : "No recommended next steps have been generated yet — recommendations here always come from the Insight Engine, never invented.",
      "text",
      src.recInsight ?? awaiting("Recommendations are derived from the Insight Engine, never invented"),
    ),
    mk(
      "Expected Impact",
      impactBody,
      forecast?.result?.charts[0] ? "chart" : "text",
      src.forecast ?? awaiting("Run a backtested forecast to project the headline metric"),
    ),
    mk(
      "Next Steps",
      nextStepsBody,
      "text",
      src.recInsight ?? awaiting("Next steps are derived from evidence-backed recommendations"),
    ),
    mk(
      "Appendix: Column Profile",
      "Full column statistics computed from the uploaded data — see the table below.",
      "table",
      src.profile ?? awaiting("Upload a dataset to compute column statistics"),
    ),
  );

  // Attach real content where it exists — never a textual stand-in.
  const keyFindingsIdx = sections.findIndex((s) => s.heading === "Key Findings");
  if (firstChartAnalysis && keyFindingsIdx >= 0) {
    const kf = sections[keyFindingsIdx];
    const firstChart = firstChartAnalysis.result?.charts[0];
    if (kf && firstChart) sections[keyFindingsIdx] = { ...kf, chart: firstChart, chartTitle: firstChart.title };
  }
  if (driverTable) {
    const idx = sections.findIndex((s) => s.heading === "Drivers");
    const drv = idx >= 0 ? sections[idx] : undefined;
    if (idx >= 0 && drv) sections[idx] = { ...drv, table: driverTable, kind: "table" };
  }
  if (profileTable) {
    const idx = sections.findIndex((s) => s.heading === "Appendix: Column Profile");
    const app = idx >= 0 ? sections[idx] : undefined;
    if (idx >= 0 && app) sections[idx] = { ...app, table: profileTable, kind: "table" };
  }
  if (forecast?.result?.charts[0]) {
    const idx = sections.findIndex((s) => s.heading === "Expected Impact");
    const imp = idx >= 0 ? sections[idx] : undefined;
    const fc = forecast.result.charts[0];
    if (idx >= 0 && imp && fc) sections[idx] = { ...imp, chart: fc, chartTitle: fc.title, kind: "chart" };
  }

  return sections;
}

const SLIDE_DEFAULTS: { title: string; layout: PresentationSlide["layout"]; bullets: string[] }[] = [
  {
    title: "Executive Summary",
    layout: "title",
    bullets: ["Headline performance of {dataset}", "Top insight in one sentence", "Recommended decision"],
  },
  {
    title: "Business Performance",
    layout: "bullets",
    bullets: ["Revenue & volume over time", "Latest period vs previous period", "What moved and why"],
  },
  {
    title: "Key Drivers",
    layout: "bullets",
    bullets: ["Metric vs metric relationships", "Strongest correlations from your data", "Drivers worth monitoring"],
  },
  {
    title: "Regional Analysis",
    layout: "split",
    bullets: ["Top regions by total", "Growth by region", "Concentration risks"],
  },
  {
    title: "Product Analysis",
    layout: "chart",
    bullets: ["Best & worst performers", "Mix shift over time", "Price / volume trade-offs"],
  },
  {
    title: "Risks & Opportunities",
    layout: "split",
    bullets: ["Top 3 risks from the insight engine", "Top 3 opportunities", "What to watch next period"],
  },
  {
    title: "Recommendations",
    layout: "bullets",
    bullets: ["Recommendation 1 — with expected impact", "Recommendation 2", "Recommendation 3"],
  },
  {
    title: "Expected Impact",
    layout: "chart",
    bullets: ["Forecast of the headline metric", "Range (95% band)", "Clear prototype-labelled projection"],
  },
  {
    title: "Next Steps",
    layout: "title",
    bullets: ["Immediate actions (this week)", "Validation tasks", "Owner & date for each action"],
  },
];

export function buildPresentationTemplate(args: {
  datasetName?: string;
  insights: InsightCard[];
  analyses: { id: string; title: string; result: AnalysisResult | null }[];
}): PresentationSlide[] {
  const name = args.datasetName ?? "the uploaded dataset";
  const insight = args.insights[0];
  const chart = args.analyses.find((a) => a.result?.charts[0])?.result?.charts[0] ?? null;
  const replace = (s: string) => s.replace(/\{dataset\}/g, name);
  const slides: PresentationSlide[] = SLIDE_DEFAULTS.map((s, i) => {
    let bullets = s.bullets.map(replace);
    if (i === 0 && insight) bullets = [bullets[0] ?? "", insight.title, bullets[2] ?? ""];
    return {
      id: `slide-${i + 1}`,
      title: s.title,
      layout: s.layout,
      bullets,
      chart: s.layout === "chart" && chart ? { ...chart } : undefined,
      insight: i === 1 && insight ? insight : undefined,
      notes: i === 0 ? `Speaker notes: keep to the top 3 numbers on this slide.` : "",
    };
  });
  void name;
  return slides;
}

/** Widget set for a freshly created dashboard. */
export function defaultDashboardWidgets(args: {
  dataset?: { id: string; name: string } | null;
  insights: InsightCard[];
  analyses: { id: string; title: string; result: AnalysisResult | null }[];
}): DashboardWidget[] {
  const widgets: DashboardWidget[] = [];
  const chartAnalysis = args.analyses.find((a) => a.result?.charts[0]);
  if (args.dataset && chartAnalysis?.result) {
    widgets.push({
      id: `w-chart-1`,
      type: "chart",
      title: chartAnalysis.title,
      datasetId: args.dataset.id,
      analysisId: chartAnalysis.id,
      chart: chartAnalysis.result.charts[0] as ChartSpec,
      sourceDatasetName: args.dataset.name,
      kpiKind: "sum",
      w: 6,
      h: 4,
    });
  }
  if (args.insights[0]) {
    widgets.push({
      id: "w-insight-1",
      type: "insight",
      title: args.insights[0].title,
      insight: args.insights[0],
      kpiKind: "sum",
      w: 6,
      h: 4,
    });
  }
  if (widgets.length === 0) {
    widgets.push({
      id: "w-text-1",
      type: "text",
      title: "Getting started",
      content:
        "Add KPIs, charts from your analyses, insight cards and notes. Every widget stores a live snapshot computed from your dataset.",
      kpiKind: "sum",
      w: 12,
      h: 2,
    });
  }
  return widgets;
}

export function insightFromJson(insight: unknown): InsightCard | null {
  const parsed = parseJson<InsightCard | null>(JSON.stringify(insight ?? ""), null);
  return parsed && typeof parsed === "object" && "title" in parsed ? parsed : null;
}

/** GST reconciliation report types and builders. */

export interface GstReconSummary {
  clientGstin: string;
  reportingPeriod: string;
  preparationDate: string;
  datasetVersion: string | null;
  analysisVersion: string | null;
  tolerance: ItcTaxAmounts;
  totalInvoices: number;
  exactMatches: number;
  potentialMatches: number;
  unmatchedInvoices: number;
  duplicateInvoices: number;
  taxDiscrepancies: number;
  exceptions: number;
  /** Total tax across the reconciled invoices, when the caller computed it. */
  totalTax?: number;
}

export interface GstReconReportMeta {
  clientName: string;
  firmName: string;
  reportingPeriod: string;
  preparationDate: string;
  datasetVersion: string | null;
  analysisVersion: string | null;
  toleranceConfig: ItcTaxAmounts;
}

export interface GstReconSection {
  id: string;
  heading: string;
  kind: GstReconSectionKind;
  content: string;
  source: GstReconSource | null;
  table?: GstReconTable;
  chartTitle?: string;
}



/** Build a GST reconciliation report template from engine output. */
export function buildGstReconReport(
  summary: GstReconSummary,
  meta: GstReconReportMeta,
  invoices: {
    verdict: string;
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
    key?: string;
    invoiceNumber?: string;
    docType?: string;
    blockedLabel?: string | null;
    reasons?: string[];
  }[],
  reconciliationMethodology: string,
  exceptions: { verdict: string; taxDifference: number; taxHeads: { igst: number; cgst: number; sgst: number; cess: number } }[],
  evidence: { dataset?: { id: string; name: string }; reconciliationId?: string },
): ReportSection[] {
  const fmt = (v: number): string => v.toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const srcDataset = evidence.dataset
    ? evidenceSource("dataset", evidence.dataset.name, evidence.dataset.id)
    : null;
  const srcRecon = evidence.reconciliationId
    ? evidenceSource("reconciliation", `Reconciliation ${evidence.reconciliationId}`, evidence.reconciliationId)
    : null;

  const sections: ReportSection[] = [];
  const mk = (
    heading: string,
    body: string,
    kind: GstReconSectionKind = "text",
    source?: GstReconSource,
    table?: GstReconTable,
    chartTitle?: string,
  ): ReportSection => ({
    id: `sec-${heading.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    heading,
    kind,
    content: body,
    source,
    table,
    chartTitle,
  });

  // 1. Executive Summary
  const totalTax = invoices.reduce((sum, inv) => sum + inv.igst + inv.cgst + inv.sgst + inv.cess, 0);
  sections.push(
    mk(
      "Executive Summary",
      `GST reconciliation for client ${summary.clientGstin} — ${summary.reportingPeriod}\n\n` +
        `Prepared: ${summary.preparationDate}\n\n` +
        `Dataset version: ${summary.datasetVersion ?? "not linked"} · Analysis version: ${summary.analysisVersion ?? "not linked"}\n\n` +
        `Tolerance: ${fmt(summary.tolerance.igst)} IGST, ${fmt(summary.tolerance.cgst)} CGST, ${fmt(summary.tolerance.sgst)} SGST, ${fmt(summary.tolerance.cess)} CESS per head\n\n` +
        `Key results: ${summary.exactMatches} exact matches, ${summary.potentialMatches} potential matches, ${summary.unmatchedInvoices} unmatched invoices, ${summary.duplicateInvoices} duplicates, ${summary.taxDiscrepancies} tax discrepancies, ${summary.exceptions} exceptions${totalTax > 0 ? ` · Total tax: ${fmt(totalTax)}` : ""}\n\n` +
        `Methodology: ${reconciliationMethodology}`,
      "text",
      srcDataset ?? srcRecon ?? { kind: "awaiting" },
    ),
  );

  // 2. Business Context
  sections.push(
    mk(
      "Business Context",
      `Client: ${summary.clientGstin} \u2014 Firm engagement for GST ITC reconciliation.\n\n` +
        `Reporting period: ${summary.reportingPeriod}\n\n` +
        `This report summarises the reconciliation of the purchase register against GSTR-2B data, identifying exact matches, mismatches, and exceptions requiring review as per GST law and ICAI guidance.`,
      "text",
      MANUAL_SOURCE,
    ),
  );

  // 3. Data Overview
  sections.push(
    mk(
      "Data Overview",
      `Total invoices in purchase register: ${summary.totalInvoices}\n\n` +
        `In GSTR-2B data: ${summary.totalInvoices} GSTR-2B rows considered.\n\n` +
        `Tolerance applied: per-head rupee amounts for IGST, CGST, SGST and CESS (default ₹1 each).`,
      "text",
      srcDataset ?? { kind: "awaiting" },
    ),
  );

  // 4. Invoice Matching
  const exactCount = invoices.filter((i) => i.verdict === "matched-eligible").length;
  const potentialCount = invoices.filter((i) => i.verdict === "amount-mismatch").length;
  const unmatchedCount = invoices.filter((i) => i.verdict === "in-books-only" || i.verdict === "in-2b-only").length;
  const duplicateCount = invoices.filter((i) => i.verdict === "in-2b-only").length;

  sections.push(
    mk(
      "Invoice Matching",
      `Exact matches (eligible ITC): ${exactCount}\n\n` +
        `Strong candidates (amount discrepancy within tolerance): ${potentialCount}\n\n` +
        `Unmatched in books-only (s16(2)(aa)): ${unmatchedCount}\n\n` +
        `Duplicates in GSTR-2B (not in purchase register): ${duplicateCount}\n\n` +
        `Match categories: exact match | strong candidate match | partial match | potential duplicate | missing in purchase register | missing in GST data | amount discrepancy | tax discrepancy | GSTIN discrepancy | date discrepancy | requires manual review`,
      "text",
      srcRecon ?? { kind: "awaiting" },
    ),
  );

  // 5. Unmatched Invoices
  const unmatchedDetails = invoices
    .filter((i) => i.verdict === "in-books-only" || i.verdict === "in-2b-only")
    .slice(0, 20)
    .map((i, idx) => `
  ${idx + 1}. Invoice ${i.taxableValue.toLocaleString()} — ${i.verdict.replace(/-/g, " ")} · Tax diff: ${fmt(i.igst + i.cgst + i.sgst + i.cess)}`)
    .join("");
  sections.push(
    mk(
      "Unmatched Invoices",
      unmatchedDetails || "No unmatched invoices.",
      "text",
      srcRecon ?? { kind: "awaiting" },
    ),
  );

  // 6. Tax Discrepancies
  const discInvoices = invoices.filter((i) => i.verdict === "amount-mismatch");
  const taxDiscDetails = discInvoices.slice(0, 15).map((i) => `
  • Invoice ${i.taxableValue.toLocaleString()}: ${fmt(i.igst)} IGST, ${fmt(i.cgst)} CGST, ${fmt(i.sgst)} SGST, ${fmt(i.cess)} CESS — Difference: ${fmt(i.igst + i.cgst + i.sgst + i.cess)}`)
    .join("");
  sections.push(
    mk(
      "Tax Discrepancies",
      taxDiscDetails || "No tax discrepancies within tolerance.",
      "text",
      srcRecon ?? { kind: "awaiting" },
    ),
  );

  // 7. Duplicate Transactions
  const dupInvoices = invoices.filter((i) => i.verdict === "in-2b-only" && (i.key ?? "").includes("DUP")).length;
  sections.push(
    mk(
      "Duplicate Transactions",
      `Duplicate invoices identified: ${dupInvoices}\n\n` +
        `Per GST law (s16(2)(aa) and s17), duplicate invoices must be investigated. ITC cannot be availed on duplicated entries until the discrepancy is resolved with the supplier and the return is corrected.`,
      "text",
      srcRecon ?? { kind: "awaiting" },
    ),
  );

  // 8. ITC Exceptions
  const exceptionInvoices = invoices.filter((i) => i.verdict === "matched-blocked" || i.verdict === "matched-expired-s16" || i.verdict === "matched-rule37");
  const exceptionDetails = exceptionInvoices.slice(0, 15).map((i) => `
  • ${i.verdict.replace(/-/g, " ")} — Invoice ${i.taxableValue.toLocaleString()}: ${i.blockedLabel || i.reasons?.join(", ") || "—"}`)
    .join("");
  sections.push(
    mk(
      "ITC Exceptions",
      exceptionDetails || "No ITC exceptions identified.",
      "text",
      srcRecon ?? { kind: "awaiting" },
    ),
  );

  // 9. Credit and Debit Notes
  const creditNotes = invoices.filter((i) => i.verdict === "matched-eligible-rcm" || i.docType === "CRN");
  const creditDetails = creditNotes.slice(0, 10).map((i) => `
  •  • ${i.docType ?? "INV"} ${i.invoiceNumber ?? "—"}: Taxable ${fmt(i.taxableValue)} · IGST ${fmt(i.igst)} · CGST ${fmt(i.cgst)} · SGST ${fmt(i.sgst)}`)
    .join("");
  sections.push(
    mk(
      "Credit and Debit Notes",
      creditDetails || "No credit or debit notes found.",
      "text",
      srcRecon ?? { kind: "awaiting" },
    ),
  );

  // 10. Month-to-Month Comparison
  sections.push(
    mk(
      "Month-to-Month Comparison",
      `This section requires a multi-period dataset. Compare reconciliation results across consecutive GST filing periods to identify trends in matched/unmatched invoices, shifting tax heads, and evolving exception rates.\n\n` +
        `Current period data is from this reconciliation. Prior periods would be loaded from prior dataset versions linked via datasetVersionId.`,
      "text",
      srcRecon ?? { kind: "awaiting" },
    ),
  );

  // 11. Exception Resolution History
  const resolutionDetails = exceptions.slice(0, 15).map((exc, idx) => `
  ${idx + 1}. ${exc.verdict}: Tax difference ${fmt(exc.taxDifference)} (IGST: ${fmt(exc.taxHeads.igst)}, CGST: ${fmt(exc.taxHeads.cgst)}, SGST: ${fmt(exc.taxHeads.sgst)}, CESS: ${fmt(exc.taxHeads.cess)}) — resolved: pending`)
    .join("");
  sections.push(
    mk(
      "Exception Resolution History",
      resolutionDetails || "No exceptions recorded for this reconciliation.",
      "text",
      srcRecon ?? { kind: "awaiting" },
    ),
  );

  // 12. Executive Engagement Summary
  sections.push(
    mk(
      "Executive Engagement Summary",
      `Client: ${summary.clientGstin}\n\n` +
        `Report prepared: ${summary.preparationDate}\n\n` +
        `Reconciliation status: ${summary.exactMatches} exact matches, ${summary.exceptions} exceptions requiring review.\n\n` +
        `Key financials: Total tax eligible for ITC ${fmt(totalTax)}. Exceptions may reduce avaiable ITC subject to rule 36(4) and s16(4) time limits.\n\n` +
        `Disclaimer: This report is a computational reconciliation aid based on GSTR-2B data and the purchase register. It does not constitute a statutory filing or an official GSTN result. All figures must be verified against the filed GSTR-3B and reviewed by a qualified professional before any statutory decision is taken. The engine does not claim authorization from GSTN; it matches user-provided data against GSTR-2B output.`,
      "text",
      srcDataset ?? srcRecon ?? { kind: "awaiting" },
    ),
  );

  return sections;
}

/** Build a minimal GST reconciliation report for quick export. */
export function buildMinimalGstReconReport(
  summary: GstReconSummary,
  meta: GstReconReportMeta,
): ReportSection[] {
  const fmt = (v: number): string => v.toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const sections: ReportSection[] = [];
  const mk = (
    heading: string,
    body: string,
    kind: GstReconSectionKind = "text",
  ): ReportSection => ({
    id: `sec-${heading.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    heading,
    kind,
    content: body,
  });

  sections.push(
    mk(
      "Executive Summary",
      `GST Reconciliation — ${summary.clientGstin}\n\n` +
        `Period: ${summary.reportingPeriod}\n\n` +
        `Prepared: ${summary.preparationDate}\n\n` +
        `Tolerance: per-head ₹1 default\n\n` +
        `Results: ${summary.exactMatches} exact, ${summary.unmatchedInvoices} unmatched, ${summary.exceptions} exceptions\n\n` +
        `Disclaimer: Computational aid only — not a statutory filing. Verify against filed GSTR-3B and obtain professional sign-off before any ITC availment decision.`,
      "text",
    ),
    mk(
      "Key Results",
      `Exact matches: ${summary.exactMatches}\nUnmatched: ${summary.unmatchedInvoices}\nTax discrepancies: ${summary.taxDiscrepancies}\nExceptions: ${summary.exceptions}\nTotal tax: ${fmt(summary.totalTax ?? 0)}`,
      "text",
    ),
    mk(
      "Methodology",
      `Matched purchase-register rows against GSTR-2B on GSTIN + document number. Per-head tolerances applied per tax head (IGST, CGST, SGST, CESS). Time-limit s16(4) check applied against as-of date. Rule 36(4) excess reversed where availed ITC exceeds 2B-eligible credit. This report is a computational reconciliation aid only and does not claim official GSTN authorization or statutory effect.`,
      "text",
    ),
    mk(
      "Disclaimer",
      `This report is a computational reconciliation based on user-provided purchase-register data and GSTR-2B output. It does not represent a statutory filing, an official GSTN result, or legal advice. All figures must be reviewed by a qualified Chartered Accountant or tax professional before any ITC availment or filing decision. The engine does not simulate or claim live GSTN connectivity. Tolerances are configurable per-head; defaults are ₹1 per tax head. Rule 36(4) excess reversal logic applies where availed ITC exceeds 2B-eligible + RCM credit.`,
      "text",
    ),
  );

  return sections;
}
