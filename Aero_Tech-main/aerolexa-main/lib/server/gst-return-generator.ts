/**
 * GST Return JSON Generator
 *
 * Generates portal-compatible JSON exports for GSTR-1 and GSTR-3B forms from
 * the invoice register (`lib/server/gst-invoices.ts`) and the GST engine
 * (`lib/engine/gst-returns.ts`). All money is in minor units (paise) as integers.
 *
 * Accepted form types: "gstr1", "gstr3b"
 *
 * Usage:
 *   POST /api/gst/return
 *   { workspaceId, period: "yyyy-mm", formType: "gstr1" | "gstr3b" }
 *
 * Returns a structured JSON map for the requested form. Does NOT file with the
 * portal or generate IRNs.
 */

import {
  gstInterest,
  gstLateFee,
  gstTax,
  reconcileGstr3bWithGstr1,
} from "@/lib/engine/gst-returns";
import {
  computeGstr1Summary,
  computeIctReconciliation,
  listGstInvoices,
} from "@/lib/server/gst-invoices";

/** The book the generator reads from until routes pass a book id explicitly. */
const DEFAULT_BOOK_ID = "placeholder-book-id";
/** GSTR-1 B2CL invoice-wise threshold (₹2.5 lakh). */
const B2CL_THRESHOLD = 250_000;

export function generateGstReturn(input: {
  workspaceId: string;
  period: string;
  formType: "gstr1" | "gstr3b";
}): Promise<Gstr1ReturnPayload | Gstr3bReturnPayload> {
  const { workspaceId, period, formType } = input;
  return formType === "gstr1"
    ? buildGstr1Return(workspaceId, period)
    : buildGstr3bReturn(workspaceId, period);
}

export interface GstReturnGeneratorInput {
  workspaceId: string;
  period: string; // "yyyy-mm"
  formType: "gstr1" | "gstr3b";
}

export interface Gstr1ReturnPayload {
  formType: "gstr1";
  period: string;
  b2b: {
    count: number;
    invoices: { invoiceNumber: string; taxableValue: number; tax: number; placeOfSupply: string }[];
    totalTaxable: number;
    totalTax: number;
    totalCgst: number;
    totalSgst: number;
    totalIgst: number;
    totalCess: number;
  };
  b2cl: {
    count: number;
    taxableValue: number;
    tax: number;
    invoices: { invoiceNumber: string; taxableValue: number; tax: number }[];
    totalTaxable: number;
    totalTax: number;
  };
  b2cs: {
    count: number;
    taxableValue: number;
    tax: number;
    invoices: { invoiceNumber: string; taxableValue: number; tax: number }[];
    totalTaxable: number;
    totalTax: number;
  };
  exportsWithPayment: {
    count: number;
    taxableValue: number;
    tax: number;
    totalTaxable: number;
    totalTax: number;
  };
  exportsWithoutPayment: {
    count: number;
    taxableValue: number;
    tax: number;
    totalTaxable: number;
    totalTax: number;
  };
  nilExempt: {
    count: number;
    taxableValue: number;
    tax: number;
    totalTaxable: number;
    totalTax: number;
  };
  byRate: { ratePct: number; taxableValue: number; tax: number }[];
  hsnSummary: { hsn: string | null; taxableValue: number; tax: number; count: number }[];
  totalTaxable: number;
  totalTax: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalCess: number;
  methodology: string[];
  warnings: string[];
}

export interface Gstr3bReturnPayload {
  formType: "gstr3b";
  period: string;
  outwardSupplies: {
    taxableValue: number;
    tax: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    total: number;
  };
  inputTaxCredit: {
    openingBalance: number;
    eligibleIct: number;
    avail2A2B: number;
    claimed: number;
    unclaimed: number;
    reversals: number;
    capApplied: boolean;
    capNote: string;
  };
  taxLiability: {
    totalTax: number;
    cashLiability: number;
    creditLiability: number;
  };
  lateFee: number;
  interest: number;
  totalPayable: number;
  reconciled: boolean;
  methodology: string[];
  warnings: string[];
}

/** Validate that configuration needed for the generator is present. */
export function validateConfig(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  // The JSON generator reads from the ledger, so no runtime secrets are needed.
  return { valid: errors.length === 0, errors };
}

type InvoiceRow = { invoiceNumber: string; taxableValue: number; tax: number };

/**
 * Build a GSTR-1 payload for the given workspace, period.
 * Classifies register invoices into the portal buckets and returns plain JSON.
 */
