/* ---------------------------------------------------------------------------
   Option F: Reporting & Analytics
   
   Provides CSV export, PDF mock generation, insight summarisation, and
   export utility functions for KPI data, transaction ledgers, and compliance
   reports. All functions are pure where possible and never touch the DB
   directly — they operate on in-memory data structures.
--------------------------------------------------------------------------- */

/** CSV serializer for KPI slab data. Takes an array of KpiSlab-like objects
 * and returns a CSV string ready for download. */
export function exportKpiCsv(slabs: { label: string; value: number; period: string }[]): string {
  if (slabs.length === 0) return "label,value,period\n";

  const header = "label,value,period";
  const rows = slabs.map((s) => `"${s.label}",${s.value},"${s.period}"`);
  return [header, ...rows].join("\n");
}

/** CSV serializer for transaction ledger rows. */
export function exportLedgerCsv(rows: {
  date: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
  reference?: string;
}[]): string {
  if (rows.length === 0) return "date,description,debit,credit,balance,reference\n";

  const header = "date,description,debit,credit,balance,reference";
  const cols = rows.map(
    (r) =>
      `"${r.date}",${JSON.stringify(r.description)},${r.debit},${r.credit},${r.balance},${JSON.stringify(
        r.reference,
      )}`,
  );
  return [header, ...cols].join("\n");
}

/** Mock PDF generator — returns a data URI string for the generated report.
 * In production this would use a library like pdfmake or jsPDF. */
export function generatePdfReport(
  title: string,
  sections: { heading: string; content: string }[],
): string {
  // Encode the report as a simple data URI for mock purposes
  const reportContent = [
    `---\n`,
    `title: "${title}"\n`,
    `generated: ${new Date().toISOString()}\n`,
    `---\n`,
    ...sections.map((s) => `${s.heading}\n${s.content}\n`),
  ].join("\n");

  // Base64-encode for data URI mock
  const b64 = Buffer.from(reportContent).toString("base64");
  return `data:application/pdf;base64,${b64}`;
}

/** Generate an insight summary from KPI data. Identifies trends, outliers,
 * and provides plain-English commentary. */
export function generateInsights(slabs: { label: string; value: number; period: string }[]) {
  if (slabs.length === 0) return { trends: [], outliers: [], summary: "No data available." };

  const values = slabs.map((s) => s.value);
  const labels = slabs.map((s) => s.label);

  // Simple trend: compare first half vs second half
  const mid = Math.floor(values.length / 2);
  const firstHalfAvg =
    mid > 0 ? values.slice(0, mid).reduce((a, b) => a + b, 0) / mid : 0;
  const secondHalfAvg =
    values.length > mid
      ? values.slice(mid).reduce((a, b) => a + b, 0) / (values.length - mid)
      : firstHalfAvg;

  const trend = firstHalfAvg < secondHalfAvg ? "increasing" : firstHalfAvg > secondHalfAvg ? "decreasing" : "stable";

  // Outliers: values more than 1.5 * IQR from the quartiles
  const sorted = [...values].sort((a, b) => a - b);
  const q1 = sorted[Math.floor(sorted.length * 0.25)];
  const q3 = sorted[Math.floor(sorted.length * 0.75)];
  const iqr = q3 - q1;
  const lowerBound = q1 - 1.5 * iqr;
  const upperBound = q3 + 1.5 * iqr;

  const outliers = labels.filter(
    (_, i) => values[i] < lowerBound || values[i] > upperBound,
  );

  const summary =
    `${slabs.length} KPIs reported — trend: ${trend}. ` +
    (outliers.length > 0
      ? `Outliers: ${outliers.join(", ")}.`
      : "No significant outliers.");

  return { trends: [trend], outliers, summary };
}

/** Export utility: triggers a download of the given CSV content. */
export function downloadCsv(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", filename);
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/** Export utility: triggers a "download" of the given PDF data URI. */
export function downloadPdfReport(dataUri: string, filename: string): void {
  const link = document.createElement("a");
  link.setAttribute("href", dataUri);
  link.setAttribute("download", filename);
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/** Summary report for a workspace — combines KPI export, insight generation,
 * and PDF mock generation into a single call. */
export function workspaceReport(
  slabs: { label: string; value: number; period: string }[],
  workspaceName: string,
) {
  const csv = exportKpiCsv(slabs);
  const insights = generateInsights(slabs);
  const pdf = generatePdfReport(
    `${workspaceName} — KPI Summary`,
    [
      { heading: "Summary", content: insights.summary },
      { heading: "Trend", content: `Overall trend: ${insights.trends[0]}` },
      ...(insights.outliers.length > 0
        ? [
            {
              heading: "Outliers",
              content: `Outliers detected: ${insights.outliers.join(", ")}`,
            },
          ]
        : []),
    ],
  );

  return { csv, insights, pdf };
}

export type { exportKpiCsv, exportLedgerCsv, generatePdfReport, generateInsights, downloadCsv, downloadPdfReport, workspaceReport };