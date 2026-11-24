/**
 * Payroll calculation endpoint (payroll v1).
 *
 * POST /api/payroll/calculate - monthly gross-to-net with statutory deductions
 *
 * Shares its request contract with POST /api/payroll so both paths calculate
 * identically.
 */

import type { NextApiRequest, NextApiResponse } from "next";

import { ApiError, requireAuth } from "@/lib/auth/guard";
import { payrollCapability } from "@/lib/compliance/capability";
import { legacyRoute } from "@/lib/server/app-route-adapter";
import { buildPayrollInput, payrollCalculateSchema } from "@/lib/server/payroll-api";
import { calculatePayroll } from "@/lib/server/payroll-calculator";


async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    await requireAuth();

    const parsed = payrollCalculateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.format() });
    }

    const result = calculatePayroll(buildPayrollInput(parsed.data));
    return res.status(200).json({
      success: true,
      data: result,
      meta: { capability: payrollCapability() },
      message: "Payroll calculated successfully",
    });
  } catch (e: unknown) {
    if (e instanceof ApiError) {
      return res.status(e.status).json({ error: e.message });
    }
    console.error("Payroll calculation error:", e);
    return res.status(500).json({ error: "Internal server error" });
  }
}

export async function POST(request: Request) {
  return legacyRoute(handler, request);
}
