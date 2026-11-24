import { captureMobileInvoice, extractInvoiceFields } from "@/lib/server/mobile-capture";

const OCR_TEXT = `Sharma Traders Pvt Ltd
GSTIN: 27ABCDE1234F1Z5
Tax Invoice No: INV-204
Date: 05/04/2026
HSN 8471
Taxable Value: 12,500.00
CGST @9%: 1,125.00
SGST @9%: 1,125.00
Total: 14,750.00`;

describe("mobile invoice capture", () => {
  it("extracts invoice fields from device OCR text", () => {
    const { values, confidence, issues } = extractInvoiceFields(OCR_TEXT);

    expect(values.invoiceNumber).toBe("INV-204");
    expect(values.invoiceDate).toBe("2026-04-05");
    expect(values.supplierGstin).toBe("27ABCDE1234F1Z5");
    expect(values.taxableValue).toBe(1250000);
    expect(values.cgstAmount).toBe(112500);
    expect(values.sgstAmount).toBe(112500);
    expect(values.totalAmount).toBe(1475000);
    expect(values.hsnSac).toBe("8471");
    expect(values.vendorName).toBe("Sharma Traders Pvt Ltd");
    expect(confidence).toBe(100);
    expect(issues).toEqual([]);
  });

  it("reports missing fields instead of inventing them", () => {
    const { values, confidence, issues } = extractInvoiceFields("random text");

    expect(values.invoiceNumber).toBeNull();
    expect(values.invoiceDate).toBeNull();
    expect(values.taxableValue).toBeNull();
    expect(confidence).toBe(0);
    expect(issues.length).toBeGreaterThan(0);
  });

  it("rejects photo-only capture with a 422", async () => {
    await expect(captureMobileInvoice({} as never, { ocrText: "   " })).rejects.toMatchObject({
      status: 422,
      code: "OCR_REQUIRED",
    });
  });
});
