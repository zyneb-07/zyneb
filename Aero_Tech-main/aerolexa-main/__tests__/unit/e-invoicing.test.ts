import {
  buildLegacyEInvoiceReference,
  generateEInvoiceReference,
  invoiceToIrnInput,
  resolveEInvoiceStatus,
  type EInvoiceSourceInvoice,
} from "@/lib/server/e-invoicing";

const invoice: EInvoiceSourceInvoice = {
  id: "inv_1",
  bookId: "book_1",
  invoiceNumber: "INV-001",
  invoiceDate: "2026-04-01",
  supplierGstin: "27ABCDE1234F1Z5",
  recipientGstin: "27ABCDE1234F1Z5",
  supplyType: "intra",
  placeOfSupply: "27",
  invoiceType: "b2b",
  taxableValue: 100000,
  cgstAmount: 9000,
  sgstAmount: 9000,
  igstAmount: 0,
  cessAmount: 0,
  irn: null,
  irnDate: null,
  ackNumber: null,
};

describe("e-invoicing", () => {
  it("maps stored minor units to the rupee IRN payload", () => {
    const input = invoiceToIrnInput(invoice);

    expect(input.supplyType).toBe("B2B");
    expect(input.items[0]!.taxableValue).toBe(1000);
    expect(input.items[0]!.cgst).toBe(90);
    expect(input.items[0]!.sgst).toBe(90);
  });

  it("generates a deterministic 40-character internal reference", () => {
    const first = generateEInvoiceReference(invoice, {
      secret: "shared-secret",
      now: new Date("2026-04-02T00:00:00.000Z"),
    });
    const second = generateEInvoiceReference(invoice, {
      secret: "shared-secret",
      now: new Date("2026-04-03T00:00:00.000Z"),
    });

    expect(first.irn).toHaveLength(40);
    expect(first.irn).toBe(second.irn);
    expect(first.irnDate).toBe("2026-04-02T00:00:00.000Z");
    expect(first.ackNumber).toBeNull();
    expect(first.referenceKind).toBe("internal-sha256-reference");
    expect(first.portalSubmitted).toBe(false);
    expect(first.qrPayload.length).toBeGreaterThan(0);
    expect(first.warnings.join(" ")).toContain("not a GSTN-issued IRN");
  });

  it("reports whether an invoice already carries a reference", () => {
    expect(resolveEInvoiceStatus(invoice).status).toBe("not-generated");
    expect(resolveEInvoiceStatus(invoice).referenceKind).toBeNull();

    const signed = resolveEInvoiceStatus({ ...invoice, irn: "REF-1", irnDate: "2026-04-02" });
    expect(signed.status).toBe("generated");
    expect(signed.referenceKind).toBe("internal-sha256-reference");
  });

  it("builds the legacy reference without claiming portal acceptance", () => {
    const reference = buildLegacyEInvoiceReference(
      {
        supplierGstin: "27ABCDE1234F1Z5",
        invoiceNumber: "INV-LEGACY",
        invoiceDate: "2026-04-01",
        totalAmount: 1180,
        cgstAmount: 90,
        sgstAmount: 90,
        igstAmount: 0,
        placeOfSupply: "27",
      },
      { secret: "shared-secret" },
    );

    expect(reference.irn).toHaveLength(40);
    expect(reference.hash).toBe(reference.irn);
    expect(reference.portalSubmitted).toBe(false);
  });
});
