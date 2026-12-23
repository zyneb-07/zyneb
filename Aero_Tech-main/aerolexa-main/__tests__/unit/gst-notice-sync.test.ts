import { describe, expect, it } from "@jest/globals";

import {
  parsePortalNoticePayload,
  portalNoticeToRow,
} from "@/lib/server/gst-notice-sync";

const VALID = {
  noticeNumber: "DRC-01/2026/001",
  noticeDate: "2026-04-01",
  noticeType: "DRC-01",
  authorityLevel: "DC",
  authorityName: "State Tax Officer",
  authorityJurisdiction: "Pune",
  gstin: "27abcde1234f1z5",
  entityName: "Acme Traders",
  subject: "ITC mismatch",
  description: "2B mismatch for March",
  demandedTax: 12500.5,
  demandedInterest: 450,
  demandedPenalty: 0,
  responseDueDate: "2026-04-20",
};

describe("GST notice sync payload", () => {
  it("accepts a bare array and an object with notices", () => {
    expect(parsePortalNoticePayload([VALID])).toHaveLength(1);
    expect(parsePortalNoticePayload({ notices: [VALID] })).toHaveLength(1);
  });

  it("rejects a payload with an invalid GSTIN", () => {
    expect(() => parsePortalNoticePayload([{ ...VALID, gstin: "BAD" }])).toThrow(
      /Invalid notice payload/,
    );
  });

  it("maps rupees to paise, uppercases the GSTIN, and normalises enums", () => {
    const row = portalNoticeToRow("ws-1", parsePortalNoticePayload([VALID])[0]!, "book-1");
    expect(row.workspaceId).toBe("ws-1");
    expect(row.bookId).toBe("book-1");
    expect(row.gstin).toBe("27ABCDE1234F1Z5");
    expect(row.noticeType).toBe("drc-01");
    expect(row.authorityLevel).toBe("dc");
    expect(row.status).toBe("received");
    expect(row.priority).toBe("medium");
    expect(row.demandedTax).toBe(1250050);
    expect(row.demandedInterest).toBe(45000);
    expect(row.demandedPenalty).toBe(0);
  });

  it("falls back to safe values for unknown enum values", () => {
    const row = portalNoticeToRow(
      "ws-1",
      parsePortalNoticePayload([{ ...VALID, noticeType: "mystery", authorityLevel: "x", priority: "urgent" }])[0]!,
      null,
    );
    expect(row.noticeType).toBe("other");
    expect(row.authorityLevel).toBe("proper-officer");
    expect(row.priority).toBe("medium");
  });
});
