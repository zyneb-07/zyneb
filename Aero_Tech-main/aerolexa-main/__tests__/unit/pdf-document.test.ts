import { renderTextPdf } from "@/lib/server/pdf-document";

describe("renderTextPdf", () => {
  it("renders a valid single-page PDF with header, footer and escaped text", () => {
    const pdf = renderTextPdf({
      blocks: [{ text: "Hello (world)" }],
      header: "Report header",
      footer: "Report footer",
    });
    const raw = pdf.toString("latin1");

    expect(raw.startsWith("%PDF-1.4")).toBe(true);
    expect(raw.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(raw).toContain("Hello \\(world\\)");
    expect(raw).toContain("Report header");
    expect(raw).toContain("Report footer - Page 1 of 1");
    expect(raw).toContain("/Type /Catalog");
    expect(raw).toContain("xref");
  });

  it("paginates long documents and numbers every page", () => {
    const blocks = Array.from({ length: 140 }, (_, index) => ({
      text: `Row ${index} ${"x".repeat(50)}`,
    }));
    const raw = renderTextPdf({ blocks }).toString("latin1");

    expect(raw).toContain("Page 2 of");
    expect(raw).toContain("Row 139");
  });

  it("transliterates the rupee sign and typographic punctuation", () => {
    const raw = renderTextPdf({ blocks: [{ text: "Amount ₹ 1,000 — paid" }] }).toString("latin1");

    expect(raw).toContain("Amount INR 1,000 - paid");
  });
});
