/**
 * Potential ITC-Related Exceptions Report Template
 * 
 * Template #6 of 10 (Phase 4: Professional Reporting)
 * 
 * Generates a report of potential ITC exceptions under s17(5) blocked categories
 * with rule 37 exposure.
 */

import { ItcVerdict } from "@/lib/engine/gstr-2b-itc";
import { BlockedItcCategory } from "@/lib/engine/gstr-2b-itc";
import { BLOCKED_ITC_LABELS } from "@/lib/reports/potential-itc-exceptions";
import { ReconciledInvoice } from "@/lib/engine/gstr-2b-itc";

/** Potential ITC Exceptions - Complete Report Schema */
export interface PotentialItcExceptions {
  reconciliationId: string;
  generatedAt: string; // ISO format date-time
  exceptions: ItcException[];
  summary: ItcExceptionsSummary;
  disclaimers: {
    notStatutoryFiling: string;
    evidenceBasedOnly: string;
    ITCEligibilityNotConfirmed: string;
    s17Exposure: string;
  };
}

/** Individual ITC exception */
interface ItcException {
  key: string;
  invoiceNumber: string;
  supplierName: string | null;
  verdict: ItcVerdict;
  blockedCategory: BlockedItcCategory;
  blockedLabel: string;
  s17Subsection: "s17(5)(a)" | "s17(5)(b)(i)" | "s17(5)(b)(ii)" | "s17(5)(b)(iii)" | "s17(5)(b)(iv)" | "s17(5)(b)(v)" | "s17(5)(c)" | "s17(5)(d)" | "s17(5)(e)" | "s17(5)(f)" | "s17(5)(g)" | "s17(5)(h)" | "s17(5)(i)" | "s17(5)(j)" | "s17(5)(k)" | "s17(5)(l)";
  rationale: string;
  recommendation: "claim-ITC-with-caution" | "do-not-claim" | "requires-review";
  engagementAction: "reviewed" | "approved" | "rejected" | "pending";
}

/** Exceptions summary */
interface ItcExceptionsSummary {
  totalExceptions: number;
  byBlockCategory: Record<BlockedItcCategory, number>;
  totalBlockedTax: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
  ITCIfOverridden: {
    taxableValue: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
  };
}

/**
 * Generate a Potential ITC-Related Exceptions report
 * 
 * @param invoices - Array of ReconciledInvoice from the engine
 * @param snapshotId - The snapshot ID for evidence reference
 * @returns Complete PotentialItcExceptions object
 */
