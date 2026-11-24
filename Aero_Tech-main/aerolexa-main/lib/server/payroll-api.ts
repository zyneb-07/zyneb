/**
 * Shared payroll request contract.
 *
 * Both `POST /api/payroll` (legacy dispatcher) and `POST /api/payroll/calculate`
 * accept the same body. Keeping the schema and the Decimal conversion here
 * means the two endpoints cannot drift apart.
 */

import { Decimal } from "decimal.js";
import { z } from "zod";

import { calculatePayroll } from "./payroll-calculator";

export const payrollCalculateSchema = z.object({
  employeeName: z.string().min(1),
  pan: z.string().min(1),
  grossSalary: z.number().min(0),
  hra: z.number().default(0),
  specialAllowance: z.number().default(0),
  transportAllowance: z.number().default(0),
  medicalAllowance: z.number().default(0),
  professionalTax: z.number().default(0),
  epfEmployeePercent: z.number().default(12),
  epfEmployerPercent: z.number().default(12),
  employeeEsiPercent: z.number().default(1.75),
  employerEsiPercent: z.number().default(4.75),
  age: z.enum(["below-60", "senior-60", "super-senior-80"]).default("below-60"),
});

export type PayrollCalculateRequest = z.infer<typeof payrollCalculateSchema>;
export type PayrollCalculationInput = Parameters<typeof calculatePayroll>[0];

/** Convert a validated request into the calculator's Decimal input. */
export function buildPayrollInput(data: PayrollCalculateRequest): PayrollCalculationInput {
  return {
    employeeName: data.employeeName,
    pan: data.pan,
    aadhaar: "",
    grossSalary: new Decimal(data.grossSalary),
    hra: new Decimal(data.hra ?? 0),
    specialAllowance: new Decimal(data.specialAllowance ?? 0),
    transportAllowance: new Decimal(data.transportAllowance ?? 0),
    medicalAllowance: new Decimal(data.medicalAllowance ?? 0),
    professionalTax: new Decimal(data.professionalTax ?? 0),
    epfEmployeePercent: new Decimal(data.epfEmployeePercent ?? 12),
    epfEmployerPercent: new Decimal(data.epfEmployerPercent ?? 12),
    employeeEsiPercent: new Decimal(data.employeeEsiPercent ?? 1.75),
    employerEsiPercent: new Decimal(data.employerEsiPercent ?? 4.75),
    age: data.age,
  };
}
