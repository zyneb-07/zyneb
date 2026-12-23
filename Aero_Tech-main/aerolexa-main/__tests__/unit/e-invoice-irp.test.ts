import { describe, expect, it } from "@jest/globals";

import { eInvoiceCapability } from "@/lib/compliance/capability";
import type { FilingReceipt } from "@/lib/engine/filing/types";
import {
  eInvoiceFromReceipt,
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

function receipt(overrides: Partial<FilingReceipt>): FilingReceipt {
  return {
    provider: "live",
    channel: "irp-irn",
    status: "filed",
    token: "once-token",
    reference: "IRN",
    irn: "IRN-LIVE",
    ackNumber: "ACK-1",
    ackDate: "2026-04-02T00:00:00.000Z",
    portalMessage: null,
    submittedAt: "2026-04-02T00:00:00.000Z",
    digest: "abc",
    httpStatus: 200,
    ...overrides,
  };
}

describe("e-invoice IRP gateway mapping", () => {
  it("labels a live IRP receipt as gstn-issued with its acknowledgement", () => {
    const ref = eInvoiceFromReceipt(invoice, receipt({}));

    expect(ref.irn).toBe("IRN-LIVE");
    expect(ref.ackNumber).toBe("ACK-1");
    expect(ref.referenceKind).toBe("gstn-issued");
    expect(ref.portalSubmitted).toBe(true);
    expect(ref.warnings.join(" ")).toContain("Verify the IRN");

    const capability = eInvoiceCapability(ref.referenceKind);
    expect(capability.status).toBe("live");
    expect(capability.simulated).toBe(false);
  });

  it("never claims portal submission for a simulation receipt", () => {
    const ref = eInvoiceFromReceipt(
      invoice,
      receipt({
        provider: "simulation",
        irn: "IRN-SIM",
        ackNumber: "NAPR123",
        portalMessage: "Simulation only — no GSTN IRP was contacted.",
      }),
    );

    expect(ref.irn).toBe("IRN-SIM");
    expect(ref.ackNumber).toBeNull();
    expect(ref.referenceKind).toBe("simulated-irn");
    expect(ref.portalSubmitted).toBe(false);
    expect(ref.warnings.join(" ")).toContain("No request was sent to the GSTN IRP");

    const capability = eInvoiceCapability(ref.referenceKind);
    expect(capability.status).toBe("simulation");
    expect(capability.simulated).toBe(true);
  });

  it("resolves a stored IRN with an acknowledgement as gstn-issued", () => {
    const status = resolveEInvoiceStatus({
      ...invoice,
      irn: "IRN-LIVE",
      irnDate: "2026-04-02T00:00:00.000Z",
      ackNumber: "ACK-1",
    });
    expect(status.referenceKind).toBe("gstn-issued");
  });

  it("keeps an IRN without an acknowledgement as an internal reference", () => {
    const status = resolveEInvoiceStatus({
      ...invoice,
      irn: "REF-1",
      irnDate: "2026-04-02T00:00:00.000Z",
    });
    expect(status.referenceKind).toBe("internal-sha256-reference");
  });
});
