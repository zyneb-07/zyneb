import { describe, expect, it } from "@jest/globals";

import { selectRequestsForChase, type ChaseCandidate } from "@/lib/server/document-chase";

const NOW = new Date("2026-04-10T09:00:00.000Z");

function candidate(overrides: Partial<ChaseCandidate> = {}): ChaseCandidate {
  return {
    id: "req-1",
    workspaceId: "ws-1",
    status: "requested",
    dueDate: "2026-04-11",
    clientEmail: "client@example.com",
    lastRemindedAt: null,
    ...overrides,
  };
}

const OPTIONS = { today: "2026-04-10", lookaheadDays: 3, minIntervalDays: 3, batch: 50, nowMs: NOW.getTime() };

describe("selectRequestsForChase", () => {
  it("selects open requests due within the lookahead window with an email", () => {
    const selected = selectRequestsForChase(
      [candidate({ id: "a" }), candidate({ id: "b", dueDate: "2026-04-20" }), candidate({ id: "c", clientEmail: null })],
      OPTIONS,
    );
    expect(selected.map((row) => row.id)).toEqual(["a"]);
  });

  it("includes overdue requests and excludes received or waived ones", () => {
    const selected = selectRequestsForChase(
      [
        candidate({ id: "overdue", dueDate: "2026-04-01" }),
        candidate({ id: "received", status: "received" }),
        candidate({ id: "waived", status: "waived" }),
      ],
      OPTIONS,
    );
    expect(selected.map((row) => row.id)).toEqual(["overdue"]);
  });

  it("skips requests reminded inside the minimum interval", () => {
    const selected = selectRequestsForChase(
      [
        candidate({ id: "recent", lastRemindedAt: new Date("2026-04-09T09:00:00.000Z") }),
        candidate({ id: "old", lastRemindedAt: new Date("2026-04-06T08:00:00.000Z") }),
      ],
      OPTIONS,
    );
    expect(selected.map((row) => row.id)).toEqual(["old"]);
  });

  it("sorts by due date and respects the batch size", () => {
    const selected = selectRequestsForChase(
      [
        candidate({ id: "late", dueDate: "2026-04-12" }),
        candidate({ id: "early", dueDate: "2026-04-01" }),
        candidate({ id: "mid", dueDate: "2026-04-11" }),
      ],
      { ...OPTIONS, batch: 2 },
    );
    expect(selected.map((row) => row.id)).toEqual(["early", "mid"]);
  });

  it("ignores an invalid today value", () => {
    expect(selectRequestsForChase([candidate()], { ...OPTIONS, today: "not-a-date" })).toEqual([]);
  });
});
