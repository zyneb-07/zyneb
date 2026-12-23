import { describe, expect, it } from "@jest/globals";

import {
  activeNudgeRecipients,
  buildNudgeDigest,
  defaultProfileSeed,
  nudgeDedupeCutoff,
  parseProfileSeed,
} from "@/lib/server/compliance-nudges";

describe("compliance nudge helpers", () => {
  it("parses a valid stored profile and rejects malformed JSON", () => {
    const seed = parseProfileSeed(
      JSON.stringify({
        entityKind: "partnership",
        financialYear: "2026-27",
        gstRegistered: true,
        gstFrequency: "quarterly",
        tdsDeductor: false,
        taxAuditApplicable: true,
        transferPricingApplicable: false,
        listedCompany: false,
        state: "MH",
        employsStaff: true,
      }),
    );
    expect(seed).toEqual({
      entityKind: "partnership",
      financialYear: "2026-27",
      gstRegistered: true,
      gstFrequency: "quarterly",
      tdsDeductor: false,
      taxAuditApplicable: true,
      transferPricingApplicable: false,
      listedCompany: false,
      state: "MH",
      employsStaff: true,
    });
    expect(parseProfileSeed(undefined)).toBeNull();
    expect(parseProfileSeed("{not json")).toBeNull();
    expect(parseProfileSeed(JSON.stringify({ entityKind: "company" }))).toBeNull();
  });

  it("builds conservative defaults from the engagement GSTIN", () => {
    const seed = defaultProfileSeed("2026-04-10", "27ABCDE1234F1Z5");
    expect(seed.gstRegistered).toBe(true);
    expect(seed.tdsDeductor).toBe(true);
    expect(seed.financialYear).toBe("2026-27");
    expect(defaultProfileSeed("2026-04-10", null).gstRegistered).toBe(false);
  });

  it("filters revoked, invalid and duplicate recipient emails", () => {
    expect(
      activeNudgeRecipients([
        { email: "  CFO@Client.com ", revokedAt: null },
        { email: "cfo@client.com", revokedAt: null },
        { email: "old@client.com", revokedAt: new Date("2026-01-01") },
        { email: "not-an-email", revokedAt: null },
        { email: "accounts@client.com" },
      ]),
    ).toEqual(["cfo@client.com", "accounts@client.com"]);
  });

  it("computes the dedupe cutoff with a minimum of one day", () => {
    const now = new Date("2026-04-10T09:00:00.000Z");
    expect(nudgeDedupeCutoff(now, 7).toISOString()).toBe("2026-04-03T09:00:00.000Z");
    expect(nudgeDedupeCutoff(now, 0).toISOString()).toBe("2026-04-09T09:00:00.000Z");
  });

  it("builds a digest only for tasks inside the horizon", () => {
    const tasks = [
      {
        id: "t1",
        clientId: "c1",
        clientName: "Acme",
        code: "GSTR-3B" as const,
        title: "GSTR-3B",
        authority: "GSTN",
        period: "2026-03",
        dueDate: "2026-04-18",
        note: null,
      },
      {
        id: "t2",
        clientId: "c1",
        clientName: "Acme",
        code: "TDS-PAYMENT" as const,
        title: "TDS payment",
        authority: "Income Tax",
        period: "2026-05",
        dueDate: "2026-06-30",
        note: null,
      },
    ];
    const digest = buildNudgeDigest({
      firmName: "Sharma & Co",
      clientName: "Acme",
      tasks,
      today: "2026-04-10",
      horizonDays: 14,
    });
    expect(digest?.taskCount).toBe(1);
    expect(digest?.subject).toContain("1 compliance date");
    expect(digest?.text).toContain("GSTR-3B");
    expect(digest?.text).not.toContain("TDS payment");
  });
});
