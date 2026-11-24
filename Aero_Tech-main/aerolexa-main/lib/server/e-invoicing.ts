/**
 * E-invoicing.
 *
 * The GSTN Invoice Registration Portal (IRP) signs an invoice with the filer's
 * DSC and returns an IRN. This application does not hold that key and this build
 * has no IRP submission adapter, so the value generated here is an *internal*
 * SHA-256 reference over the canonical invoice payload. It is deterministic,
 * suitable for internal tracking and deduplication, and explicitly labelled
 * `internal-sha256-reference`. It is never presented as a GSTN-issued IRN, and
 * no request is made to the portal.
 *
 * When an IRP adapter is added, replace `referenceKind` with `gstn-issued` and
 * store the portal's acknowledgement — the persistence and API shapes here
 * already carry both fields.
 */

import { Buffer } from "node:buffer";

import { ApiError, type AuthContext } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { calculateIRNHash, type InvoiceForIRN } from "@/lib/engine/gst-portal-integration";
import { stringifyJson } from "@/lib/json";
import { appendAuditEntry } from "@/lib/server/audit-chain";
import { requireBookAccess } from "@/lib/server/gst-invoices";

export interface EInvoiceConfig {
  gstin: string;
  username: string;
  clientId: string;
  clientSecret: string;
  evcOrDpin: string;
  portalUrl: string;
}

export function eInvoiceConfigFromEnv(): EInvoiceConfig {
  return {
    gstin: process.env.EINVOICE_GSTIN ?? "",
    username: process.env.EINVOICE_USERNAME ?? "",
    clientId: process.env.EINVOICE_CLIENT_ID ?? "",
    clientSecret: process.env.EINVOICE_CLIENT_SECRET ?? "",
    evcOrDpin: process.env.EINVOICE_EVC_OR_DPIN ?? "",
    portalUrl: process.env.EINVOICE_PORTAL_URL ?? "https://einvoice1.gst.gov.in",
  };
}

/** Credentials are present. Submission is still a separate, unimplemented step. */
export function isEInvoicePortalConfigured(config: EInvoiceConfig): boolean {
  return Boolean(config.gstin && config.username && config.clientId && config.clientSecret);
}

export interface EInvoiceSourceInvoice {
  id: string;
  bookId: string;
  invoiceNumber: string;
  invoiceDate: string;
  supplierGstin?: string | null;
  recipientGstin?: string | null;
  supplyType?: string | null;
  placeOfSupply: string;
  invoiceType?: string | null;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount: number;
  irn?: string | null;
  irnDate?: string | null;
  ackNumber?: string | null;
}

function toRupees(minorUnits: number): number {
  return Math.round(minorUnits) / 100;
}

/** Map a stored invoice (paise) to the IRN payload shape (rupees). */
export function invoiceToIrnInput(invoice: EInvoiceSourceInvoice): InvoiceForIRN {
  const isExport = invoice.invoiceType === "export";
  return {
    invoiceNumber: invoice.invoiceNumber,
    invoiceDate: invoice.invoiceDate,
    supplierGstin: invoice.supplierGstin ?? "",
    buyerGstin: invoice.recipientGstin ?? null,
    supplyType: isExport ? "EXPWOP" : invoice.recipientGstin ? "B2B" : "B2C",
    placeOfSupply: invoice.placeOfSupply,
    items: [
      {
        hsn: "000000",
        taxableValue: toRupees(invoice.taxableValue),
        cgst: toRupees(invoice.cgstAmount),
        sgst: toRupees(invoice.sgstAmount),
        igst: toRupees(invoice.igstAmount),
        cess: toRupees(invoice.cessAmount),
      },
    ],
  };
}

export interface EInvoiceReference {
  irn: string;
  irnDate: string;
  ackNumber: string | null;
  referenceKind: "internal-sha256-reference";
  portalSubmitted: false;
  portalConfigured: boolean;
  qrPayload: string;
  warnings: string[];
}

export interface GenerateReferenceOptions {
  secret: string;
  now?: Date;
  portalConfigured?: boolean;
}

/** Build the internal reference, QR payload and honest warnings for an invoice. */
export function generateEInvoiceReference(
  invoice: EInvoiceSourceInvoice,
  options: GenerateReferenceOptions,
): EInvoiceReference {
  const now = options.now ?? new Date();
  const irn = calculateIRNHash(invoiceToIrnInput(invoice), options.secret);
  const totalAmount = toRupees(
    invoice.taxableValue + invoice.cgstAmount + invoice.sgstAmount + invoice.igstAmount + invoice.cessAmount,
  );
  const qrPayload = Buffer.from(
    JSON.stringify({
      irn,
      supplierGstin: invoice.supplierGstin ?? "",
      invoiceNumber: invoice.invoiceNumber,
      invoiceDate: invoice.invoiceDate,
      totalAmount,
    }),
    "utf8",
  ).toString("base64url");

  const warnings = [
    "This IRN is an internal SHA-256 reference, not a GSTN-issued IRN.",
    "No request was sent to the GSTN IRP. Submit through the portal or an IRP adapter to obtain a GSTN IRN.",
  ];
  if (options.portalConfigured) {
    warnings.push("IRP credentials are configured, but this build has no IRP submission adapter.");
  }

  return {
    irn,
    irnDate: now.toISOString(),
    ackNumber: null,
    referenceKind: "internal-sha256-reference",
    portalSubmitted: false,
    portalConfigured: Boolean(options.portalConfigured),
    qrPayload,
    warnings,
  };
}

