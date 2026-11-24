import {
  buildForm16Blocks,
  buildForm16Statement,
  formatInr,
  form16Totals,
  renderForm16Pdf,
} from "@/lib/server/form16-pdf";

const statement = buildForm16Statement({
  employee: { name: "Asha Rao", pan: "ABCDE1234F" },
  employer: { name: "Sharma & Co", tan: "MUMS12345A" },
  fy: "2024-25",
  assessmentYear: "2025-26",
  months: [
    { month: "Apr", grossSalary: 100000, tds: 5000, epf: 12000, netSalary: 83000 },
    { month: "May", grossSalary: "100000", tds: "5000", epf: "12000", netSalary: "83000" },
  ],
});

describe("form16", () => {
  it("formats amounts with Indian digit grouping", () => {
    expect(formatInr(1234567.5)).toBe("12,34,567.50");
    expect(formatInr(999)).toBe("999.00");
    expect(formatInr(-1500)).toBe("-1,500.00");
    expect(formatInr(0)).toBe("0.00");
  });

  it("normalizes string amounts and totals the statement", () => {
    expect(form16Totals(statement)).toEqual({
      grossSalary: 200000,
      tds: 10000,
      epf: 24000,
      netSalary: 166000,
    });
  });

  it("includes employer, employee and totals in the document", () => {
    const text = buildForm16Blocks(statement)
      .map((block) => block.text)
      .join("\n");

    expect(text).toContain("FORM 16");
    expect(text).toContain("Sharma & Co");
    expect(text).toContain("Asha Rao");
    expect(text).toContain("ABCDE1234F");
    expect(text).toContain("INR 2,00,000.00");
    expect(text).toContain("Total");
  });

  it("renders a PDF", () => {
    const raw = renderForm16Pdf(statement).toString("latin1");

    expect(raw.startsWith("%PDF-1.4")).toBe(true);
    expect(raw).toContain("FORM 16");
    expect(raw).toContain("Page 1 of");
  });
});
