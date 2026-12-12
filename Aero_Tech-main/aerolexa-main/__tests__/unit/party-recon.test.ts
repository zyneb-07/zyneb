/**
 * Party reconciliation — oracle tests. Amounts are paise.
 */

import {
  reconcileIntercompany,
  reconcilePartyBalances,
  PartyReconError,
  type PartyRow,
} from "@/lib/engine/party-recon";
import { INR } from "@/lib/engine/india-tax";

const row = (party: string, documentNumber: string, date: string, balanceMinor: number): PartyRow => ({
  party,
  documentNumber,
  date,
  balanceMinor,
});

describe("reconcilePartyBalances — debtors", () => {
  it("matches documents, shows the amount difference and both sides' extras", () => {
    const result = reconcilePartyBalances({
      side: "debtor",
      ledger: [
        row("Acme Traders", "INV-1", "2025-04-01", INR(10000)),
        row("Acme Traders", "INV-2", "2025-04-05", INR(20000)),
        row("Acme Traders", "INV-3", "2025-04-10", INR(5000)),
      ],
      statement: [
        row("Acme Traders", "INV-1", "2025-04-01", INR(10000)),
        row("Acme Traders", "INV-2", "2025-04-06", INR(18000)),
        row("Acme Traders", "INV-4", "2025-04-12", INR(7000)),
      ],
    });

    const party = result.parties[0]!;
    expect(party.status).toBe("difference");
    expect(party.matched).toHaveLength(2);
    expect(party.matched.find((m) => m.documentNumber === "INV-2")!.differenceMinor).toBe(INR(2000));
    expect(party.ledgerOnly.map((r) => r.documentNumber)).toEqual(["INV-3"]);
    expect(party.statementOnly.map((r) => r.documentNumber)).toEqual(["INV-4"]);
    // 35,000 on both sides: the extras offset.
    expect(party.ledgerClosingMinor).toBe(INR(35000));
    expect(party.statementClosingMinor).toBe(INR(35000));
    expect(party.differenceMinor).toBe(0);
  });

  it("reports a closing difference when the amount does not match", () => {
    const result = reconcilePartyBalances({
      side: "debtor",
      ledger: [row("Beta Ltd", "INV-7", "2025-04-01", INR(10000))],
      statement: [row("Beta Ltd", "INV-7", "2025-04-01", INR(8000))],
    });
    const party = result.parties[0]!;
    expect(party.status).toBe("difference");
    // Same document number, different amount: the document matches and the
    // difference is shown on the match.
    expect(party.matched).toHaveLength(1);
    expect(party.matched[0]!.differenceMinor).toBe(INR(2000));
    expect(party.ledgerOnly).toHaveLength(0);
    expect(party.statementOnly).toHaveLength(0);
    expect(party.differenceMinor).toBe(INR(2000));
    expect(result.warnings[0]).toContain("difference");
  });

  it("falls back to party + date + amount when no document number exists", () => {
    const result = reconcilePartyBalances({
      side: "creditor",
      ledger: [row("Gamma Supplies", "", "2025-04-02", INR(4000))],
      statement: [row("Gamma Supplies", "", "2025-04-02", INR(4000))],
    });
    expect(result.parties[0]!.status).toBe("matched");
    expect(result.totals.matched).toBe(1);
    expect(result.totals.differenceMinor).toBe(0);
  });

  it("rejects a malformed side", () => {
    expect(() => reconcilePartyBalances({ side: "supplier" as "debtor", ledger: [], statement: [] })).toThrow(
      PartyReconError,
    );
  });
});

describe("reconcileIntercompany", () => {
  it("matches A's receivable with B's payable", () => {
    const result = reconcileIntercompany({
      links: [
        { entityA: "Alpha", entityB: "Beta", receivableABMinor: INR(100000), payableBAMinor: INR(100000) },
        { entityA: "Alpha", entityB: "Gamma", receivableABMinor: INR(50000), payableBAMinor: INR(40000) },
      ],
    });
    expect(result.rows[0]!.status).toBe("matched");
    expect(result.rows[1]!.status).toBe("mismatch");
    expect(result.rows[1]!.differenceMinor).toBe(INR(10000));
    expect(result.mismatched).toBe(1);
    expect(result.totalDifferenceMinor).toBe(INR(10000));
  });

  it("absorbs rounding inside the tolerance", () => {
    const result = reconcileIntercompany({
      links: [{ entityA: "A", entityB: "B", receivableABMinor: INR(1000), payableBAMinor: INR(1000) - 1 }],
      toleranceMinor: 1,
    });
    expect(result.rows[0]!.status).toBe("matched");
  });
});
