/** 
 * Payroll API Route - Handles salary calculation and Form 16 generation
 * POST /api/payroll/calculate - Calculate monthly payroll with TDS
 * POST /api/payroll/form-16 - Generate Form 16 data
 */

import { Decimal } from 'decimal.js';
import type { NextApiRequest, NextApiResponse } from 'next';
import { z } from 'zod';

import { ApiError, requireAuth } from '@/lib/auth/guard';
import { form16Capability, payrollCapability } from '@/lib/compliance/capability';
import { prisma } from '@/lib/db';
import { legacyRoute } from "@/lib/server/app-route-adapter";
import { calculatePayroll, generateForm16Data, type PayrollResult } from '@/lib/server/payroll-calculator';


const calculateSchema = z.object({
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
  age: z.enum(['below-60', 'senior-60', 'super-senior-80']).default('below-60'),
});

const form16Schema = z.object({
  monthlyPayrollResults: z.array(z.object({
    employeeName: z.string().min(1),
    month: z.string(),
    grossSalary: z.number(),
    tdPerMonth: z.number(),
    netSalary: z.number(),
    epfEmployee: z.number(),
    epfEmployer: z.number(),
    employeeEsi: z.number(),
    employerEsi: z.number(),
    professionalTax: z.number(),
    totalDeductions: z.number(),
    netInHand: z.number(),
  })),
});

async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  // Auth check
  const authResult = await requireAuth();
  // requireAuth throws ApiError(401) when not authenticated, no NextResponse check needed

  if (req.method === 'POST') {
    // Determine which POST endpoint
    if (req.body?.monthlyPayrollResults) {
      return await handleForm16(req, res);
    }
    return await handleCalculate(req, res);
  }

  if (req.method === 'GET') {
    return handleSlabs(req, res);
  }

  res.status(405).json({ error: 'Method not allowed' });
}

async function handleCalculate(
  req: NextApiRequest,
  res: NextApiResponse
) {
  try {
    const result = calculateSchema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({ error: result.error.format() });
    }

    const payrollInput = {
      employeeName: result.data.employeeName,
      pan: result.data.pan,
      aadhaar: '', // Will be populated from user profile
      grossSalary: new Decimal(result.data.grossSalary),
      hra: new Decimal(result.data.hra ?? 0),
      specialAllowance: new Decimal(result.data.specialAllowance ?? 0),
      transportAllowance: new Decimal(result.data.transportAllowance ?? 0),
      medicalAllowance: new Decimal(result.data.medicalAllowance ?? 0),
      professionalTax: new Decimal(result.data.professionalTax ?? 0),
      epfEmployeePercent: new Decimal(result.data.epfEmployeePercent ?? 12),
      epfEmployerPercent: new Decimal(result.data.epfEmployerPercent ?? 12),
      employeeEsiPercent: new Decimal(result.data.employeeEsiPercent ?? 1.75),
      employerEsiPercent: new Decimal(result.data.employerEsiPercent ?? 4.75),
      age: result.data.age,
    };

    const payrollResult = calculatePayroll(payrollInput);

    return res.status(200).json({
      success: true,
      data: payrollResult,
      meta: { capability: payrollCapability() },
      message: 'Payroll calculated successfully',
    });
  } catch (e: any) {
    console.error('Payroll calculation error:', e);
    if (e instanceof ApiError) {
      return res.status(e.status).json({ error: e.message });
    }
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function handleForm16(
  req: NextApiRequest,
  res: NextApiResponse
) {
  try {
    const result = form16Schema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({ error: result.error.format() });
    }

    const payrollResults: PayrollResult[] = result.data.monthlyPayrollResults.map((row) => ({
      employeeName: row.employeeName,
      month: row.month,
      grossSalary: new Decimal(row.grossSalary),
      tdPerMonth: new Decimal(row.tdPerMonth),
      netSalary: new Decimal(row.netSalary),
      epfEmployee: new Decimal(row.epfEmployee),
      epfEmployer: new Decimal(row.epfEmployer),
      employeeEsi: new Decimal(row.employeeEsi),
      employerEsi: new Decimal(row.employerEsi),
      professionalTax: new Decimal(row.professionalTax),
      totalDeductions: new Decimal(row.totalDeductions),
      netInHand: new Decimal(row.netInHand),
    }));

    const form16Data = generateForm16Data(payrollResults);

    return res.status(200).json({
      success: true,
      data: form16Data,
      meta: { capability: form16Capability() },
      message: 'Form 16 data generated successfully',
    });
  } catch (e: any) {
    console.error('Form 16 generation error:', e);
    if (e instanceof ApiError) {
      return res.status(e.status).json({ error: e.message });
    }
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function handleSlabs(
  req: NextApiRequest,
  res: NextApiResponse
) {
  try {
    const newRegimeSlabs = [
      { range: '0 - 3,00,000', rate: '0%', description: 'No tax' },
      { range: '3,00,001 - 6,00,000', rate: '5%', description: 'Basic rate' },
      { range: '6,00,001 - 9,00,000', rate: '10%', description: 'Mid rate' },
      { range: '9,00,001 - 12,00,000', rate: '15%', description: 'High rate' },
      { range: '12,00,001 - 15,00,000', rate: '20%', description: 'Very high rate' },
      { range: 'Above 15,00,000', rate: '30%', description: 'Max rate' },
    ];

    const oldRegimeSlabs = [
      { range: '0 - 2,50,000', rate: '0%', description: 'No tax' },
      { range: '2,50,001 - 5,00,000', rate: '5%', description: 'Basic rate' },
      { range: '5,00,001 - 10,00,000', rate: '20%', description: 'High rate' },
      { range: 'Above 10,00,000', rate: '30%', description: 'Max rate' },
    ];

    return res.status(200).json({
      newRegime: newRegimeSlabs,
      oldRegime: oldRegimeSlabs,
      defaultRegime: 'new',
    });
  } catch (e: any) {
    console.error('Payroll slabs error:', e);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function GET(request: Request) {
  return legacyRoute(handler, request);
}
export async function POST(request: Request) {
  return legacyRoute(handler, request);
}