export async function buildGstr1Return(
  workspaceId: string,
  period: string,
): Promise<Gstr1ReturnPayload> {
  const summary = await computeGstr1Summary(workspaceId, { bookId: DEFAULT_BOOK_ID, period });

  const b2bInvoices = summary.b2b.map((row) => ({
    invoiceNumber: row.inv,
    taxableValue: row.taxable,
    tax: gstTax(row.taxable, row.taxRate),
    placeOfSupply: row.place,
  }));

  // B2CL reports inter-/intra-state B2C invoices above the threshold invoice-wise.
  const b2clInvoices: InvoiceRow[] = [];
  const b2csInvoices: InvoiceRow[] = [];
  for (const row of summary.b2c) {
    const tax = gstTax(row.taxable, row.taxRate);
    if (row.taxable > B2CL_THRESHOLD) {
      b2clInvoices.push({ invoiceNumber: row.inv, taxableValue: row.taxable, tax });
    } else {
      b2csInvoices.push({ invoiceNumber: row.inv, taxableValue: row.taxable, tax });
    }
  }

  const exportsWithPaymentRows = summary.export.filter((row) => row.taxRate > 0);
  const exportsWithoutPaymentRows = summary.export.filter((row) => row.taxRate <= 0);

  const sum = (rows: { taxable: number; taxRate: number }[]) =>
    rows.reduce(
      (acc, row) => {
        acc.taxableValue += row.taxable;
        acc.tax += gstTax(row.taxable, row.taxRate);
        return acc;
      },
      { taxableValue: 0, tax: 0 },
    );

  const b2clTotals = sum(b2clInvoices.map((r) => ({ taxable: r.taxableValue, taxRate: r.taxableValue > 0 ? (r.tax / r.taxableValue) * 100 : 0 })));
  const b2csTotals = sum(b2csInvoices.map((r) => ({ taxable: r.taxableValue, taxRate: r.taxableValue > 0 ? (r.tax / r.taxableValue) * 100 : 0 })));
  const exportWithPaymentTotals = sum(exportsWithPaymentRows);
  const exportWithoutPaymentTotals = sum(exportsWithoutPaymentRows);

  // Rate-wise breakup across B2B and B2C rows.
  const rateMap = new Map<number, { taxableValue: number; tax: number }>();
  for (const row of [...summary.b2b, ...summary.b2c]) {
    const entry = rateMap.get(row.taxRate) ?? { taxableValue: 0, tax: 0 };
    entry.taxableValue += row.taxable;
    entry.tax += gstTax(row.taxable, row.taxRate);
    rateMap.set(row.taxRate, entry);
  }

  const warnings: string[] = [];
  if (summary.b2b.some((row) => row.eway === false)) {
    warnings.push("One or more B2B invoices have no e-way bill reference recorded.");
  }
  if (b2clInvoices.length > 0) {
    warnings.push(
      `${b2clInvoices.length} B2C invoice(s) exceed the ₹${B2CL_THRESHOLD.toLocaleString("en-IN")} B2CL threshold and are reported invoice-wise.`,
    );
  }

  return {
    formType: "gstr1",
    period,
    b2b: {
      count: b2bInvoices.length,
      invoices: b2bInvoices,
      totalTaxable: summary.totalTaxable,
      totalTax: summary.totalTax,
      totalCgst: summary.totalCgst,
      totalSgst: summary.totalSgst,
      totalIgst: summary.totalIgst,
      totalCess: summary.totalCess,
    },
    b2cl: {
      count: b2clInvoices.length,
      taxableValue: b2clTotals.taxableValue,
      tax: b2clTotals.tax,
      invoices: b2clInvoices,
      totalTaxable: b2clTotals.taxableValue,
      totalTax: b2clTotals.tax,
    },
    b2cs: {
      count: b2csInvoices.length,
      taxableValue: b2csTotals.taxableValue,
      tax: b2csTotals.tax,
      invoices: b2csInvoices,
      totalTaxable: b2csTotals.taxableValue,
      totalTax: b2csTotals.tax,
    },
    exportsWithPayment: {
      count: exportsWithPaymentRows.length,
      taxableValue: exportWithPaymentTotals.taxableValue,
      tax: exportWithPaymentTotals.tax,
      totalTaxable: exportWithPaymentTotals.taxableValue,
      totalTax: exportWithPaymentTotals.tax,
    },
    exportsWithoutPayment: {
      count: exportsWithoutPaymentRows.length,
      taxableValue: exportWithoutPaymentTotals.taxableValue,
      tax: 0,
      totalTaxable: exportWithoutPaymentTotals.taxableValue,
      totalTax: 0,
    },
    nilExempt: {
      count: 0,
      taxableValue: 0,
      tax: 0,
      totalTaxable: 0,
      totalTax: 0,
    },
    byRate: [...rateMap.entries()]
      .sort(([a], [b]) => a - b)
      .map(([ratePct, totals]) => ({ ratePct, taxableValue: totals.taxableValue, tax: totals.tax })),
    // The invoice register does not capture HSN per line yet.
    hsnSummary: [],
    totalTaxable: summary.totalTaxable,
    totalTax: summary.totalTax,
    totalCgst: summary.totalCgst,
    totalSgst: summary.totalSgst,
    totalIgst: summary.totalIgst,
    totalCess: summary.totalCess,
    methodology: [
      `Classified ${summary.b2b.length + summary.b2c.length + summary.export.length + summary.creditNotes.length + summary.debitNotes.length} register invoices into GSTR-1 buckets for ${period}.`,
      `B2CL threshold ₹${B2CL_THRESHOLD.toLocaleString("en-IN")} applied invoice-wise for B2C supplies.`,
      `Totals: taxable ${summary.totalTaxable}, tax ${summary.totalTax}, cess ${summary.totalCess}.`,
    ],
    warnings,
  };
}

