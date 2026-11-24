/**
 * Form 16 statement model and PDF renderer.
 *
 * Form 16 is the certificate an employer issues for TDS deducted on salary.
 * The payroll module stores monthly amounts; this module normalizes those
 * amounts into a statement, totals them, and renders a printable certificate
 * (Part B) that a firm can issue without an external PDF service.
 */

import { Buffer } from "node:buffer";

import { renderTextPdf, type PdfBlock } from "./pdf-document";

export interface Form16Month {
  month: string;
  grossSalary: number | string;
  tds?: number | string;
  epf?: number | string;
  netSalary?: number | string;
}

export interface Form16StatementInput {
  employee: {
    name: string;
    pan: string;
    designation?: string;
    employeeCode?: string;
  };
  employer: {
    name: string;
    address?: string;
    tan?: string;
    pan?: string;
  };
  fy: string;
  assessmentYear: string;
  months: Form16Month[];
  place?: string;
}

export interface Form16Statement {
  employee: Form16StatementInput["employee"];
  employer: Form16StatementInput["employer"];
  fy: string;
  assessmentYear: string;
  months: Array<{ month: string; grossSalary: number; tds: number; epf: number; netSalary: number }>;
  place?: string;
}

export interface Form16Totals {
  grossSalary: number;
  tds: number;
  epf: number;
  netSalary: number;
}

function toAmount(value: number | string | undefined): number {
  if (value === undefined || value === null || value === "") return 0;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Format an amount with Indian digit grouping (lakh/crore), two decimals. */
export function formatInr(value: number): string {
  const negative = value < 0;
  const [whole = "0", fraction = "00"] = Math.abs(value).toFixed(2).split(".");
  let grouped = whole;
  if (whole.length > 3) {
    const lastThree = whole.slice(-3);
    const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    grouped = `${rest},${lastThree}`;
  }
  return `${negative ? "-" : ""}${grouped}.${fraction}`;
}

/** Normalize a statement, coercing Decimal strings/numbers to numbers. */
export function buildForm16Statement(input: Form16StatementInput): Form16Statement {
  return {
    employee: { ...input.employee },
    employer: { ...input.employer },
    fy: input.fy,
    assessmentYear: input.assessmentYear,
    place: input.place,
    months: input.months.map((month) => ({
      month: month.month,
      grossSalary: toAmount(month.grossSalary),
      tds: toAmount(month.tds),
      epf: toAmount(month.epf),
      netSalary: toAmount(month.netSalary),
    })),
  };
}

export function form16Totals(statement: Form16Statement): Form16Totals {
  return statement.months.reduce<Form16Totals>(
    (totals, month) => ({
      grossSalary: totals.grossSalary + month.grossSalary,
      tds: totals.tds + month.tds,
      epf: totals.epf + month.epf,
      netSalary: totals.netSalary + month.netSalary,
    }),
    { grossSalary: 0, tds: 0, epf: 0, netSalary: 0 },
  );
}

function row(cells: string[], widths: number[]): string {
  return cells
    .map((cell, index) => {
      const width = widths[index] ?? 0;
      const value = index === 0 ? cell : formatRaw(cell, width);
      return value.padEnd(width).slice(0, width);
    })
    .join(" ")
    .trimEnd();
}

function formatRaw(value: string, width: number): string {
  return value.padStart(width);
}

/** Build the printable blocks for a Form 16 statement. */
export function buildForm16Blocks(statement: Form16Statement): PdfBlock[] {
  const totals = form16Totals(statement);
  const blocks: PdfBlock[] = [];
  const add = (text: string, size = 10, bold = false, spaceAfter = 0) =>
    blocks.push({ text, size, bold, spaceAfter });

  add("FORM 16", 18, true);
  add("Certificate under section 203 of the Income-tax Act, 1961", 9);
  add("PART B - Statement of salary paid and tax deducted", 10, true, 10);

  add("EMPLOYER", 11, true);
  add(`Name: ${statement.employer.name}`);
  if (statement.employer.address) add(`Address: ${statement.employer.address}`);
  if (statement.employer.tan) add(`TAN: ${statement.employer.tan}`);
  if (statement.employer.pan) add(`PAN: ${statement.employer.pan}`);
  add("", 6);

  add("EMPLOYEE", 11, true);
  add(`Name: ${statement.employee.name}`);
  add(`PAN: ${statement.employee.pan}`);
  if (statement.employee.employeeCode) add(`Employee code: ${statement.employee.employeeCode}`);
  if (statement.employee.designation) add(`Designation: ${statement.employee.designation}`);
  add(`Financial year: ${statement.fy}`);
  add(`Assessment year: ${statement.assessmentYear}`);
  add("", 6);

  add("SUMMARY", 12, true);
  add(`Gross salary: INR ${formatInr(totals.grossSalary)}`);
  add(`Tax deducted at source: INR ${formatInr(totals.tds)}`);
  add(`Employee PF contribution: INR ${formatInr(totals.epf)}`);
  add(`Net salary paid: INR ${formatInr(totals.netSalary)}`);
  add("", 6);

  add("MONTH-WISE DETAILS", 12, true);
  const widths = [14, 16, 14, 14, 16];
  add(row(["Month", "Gross", "TDS", "EPF", "Net"], widths), 9, true);
  add("-".repeat(widths.reduce((sum, width) => sum + width + 1, -1)), 9);
  for (const month of statement.months) {
    add(
      row(
        [
          month.month,
          formatInr(month.grossSalary),
          formatInr(month.tds),
          formatInr(month.epf),
          formatInr(month.netSalary),
        ],
        widths,
      ),
      9,
    );
  }
  add("-".repeat(widths.reduce((sum, width) => sum + width + 1, -1)), 9);
  add(
    row(
      [
        "Total",
        formatInr(totals.grossSalary),
        formatInr(totals.tds),
        formatInr(totals.epf),
        formatInr(totals.netSalary),
      ],
      widths,
    ),
    9,
    true,
    8,
  );

  add(
    "This certificate is generated from payroll records maintained in the accounting system. Amounts are in Indian Rupees. Verify the employee PAN and the TDS deposited against Form 26AS before issuing this certificate.",
    8,
  );
  add(
    `Generated ${new Date().toISOString().replace("T", " ").slice(0, 19)} UTC${statement.place ? ` at ${statement.place}` : ""}.`,
    8,
  );

  return blocks;
}

/** Render a Form 16 statement as a PDF. */
export function renderForm16Pdf(statement: Form16Statement): Buffer {
  return renderTextPdf({
    blocks: buildForm16Blocks(statement),
    header: `Form 16 - ${statement.employee.name} - FY ${statement.fy}`,
    footer: `${statement.employer.name} - TDS certificate`,
  });
}
