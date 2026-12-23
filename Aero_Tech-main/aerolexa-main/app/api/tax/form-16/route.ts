/**
 * Form 16 generator.
 *
 * POST /api/tax/form-16            - returns a Form 16 (Part B) PDF
 * POST /api/tax/form-16?format=json - returns the same statement as JSON
 *
 * Accepts either a complete `statement` (employee, employer, months) or the
 * legacy `monthlyPayrollResults` rows emitted by POST /api/payroll. By default
 * the PDF comes from the configured TRACES gateway when FORM16_TRACES_URL is
 * set; otherwise the route renders a local working-document PDF labelled
 * `generated-pdf`. Pass `mode=working` to force the local document or
 * `mode=traces` to require the gateway (503 when unset).
 */

import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";

import { ApiError, requireAuth } from "@/lib/auth/guard";
import { form16Capability } from "@/lib/compliance/capability";
import { legacyRoute } from "@/lib/server/app-route-adapter";
import {
  buildForm16Statement,
  form16Totals,
  renderForm16Pdf,
  type Form16StatementInput,
} from "@/lib/server/form16-pdf";
import {
  form16TracesConfigured,
  issueForm16FromTraces,
} from "@/lib/server/form16-traces";


const amount = z.union([z.number(), z.string()]);

const statementSchema = z.object({
  employee: z.object({
    name: z.string().min(1),
    pan: z.string().min(1),
    designation: z.string().optional(),
    employeeCode: z.string().optional(),
  }),
  employer: z.object({
    name: z.string().min(1),
    address: z.string().optional(),
    tan: z.string().optional(),
    pan: z.string().optional(),
  }),
  fy: z.string().min(1).default("2024-25"),
  assessmentYear: z.string().min(1).default("2025-26"),
  months: z
    .array(
      z.object({
        month: z.string().min(1),
        grossSalary: amount,
        tds: amount.optional(),
        epf: amount.optional(),
        netSalary: amount.optional(),
      }),
    )
    .min(1),
  place: z.string().optional(),
});

const legacySchema = z.object({
  monthlyPayrollResults: z
    .array(
      z.object({
        employeeName: z.string().min(1),
        month: z.string().min(1),
        grossSalary: z.number(),
        tdPerMonth: z.number(),
        netSalary: z.number(),
        epfEmployee: z.number(),
        netInHand: z.number(),
        pan: z.string().optional(),
      }),
    )
    .min(1),
  employer: z
    .object({
      name: z.string().min(1),
      address: z.string().optional(),
      tan: z.string().optional(),
      pan: z.string().optional(),
    })
    .optional(),
  fy: z.string().optional(),
  assessmentYear: z.string().optional(),
});

function safeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "form16";
}

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    await requireAuth();

    const url = new URL(req.url || "http://localhost");
    const body = (req.body ?? {}) as Record<string, unknown>;
    const format = String(url.searchParams.get("format") ?? body.format ?? "pdf").toLowerCase();
    if (format !== "pdf" && format !== "json") {
      return res.status(400).json({ error: "format must be pdf or json" });
    }
    const mode = String(url.searchParams.get("mode") ?? body.mode ?? "auto").toLowerCase();
    if (mode !== "auto" && mode !== "working" && mode !== "traces") {
      return res.status(400).json({ error: "mode must be auto, working or traces" });
    }

    let input: Form16StatementInput;

    if (body.statement && typeof body.statement === "object") {
      const parsed = statementSchema.safeParse(body.statement);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.format() });
      }
      input = parsed.data;
    } else if (Array.isArray(body.monthlyPayrollResults)) {
      const parsed = legacySchema.safeParse(body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.format() });
      }
      const first = parsed.data.monthlyPayrollResults[0]!;
      input = {
        employee: { name: first.employeeName, pan: first.pan ?? "" },
        employer: parsed.data.employer ?? { name: "Employer" },
        fy: parsed.data.fy ?? "2024-25",
        assessmentYear: parsed.data.assessmentYear ?? "2025-26",
        months: parsed.data.monthlyPayrollResults.map((row) => ({
          month: row.month,
          grossSalary: row.grossSalary,
          tds: row.tdPerMonth,
          epf: row.epfEmployee,
          netSalary: row.netInHand,
        })),
      };
    } else {
      return res.status(400).json({
        error: "Provide a statement or monthlyPayrollResults.",
      });
    }

    const statement = buildForm16Statement(input);

    if (format === "json") {
      return res.status(200).json({
        success: true,
        data: { ...statement, totals: form16Totals(statement) },
        meta: {
          capability: form16Capability(),
          tracesConfigured: form16TracesConfigured(),
          workingDocument: true,
        },
      });
    }

    const filename = `form16-${safeFilename(statement.employee.name)}-FY${safeFilename(statement.fy)}.pdf`;
    const useTraces = mode !== "working" && (mode === "traces" || form16TracesConfigured());

    if (useTraces) {
      const issued = await issueForm16FromTraces(statement);
      const meta = form16Capability("traces-certificate");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("X-Ledgerly-Capability", meta.status);
      res.setHeader("X-Ledgerly-Reference-Kind", meta.referenceKind);
      res.setHeader("X-Ledgerly-Traces-Receipt", issued.receiptNumber);
      return res.status(200).send(issued.pdf);
    }

    const pdf = renderForm16Pdf(statement);
    const meta = form16Capability();
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("X-Ledgerly-Capability", meta.status);
    res.setHeader("X-Ledgerly-Reference-Kind", meta.referenceKind);
    return res.status(200).send(pdf);
  } catch (e: unknown) {
    if (e instanceof ApiError) {
      if (e.headers) {
        for (const [key, value] of Object.entries(e.headers)) res.setHeader(key, value);
      }
      return res.status(e.status).json({ error: e.message, code: e.code });
    }
    console.error("Form 16 generation error:", e);
    return res.status(500).json({ error: "Internal server error" });
  }
}

export async function POST(request: Request) {
  return legacyRoute(handler, request);
}