export function generatePotentialItcExceptions(
  invoices: ReconciledInvoice[],
  snapshotId: string
): PotentialItcExceptions => {
  // Filter to blocked or potentially-blocked invoices
  const exceptionInvoices = invoices.filter(
    (invoice) =>
      invoice.verdict === "matched-blocked" ||
      invoice.verdict === "amount-mismatch" ||
      (invoice.blockedCategory &&
        invoice.verdict !== "matched-eligible" &&
        invoice.verdict !== "matched-eligible-rcm")
  );

  // Build exception records
  const exceptions = exceptionInvoices.map((invoice) => {
    const blockedCategory = invoice.blockedCategory
      ? (invoice.blockedCategory as BlockedItcCategory)
      : "composition-dealer" as BlockedItcCategory;

    const rationale = generateExceptionRationale(invoice, blockedCategory);

    return {
      key: invoice.key,
      invoiceNumber: invoice.invoiceNumber,
      supplierName: invoice.supplierName,
      verdict: invoice.verdict as ItcVerdict,
      blockedCategory,
      blockedLabel:
        BLOCKED_ITC_LABELS[blockedCategory] || blockedCategory,
      s17Subsection: getS17Subsection(blockedCategory),
      rationale,
      recommendation: getRecommendation(blockedCategory),
      engagementAction: "pending",
    };
  });

  // Summary statistics
  const byBlockCategory: Record<BlockedItcCategory, number> = {
    "motor-vehicle-seating-13-or-less": 0,
    "vessels-aircraft": 0,
    "food-and-beverages": 0,
    "beauty-treatment": 0,
    "membership-of-club": 0,
    "life-health-insurance": 0,
    "travel-benefits-employees": 0,
    "works-contract-immovable": 0,
    "construction-immovable": 0,
    "composition-dealer": 0,
    "non-resident-import": 0,
    "personal-consumption": 0,
    "gifts-free-samples": 0,
    "lost-stolen-destroyed": 0,
    "tax-paid-u/s-74-129-130": 0,
    csr: 0,
    "goods-services-rental-repair-subcontracted": 0,
  };

  let totalBlockedTaxIgst = 0;
  let totalBlockedTaxCgst = 0;
  let totalBlockedTaxSgst = 0;
  let totalBlockedTaxCess = 0;
  let ITCIfOverriddenIgst = 0;
  let ITCIfOverriddenCgst = 0;
  let ITCIfOverriddenSgst = 0;
  let ITCIfOverriddenCess = 0;

  for (const invoice of exceptionInvoices) {
    const category = invoice.blockedCategory
      ? (invoice.blockedCategory as BlockedItcCategory)
      : "composition-dealer";

    byBlockCategory[category] = (byBlockCategory[category] || 0) + 1;

    const tv = invoice.twoB?.taxableValue || 0;
    totalBlockedTaxIgst += invoice.twoB?.igst || 0;
    totalBlockedTaxCgst += invoice.twoB?.cgst || 0;
    totalBlockedTaxSgst += invoice.twoB?.sgst || 0;
    totalBlockedTaxCess += invoice.twoB?.cess || 0;

    // If overridden, add to overridden totals
    // (In a real system, this would check audit log for override actions)
    ITCIfOverriddenIgst += invoice.twoB?.igst || 0;
    ITCIfOverriddenCgst += invoice.twoB?.cgst || 0;
    ITCIfOverriddenSgst += invoice.twoB?.sgst || 0;
    ITCIfOverriddenCess += invoice.twoB?.cess || 0;
  }

  return {
    reconciliationId: snapshotId,
    generatedAt: new Date().toISOString(),
    exceptions,
    summary: {
      totalExceptions: exceptionInvoices.length,
      byBlockCategory,
      totalBlockedTax: {
        taxableValue: 0, // would need full taxableValue from invoices
        igst: totalBlockedTaxIgst,
        cgst: totalBlockedTaxCgst,
        sgst: totalBlockedTaxSgst,
        cess: totalBlockedTaxCess,
      },
      ITCIfOverridden: {
        taxableValue: 0,
        igst: ITCIfOverriddenIgst,
        cgst: ITCIfOverriddenCgst,
        sgst: ITCIfOverriddenSgst,
        cess: ITCIfOverriddenCess,
      },
    },
    disclaimers: {
      notStatutoryFiling:
        "This is not a statutory GST filing. The engine output is for analytical and reconciliation purposes only and does not constitute an official GSTN result. Final filing must be done through the GST portal.",
      evidenceBasedOnly:
        "ITC eligibility is not confirmed. This report presents computed evidence and verdicts based on matching logic and tolerance configuration. Tax eligibility determination is a statutory function and must be assessed by a qualified tax professional.",
      ITCEligibilityNotConfirmed:
        "ITC eligibility is not confirmed for any invoices with blocked categories under s17(5). The exposure shown is potential only and must be verified by a qualified tax professional before claiming ITC on blocked categories.",
      s17Exposure:
        "Exposure under section 17(5) of the CGST Act, 2017 applies where ITC is claimed on blocked categories. If ITC is claimed on blocked inputs, the taxpayer may be required to pay tax plus interest under the relevant provisions. This report identifies potential exposure but does not confirm liability.",
    },
  };
};

