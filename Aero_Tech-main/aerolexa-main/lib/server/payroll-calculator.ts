/** 
 * Payroll Calculator - Handles salary calculation with TDS (Tax Deducted at Source)
 * Supports Indian payroll compliance with professional tax, TDS slabs, and Form 16 generation
 */

import Decimal from 'decimal.js';

/** Indian TDS Slab Configuration for Financial Year 2024-25 */
export type TdsSlab = {
  /** Minimum taxable income for this slab */
  min: Decimal;
  /** Maximum taxable income for this slab (unlimited if not set) */
  max?: Decimal;
  /** Base tax amount for this slab */
  baseTax: Decimal;
  /** Marginal tax rate (percentage) */
  rate: Decimal;
  /** Income above which this rate applies */
  above: Decimal;
};

/** Payroll Input Data */
export type PayrollInput = {
  /** Employee name */
  employeeName: string;
  /** Employee PAN */
  pan: string;
  /** Employee Aadhaar */
  aadhaar: string;
  /** Gross salary per month */
  grossSalary: Decimal;
  /** HRA (House Rent Allowance) per month */
  hra: Decimal;
  /** Special allowance per month */
  specialAllowance: Decimal;
  /** Transport allowance per month */
  transportAllowance: Decimal;
  /** Medical allowance per month */
  medicalAllowance: Decimal;
  /** Professional tax per month */
  professionalTax: Decimal;
  /** Employee EPF contribution percentage */
  epfEmployeePercent: Decimal;
  /** Employer EPF contribution percentage */
  epfEmployerPercent: Decimal;
  /** Employee ESI contribution percentage */
  employeeEsiPercent: Decimal;
  /** Employer ESI contribution percentage */
  employerEsiPercent: Decimal;
  /** Age for TDS slab purposes (for senior citizen slabs) */
  age: 'below-60' | 'senior-60' | 'super-senior-80';
  /** Previous year TDS (if any) */
  previousYearTds?: Decimal;
};

/** TDS Calculation Result */
export type TdsCalculationResult = {
  /** Gross salary */
  grossSalary: Decimal;
  /** Total taxable income after deductions */
  taxableIncome: Decimal;
  /** Total TDS per month */
  tdPerMonth: Decimal;
  /** Total TDS per annum */
  tdPerAnnual: Decimal;
  /** Effective TDS rate (percentage) */
  effectiveRate: Decimal;
  /** Net salary (after all deductions) */
  netSalary: Decimal;
  /** Breakdown of deductions */
  deductions: {
    epfEmployee: Decimal;
    epfEmployer: Decimal;
    professionalTax: Decimal;
    esiEmployee: Decimal;
    esiEmployer: Decimal;
    tds: Decimal;
    total: Decimal;
  };
};

/** Payroll Calculation Result */
export type PayrollResult = {
  /** Employee name */
  employeeName: string;
  /** Employee PAN (carried through for Form 16 generation) */
  pan?: string;
  /** Month being calculated */
  month: string;
  /** Monthly gross salary */
  grossSalary: Decimal;
  /** Monthly TDS */
  tdPerMonth: Decimal;
  /** Monthly net salary */
  netSalary: Decimal;
  /** Monthly EPF (employee) */
  epfEmployee: Decimal;
  /** Monthly EPF (employer) */
  epfEmployer: Decimal;
  /** Monthly ESI (employee) */
  employeeEsi: Decimal;
  /** Monthly ESI (employer) */
  employerEsi: Decimal;
  /** Monthly Professional Tax */
  professionalTax: Decimal;
  /** Total deductions */
  totalDeductions: Decimal;
  /** Net in-hand salary */
  netInHand: Decimal;
};