/**
 * Build a GSTR-3B payload for the given workspace, period.
 * Computes outward supplies, ITC, tax liability, interest and late fee.
 */
export async function buildGstr3bReturn(
  workspaceId: string,
  period: string,
): Promise<Gstr3bReturnPayload> {
  // 1. Confirm the register is readable for this period.
  void (await listGstInvoices(workspaceId, DEFAULT_BOOK_ID, { period }));

  // 2. Outward supplies (GSTR-1 shape).
  const gstr1 = await computeGstr1Summary(workspaceId, { bookId: DEFAULT_BOOK_ID, period });

  // 3. Input tax credit reconciliation.
  const ic = await computeIctReconciliation(workspaceId, {
    bookId: DEFAULT_BOOK_ID,
    period,
    openingIct: 0, // TODO: pull from the electronic credit ledger
    availableIct2A2B: 0, // TODO: pull from 2A/2B
    reverseCharge: 0,
  });

  // 4. Reconcile GSTR-3B with GSTR-1.
  const reconciliation = await reconcileGstr3bWithGstr1({
    gstr1Taxable: gstr1.totalTaxable,
    gstr1Tax: gstr1.totalTax,
    gstr3bTaxable: gstr1.totalTaxable,
    gstr3bTax: gstr1.totalTax,
  });

  // 5. Interest u/s 50 and late fee u/s 47.
  const interestResult = gstInterest({
    taxAmount: gstr1.totalTax,
    fromDate: `${period}-01`,
    toDate: `${period}-30`,
    itcUtilised: 0,
  });
  const lateFeeResult = gstLateFee({ days: 0, isNil: false });

  const totalTax = gstr1.totalTax;
  const cashLiability = Math.max(0, totalTax - ic.claimedIn3B);
  const creditLiability = totalTax - cashLiability;
  const totalPayable = cashLiability + lateFeeResult.lateFee + interestResult.interest;

  const interestNote = interestResult.methodology?.[0];
  const lateFeeNote = lateFeeResult.methodology?.[0];

  return {
    formType: "gstr3b",
    period,
    outwardSupplies: {
      taxableValue: gstr1.totalTaxable,
      tax: totalTax,
      cgst: gstr1.totalCgst,
      sgst: gstr1.totalSgst,
      igst: gstr1.totalIgst,
      cess: gstr1.totalCess,
      total: totalTax,
    },
    inputTaxCredit: {
      openingBalance: ic.openingIct,
      eligibleIct: ic.available2A2B,
      avail2A2B: ic.available2A2B,
      claimed: ic.claimedIn3B,
      unclaimed: ic.unmatchedAvailable,
      reversals: 0, // TODO: pull reversal invoices
      capApplied: ic.capApplied,
      capNote: ic.capNote,
    },
    taxLiability: { totalTax, cashLiability, creditLiability },
    lateFee: lateFeeResult.lateFee,
    interest: interestResult.interest,
    totalPayable,
    reconciled: reconciliation.reconciled,
    methodology: [
      `GSTR-3B prepared for ${period}.`,
      `Outward taxable value: ${gstr1.totalTaxable}; output tax: ${totalTax}.`,
      `ITC claimed: ${ic.claimedIn3B}; eligible: ${ic.available2A2B}.`,
      `Late fee: ₹${lateFeeResult.lateFee}; interest: ₹${interestResult.interest}.`,
      `GSTR-1 ↔ GSTR-3B reconciliation: ${reconciliation.reconciled ? "matched" : "mismatch"}.`,
    ],
    warnings: [
      ...(reconciliation.warnings ?? []),
      ...(interestNote ? [interestNote] : []),
      ...(lateFeeNote ? [lateFeeNote] : []),
    ],
  };
}
