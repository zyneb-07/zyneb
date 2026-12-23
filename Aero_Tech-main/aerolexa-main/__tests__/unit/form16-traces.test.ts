import { describe, expect, it } from "@jest/globals";

import { ApiError } from "@/lib/auth/guard";
import { form16Capability } from "@/lib/compliance/capability";
import { buildForm16Statement } from "@/lib/server/form16-pdf";
import {
  issueForm16FromTraces,
  type Form16TracesConfig,
} from "@/lib/server/form16-traces";

const statement = buildForm16Statement({
  employee: { name: "Asha Rao", pan: "ABCDE1234F" },
  employer: { name: "Sharma & Co", tan: "MUMS12345A" },
  fy: "2024-25",
  assessmentYear: "2025-26",
  months: [{ month: "Apr", grossSalary: 100000, tds: 5000, epf: 12000, netSalary: 83000 }],
});

const CONFIG: Form16TracesConfig = {
  url: "https://traces-gateway.example/form16",
  token: "secret-token",
  timeoutMs: 5000,
};

const PDF_BASE64 = Buffer.from("%PDF-1.7 TRACES certificate").toString("base64");

describe("Form 16 TRACES adapter", () => {
  it("returns the issued PDF and receipt from the gateway", async () => {
    let seenUrl = "";
    let seenAuth = "";
    let seenBody: Record<string, unknown> = {};
    const result = await issueForm16FromTraces(statement, {
      config: CONFIG,
      fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
        seenUrl = String(url);
        seenAuth = (init?.headers as Record<string, string>)?.Authorization ?? "";
        seenBody = JSON.parse(String(init?.body ?? "{}"));
        return new Response(
          JSON.stringify({
            certificatePdfBase64: PDF_BASE64,
            receiptNumber: "TRACES/2026/000123",
            issuedAt: "2026-04-10T09:00:00.000Z",
          }),
          { status: 200 },
        );
      }) as typeof fetch,
    });
    expect(result.pdf.toString("latin1")).toContain("%PDF-1.7 TRACES certificate");
    expect(result.receiptNumber).toBe("TRACES/2026/000123");
    expect(result.vendor).toBe("traces-gateway");
    expect(seenUrl).toBe(CONFIG.url);
    expect(seenAuth).toBe("Bearer secret-token");
    expect(seenBody.format).toBe("form16-part-b");
    expect((seenBody.totals as Record<string, number>).grossSalary).toBe(100000);
  });

  it("returns 503 FORM16_TRACES_NOT_CONFIGURED when no URL is set", async () => {
    await expect(
      issueForm16FromTraces(statement, { config: { url: "", token: "", timeoutMs: 1000 } }),
    ).rejects.toMatchObject({ status: 503, code: "FORM16_TRACES_NOT_CONFIGURED" });
  });

  it("maps a gateway HTTP failure to 502", async () => {
    const call = issueForm16FromTraces(statement, {
      config: CONFIG,
      fetchImpl: (async () => new Response("down", { status: 503 })) as typeof fetch,
    });
    await expect(call).rejects.toMatchObject({ status: 502, code: "FORM16_TRACES_FAILED" });
  });

  it("rejects a response without a real PDF", async () => {
    const call = issueForm16FromTraces(statement, {
      config: CONFIG,
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            certificatePdfBase64: Buffer.from("not a pdf").toString("base64"),
            receiptNumber: "R-1",
          }),
          { status: 200 },
        )) as typeof fetch,
    });
    await expect(call).rejects.toBeInstanceOf(ApiError);
    await expect(call).rejects.toMatchObject({ code: "FORM16_TRACES_INVALID_PDF" });
  });

  it("reports TRACES capability truth only for TRACES-issued certificates", () => {
    const traces = form16Capability("traces-certificate");
    expect(traces.status).toBe("live");
    expect(traces.referenceKind).toBe("traces-certificate");
    expect(traces.simulated).toBe(false);

    const working = form16Capability();
    expect(working.status).toBe("beta");
    expect(working.referenceKind).toBe("generated-pdf");
  });
});