/** Indian TDS Slabs for Financial Year 2024-25 (New Regime) */
const NEW_REGIME_SLABS: TdsSlab[] = [
  { min: new Decimal(0), max: new Decimal(300000), baseTax: new Decimal(0), rate: new Decimal(0), above: new Decimal(0) },
  { min: new Decimal(300001), max: new Decimal(600000), baseTax: new Decimal(0), rate: new Decimal(5), above: new Decimal(300000) },
  { min: new Decimal(600001), max: new Decimal(900000), baseTax: new Decimal(15000), rate: new Decimal(10), above: new Decimal(600000) },
  { min: new Decimal(900001), max: new Decimal(1200000), baseTax: new Decimal(45000), rate: new Decimal(15), above: new Decimal(900000) },
  { min: new Decimal(1200001), max: new Decimal(1500000), baseTax: new Decimal(90000), rate: new Decimal(20), above: new Decimal(1200000) },
  { min: new Decimal(1500001), max: undefined, baseTax: new Decimal(150000), rate: new Decimal(30), above: new Decimal(1500000) },
];

/** Indian TDS Slabs for Financial Year 2024-25 (Old Regime with deductions) */
const OLD_REGIME_SLABS: TdsSlab[] = [
  { min: new Decimal(0), max: new Decimal(250000), baseTax: new Decimal(0), rate: new Decimal(0), above: new Decimal(0) },
  { min: new Decimal(250001), max: new Decimal(500000), baseTax: new Decimal(0), rate: new Decimal(5), above: new Decimal(250000) },
  { min: new Decimal(500001), max: new Decimal(1000000), baseTax: new Decimal(12500), rate: new Decimal(20), above: new Decimal(500000) },
  { min: new Decimal(1000001), max: undefined, baseTax: new Decimal(112500), rate: new Decimal(30), above: new Decimal(1000000) },
];

/** Calculate TDS based on slabs */
function calculateTds(
  taxableIncome: Decimal,
  slabs: TdsSlab[]
): { td: Decimal; effectiveRate: Decimal } {
  let runningTds = new Decimal(0);
  let previousThreshold = new Decimal(0);

  for (const slab of slabs) {
    const slabMax = slab.max ?? new Decimal('Infinity');
    const taxableInThisSlab = taxableIncome.gt(previousThreshold)
      ? Decimal.min(taxableIncome, slabMax).sub(previousThreshold)
      : new Decimal(0);

    if (taxableInThisSlab.gt(new Decimal(0))) {
      const taxInThisSlab = taxableInThisSlab.mul(slab.rate).div(100);
      runningTds = runningTds.add(taxInThisSlab);
    }

    previousThreshold = slabMax;
    if (taxableIncome.lte(slabMax)) {
      break;
    }
  }

  const income = taxableIncome.isFinite() ? taxableIncome : new Decimal(0);
  const effectiveRate = income.gt(0) ? runningTds.div(income).mul(100) : new Decimal(0);

  return { td: runningTds, effectiveRate };
}

/** 
 * Calculate Full Payroll 
 * @param input Payroll calculation input data
 * @returns Complete payroll breakdown with TDS calculations
 */
export function calculatePayroll(input: PayrollInput): PayrollResult {
  // Calculate monthly taxable components
  const basicAndAllowances = input.grossSalary;
  
  // Calculate EPF contributions
  const epfEmployee = input.grossSalary.mul(input.epfEmployeePercent).div(100);
  const epfEmployer = input.grossSalary.mul(input.epfEmployerPercent).div(100);
  
  // Calculate ESI contributions
  const esiEmployee = input.grossSalary.mul(input.employeeEsiPercent).div(100);
  const esiEmployer = input.grossSalary.mul(input.employerEsiPercent).div(100);
  
  // Professional tax (fixed monthly amount)
  const professionalTax = new Decimal(input.professionalTax);
  
  // Calculate gross taxable income (after EPF employee contribution)
  const taxableIncome = input.grossSalary
    .sub(epfEmployee)
    .sub(professionalTax);
  
  // Calculate TDS using new regime slabs
  const { td: tdAmount, effectiveRate } = calculateTds(taxableIncome, NEW_REGIME_SLABS);
  
  // Calculate net in-hand salary
  const totalDeductions = epfEmployee.add(professionalTax).add(tdAmount).add(esiEmployee);
  const netInHand = input.grossSalary.sub(totalDeductions);
  
  // Determine month label
  const now = new Date();
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const monthLabel = monthNames[now.getMonth()] ?? '';
  
  const result: PayrollResult = {
    employeeName: input.employeeName,
    month: monthLabel,
    grossSalary: input.grossSalary,
    tdPerMonth: tdAmount,
    netSalary: netInHand,
    epfEmployee,
    epfEmployer,
    employeeEsi: esiEmployee,
    employerEsi: esiEmployer,
    professionalTax,
    totalDeductions,
    netInHand,
  };
  
  return result;
}