export interface EInvoiceStatus {
  invoiceId: string;
  invoiceNumber: string;
  irn: string | null;
  irnDate: string | null;
  ackNumber: string | null;
  status: "generated" | "not-generated";
  referenceKind: "internal-sha256-reference" | null;
}

export function resolveEInvoiceStatus(invoice: EInvoiceSourceInvoice): EInvoiceStatus {
  return {
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    irn: invoice.irn ?? null,
    irnDate: invoice.irnDate ?? null,
    ackNumber: invoice.ackNumber ?? null,
    status: invoice.irn ? "generated" : "not-generated",
    referenceKind: invoice.irn ? "internal-sha256-reference" : null,
  };
}

function secretFor(invoice: EInvoiceSourceInvoice, config: EInvoiceConfig): string {
  return (
    config.evcOrDpin ||
    process.env.EINVOICE_HASH_SECRET ||
    `${invoice.bookId}:${invoice.invoiceNumber}:${invoice.invoiceDate}`
  );
}

export interface IssuedEInvoice extends EInvoiceReference {
  invoiceId: string;
  invoiceNumber: string;
  persisted: boolean;
  alreadyGenerated: boolean;
}

/** Generate and persist the internal e-invoice reference for a stored invoice. */
export async function issueEInvoice(ctx: AuthContext, invoiceId: string): Promise<IssuedEInvoice> {
  const invoice = await prisma.gstInvoice.findFirst({ where: { id: invoiceId } });
  if (!invoice) throw new ApiError(404, "NOT_FOUND", "Invoice not found.");
  await requireBookAccess({ workspaceId: ctx.workspace.id }, invoice.bookId);

  if (invoice.irn) {
    return {
      ...resolveEInvoiceStatus(invoice),
      irn: invoice.irn,
      irnDate: invoice.irnDate ?? new Date().toISOString(),
      referenceKind: "internal-sha256-reference",
      portalSubmitted: false,
      portalConfigured: false,
      qrPayload: "",
      warnings: ["This invoice already carries an e-invoice reference."],
      persisted: true,
      alreadyGenerated: true,
    };
  }

  const config = eInvoiceConfigFromEnv();
  const reference = generateEInvoiceReference(invoice, {
    secret: secretFor(invoice, config),
    portalConfigured: isEInvoicePortalConfigured(config),
  });

  await prisma.$transaction(async (tx) => {
    await tx.gstInvoice.update({
      where: { id: invoice.id },
      data: { irn: reference.irn, irnDate: reference.irnDate },
    });
    await appendAuditEntry(tx, {
      bookId: invoice.bookId,
      entityType: "GstInvoice",
      entityId: invoice.id,
      action: "update",
      fieldChanges: stringifyJson({
        irn: reference.irn,
        referenceKind: reference.referenceKind,
        portalSubmitted: reference.portalSubmitted,
      }),
      actorId: ctx.user.id,
    });
  });

  return {
    ...reference,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    persisted: true,
    alreadyGenerated: false,
  };
}

export interface LegacyEInvoiceRequest {
  supplierGstin: string;
  invoiceNumber: string;
  invoiceDate: string;
  totalAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  hsnCode?: string;
  placeOfSupply: string;
  customerGstin?: string;
}

/**
 * Legacy `/api/e-invoicing` body (flat amounts in rupees, no stored invoice).
 * Produces the same honest internal reference without touching the database.
 */
export function buildLegacyEInvoiceReference(
  input: LegacyEInvoiceRequest,
  options: GenerateReferenceOptions,
): EInvoiceReference & { hash: string } {
  const taxTotal = input.cgstAmount + input.sgstAmount + input.igstAmount;
  const reference = generateEInvoiceReference(
    {
      id: "legacy",
      bookId: "legacy",
      invoiceNumber: input.invoiceNumber,
      invoiceDate: input.invoiceDate,
      supplierGstin: input.supplierGstin,
      recipientGstin: input.customerGstin ?? null,
      supplyType: input.customerGstin ? "inter" : "intra",
      placeOfSupply: input.placeOfSupply,
      taxableValue: Math.max(0, Math.round((input.totalAmount - taxTotal) * 100)),
      cgstAmount: Math.round(input.cgstAmount * 100),
      sgstAmount: Math.round(input.sgstAmount * 100),
      igstAmount: Math.round(input.igstAmount * 100),
      cessAmount: 0,
    },
    options,
  );
  return { ...reference, hash: reference.irn };
}