/** Generate explanatory rationale for an ITC exception */
function generateExceptionRationale(
  invoice: ReconciledInvoice,
  blockedCategory: BlockedItcCategory
): string {
    const category = blockedCategory;
    switch (category) {
      case "motor-vehicle-seating-13-or-less":
        return "ITC blocked under s17(5)(a) - Motor vehicles constitute blocked input tax credit. ITC on motor vehicles is not available under GST law regardless of business use proportion.";
      case "vessels-aircraft":
        return "ITC blocked under s17(5)(ab) - Vessels and aircraft are blocked input tax categories. ITC available only for business purposes proportionate to use.";
      case "food-and-beverages":
        return "ITC blocked under s17(5)(b)(i) - Food and beverages, including outdoor catering, are blocked input tax credits per GST law.";
      case "beauty-treatment":
        return "ITC blocked under s17(5)(b)(ii) - Beauty treatments and cosmetic surgery are blocked input tax credits. ITC not available for personal consumption services.";
      case "membership-of-club":
        return "ITC blocked under s17(5)(b)(iii) - Club and health & fitness memberships are blocked input tax credits. ITC not available for personal recreation.";
      case "life-health-insurance":
        return "ITC blocked under s17(5)(b)(iv) - Life and health insurance premiums are blocked input tax credits. ITC not available on personal insurance policies.";
      case "travel-benefits-employees":
        return "ITC blocked under s17(5)(b)(v) - Employee travel benefits are blocked input tax credits. ITC not available on personal or mixed-use travel.";
      case "works-contract-immovable":
        return "ITC blocked under s17(5)(c) - Works contract for immovable property has restricted ITC availability. ITC available only on services portion.";
      case "construction-immovable":
        return "ITC blocked under s17(5)(d) - Construction of immovable property is fully blocked. No ITC available on construction services.";
      case "composition-dealer":
        return "ITC blocked under s17(5)(e) - Composition dealers are explicitly excluded from claiming ITC under the composition levy scheme.";
      case "non-resident-import":
        return "ITC blocked under s17(5)(f) - Non-resident taxable persons importing goods have restricted ITC availability. ITC available only for business-use proportion.";
      case "personal-consumption":
        return "ITC blocked under s17(5)(g) - Goods used for personal consumption have no ITC available under GST law.";
      case "gifts-free-samples":
        return "ITC blocked under s17(5)(h) - Gifts and free samples are blocked input tax credits. ITC not available on promotional items.";
      case "lost-stolen-destroyed":
        return "ITC blocked under s17(5)(i) - Goods lost, stolen, destroyed, or written off have no ITC available. ITC reversed at time of write-off.";
      case "tax-paid-u/s-74-129-130":
        return "ITC blocked under s17(5)(j) - Tax paid under section 74/129/130 has specific ITC reversal requirements. ITC reversal required as per the specific section.";
      case csr:
        return "ITC blocked under s17(5)(k) - CSR expenditure is blocked input tax credit. ITC not available on corporate social responsibility spending.";
      case "goods-services-rental-repair-subcontracted":
        return "ITC blocked under s17(5)(l) - Goods, services where owner's ITC is blocked, and goods on hire/lease/repair/subcontract have restricted ITC. ITC available only on proportionate business use.";
      default:
        return "ITC blocked under s17(5) - Input tax credit blocked based on category classification. Specific sub-section applies based on blocked category.";
    }
  }

/** Get s17(5) subsection based on blocked category */
function getS17Subsection(blockedCategory: BlockedItcCategory): string {
    const mapping: Record<BlockedItcCategory, string> = {
      "motor-vehicle-seating-13-or-less": "s17(5)(a)",
      "vessels-aircraft": "s17(5)(ab)",
      "food-and-beverages": "s17(5)(b)(i)",
      "beauty-treatment": "s17(5)(b)(ii)",
      "membership-of-club": "s17(5)(b)(iii)",
      "life-health-insurance": "s17(5)(b)(iv)",
      "travel-benefits-employees": "s17(5)(b)(v)",
      "works-contract-immovable": "s17(5)(c)",
      "construction-immovable": "s17(5)(d)",
      "composition-dealer": "s17(5)(e)",
      "non-resident-import": "s17(5)(f)",
      "personal-consumption": "s17(5)(g)",
      "gifts-free-samples": "s17(5)(h)",
      "lost-stolen-destroyed": "s17(5)(i)",
      "tax-paid-u/s-74-129-130": "s17(5)(j)",
      csr: "s17(5)(k)",
      "goods-services-rental-repair-subcontracted": "s17(5)(l)",
    };
    return mapping[blockedCategory] || "s17(5)";
  }

/** Get recommendation based on blocked category */
function getRecommendation(blockedCategory: BlockedItcCategory): "claim-ITC-with-caution" | "do-not-claim" | "requires-review" {
    const mapping: Record<BlockedItcCategory, "claim-ITC-with-caution" | "do-not-claim" | "requires-review"> = {
      "motor-vehicle-seating-13-or-less": "do-not-claim",
      "vessels-aircraft": "do-not-claim",
      "food-and-beverages": "do-not-claim",
      "beauty-treatment": "do-not-claim",
      "membership-of-club": "do-not-claim",
      "life-health-insurance": "do-not-claim",
      "travel-benefits-employees": "do-not-claim",
      "works-contract-immovable": "requires-review",
      "construction-immovable": "do-not-claim",
      "composition-dealer": "do-not-claim",
      "non-resident-import": "claim-ITC-with-caution",
      "personal-consumption": "do-not-claim",
      "gifts-free-samples": "do-not-claim",
      "lost-stolen-destroyed": "do-not-claim",
      "tax-paid-u/s-74-129-130": "requires-review",
      csr: "do-not-claim",
      "goods-services-rental-repair-subcontracted": "requires-review",
    };
    return mapping[blockedCategory] || "requires-review";
  }

export default {
  generatePotentialItcExceptions,
};