/** 
 * Calculate TDS for a given financial year and income
 * @param annualIncome Annual taxable income
 * @param regime 'new' or 'old'
 * @returns TDS calculation result
 */
export function calculateAnnualTds(
  annualIncome: Decimal,
  regime: 'new' | 'old' = 'new'
): { td: Decimal; effectiveRate: Decimal; slabs: TdsSlab[] } {
  const slabs = regime === 'new' ? NEW_REGIME_SLABS : OLD_REGIME_SLABS;
  return { ...calculateTds(annualIncome, slabs), slabs };
}

/** 
 * Generate Form 16 data structure 
 * @param payrollResults Array of monthly payroll results
 * @returns Form 16 data ready for PDF generation
 */
export function generateForm16Data(
  payrollResults: PayrollResult[]
): {
  employeeName: string;
  pan: string;
  fy: string;
  assessmentYear: string;
  grossSalary: Decimal;
  totalTds: Decimal;
  totalEpf: Decimal;
  monthlyDetails: Array<{
    month: string;
    grossSalary: Decimal;
    td: Decimal;
    netSalary: Decimal;
    epf: Decimal;
  }>;
} {
  const totalGross = payrollResults.reduce((sum, r) => sum.add(r.grossSalary), new Decimal(0));
  const totalTds = payrollResults.reduce((sum, r) => sum.add(r.tdPerMonth), new Decimal(0));
  const totalEpf = payrollResults.reduce((sum, r) => sum.add(r.epfEmployee), new Decimal(0));
  
  const fy = '2024-25';
  const assessmentYear = '2025-26';
  
  return {
    employeeName: payrollResults[0]?.employeeName || '',
    pan: payrollResults[0]?.pan || '',
    fy,
    assessmentYear,
    grossSalary: totalGross,
    totalTds,
    totalEpf,
    monthlyDetails: payrollResults.map(r => ({
      month: r.month,
      grossSalary: r.grossSalary,
      td: r.tdPerMonth,
      netSalary: r.netSalary,
      epf: r.epfEmployee,
    })),
  };
}

/** 
 * Export payroll data as CSV-ready format
 * @param results Payroll results array
 * @returns CSV string
 */
export function payrollToCsv(results: PayrollResult[]): string {
  if (results.length === 0) return '';
  
  const headers = [
    'Employee Name',
    'Month',
    'Gross Salary',
    'TDS',
    'Net Salary',
    'EPF Employee',
    'EPF Employer',
    'ESI Employee',
    'ESI Employer',
    'Professional Tax',
    'Total Deductions',
    'Net In-Hand',
  ];
  
  const rows = results.map(r => [
    r.employeeName,
    r.month,
    r.grossSalary.toString(),
    r.tdPerMonth.toString(),
    r.netSalary.toString(),
    r.epfEmployee.toString(),
    r.epfEmployer.toString(),
    r.employeeEsi.toString(),
    r.employerEsi.toString(),
    r.professionalTax.toString(),
    r.totalDeductions.toString(),
    r.netInHand.toString(),
  ]);
  
  return [headers, ...rows].map(row => row.join(',')).join('\n');
}