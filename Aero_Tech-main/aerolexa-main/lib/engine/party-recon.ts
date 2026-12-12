/**
 * Party reconciliation — debtor, creditor and intercompany.
 *
 * What a CA does at every close: take the party balances in the books, take the
 * party's statement (or the other company's ledger), and explain every
 * difference. This engine does the matching and reports the open difference; it
 * never writes off a difference on its own.
 *
 * Matching order:
 *   1. party + document number (normalised, case and punctuation ignored);
 *   2. party + date + amount, when no document number is available.
 *
 * Money is in MINOR UNITS (paise) as integers. A row's `balanceMinor` is signed
 * in the party's normal direction: positive for a receivable (debtor) or a
 * payable (creditor).
 */

export class PartyReconError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PartyReconError";
  }
}

export type PartySide = "debtor" | "creditor";

export interface PartyRow {
  party: string;
  /** Invoice / bill / credit-note number. May be empty. */
  documentNumber?: string;
  /** yyyy-mm-dd */
  date: string;
  /** Signed outstanding amount in the party's normal direction. */
  balanceMinor: number;
}

export interface PartyMatch {
  party: string;
  documentNumber: string;
  ledgerMinor: number;
  statementMinor: number;
  differenceMinor: number;
}

export interface PartyReconParty {
  party: string;
  ledgerClosingMinor: number;
  statementClosingMinor: number;
  differenceMinor: number;
  status: "matched" | "difference" | "ledger-only" | "statement-only";
  matched: PartyMatch[];
  ledgerOnly: PartyRow[];
  statementOnly: PartyRow[];
}

export interface PartyReconResult {
  side: PartySide;
  parties: PartyReconParty[];
  totals: {
    parties: number;
    ledgerClosingMinor: number;
    statementClosingMinor: number;
    differenceMinor: number;
    matched: number;
    ledgerOnly: number;
    statementOnly: number;
  };
  warnings: string[];
  methodology: string[];
}

function normalise(value: string | undefined): string {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function assertDate(value: string, field: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`))) {
    throw new PartyReconError(`${field} must be a yyyy-mm-dd date.`);
  }
}

function money(minor: number): string {
  return `₹${(minor / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function partyKey(row: PartyRow): string {
  return normalise(row.party) || "(unknown)";
}

/**
 * Reconcile one side (debtors or creditors) against the party statements.
 * Open differences are reported, not adjusted.
 */
export function reconcilePartyBalances(input: {
  side: PartySide;
  ledger: PartyRow[];
  statement: PartyRow[];
  toleranceMinor?: number;
}): PartyReconResult {
  if (input.side !== "debtor" && input.side !== "creditor") {
    throw new PartyReconError('side must be "debtor" or "creditor".');
  }
  const tolerance = Math.max(0, Math.trunc(input.toleranceMinor ?? 0));

  for (const [label, rows] of [
    ["ledger", input.ledger],
    ["statement", input.statement],
  ] as const) {
    for (const row of rows) {
      assertDate(row.date, `${label} date`);
      if (!Number.isFinite(row.balanceMinor)) {
        throw new PartyReconError(`${label} row for ${row.party || "(unknown)"} has a non-numeric balance.`);
      }
    }
  }

  const partyNames = new Map<string, string>();
  for (const row of [...input.ledger, ...input.statement]) {
    const key = partyKey(row);
    if (!partyNames.has(key)) partyNames.set(key, row.party.trim() || "(unknown)");
  }

  const ledgerByParty = new Map<string, PartyRow[]>();
  const statementByParty = new Map<string, PartyRow[]>();
  const push = (map: Map<string, PartyRow[]>, row: PartyRow) => {
    const key = partyKey(row);
    const rows = map.get(key) ?? [];
    rows.push(row);
    map.set(key, rows);
  };
  for (const row of input.ledger) push(ledgerByParty, row);
  for (const row of input.statement) push(statementByParty, row);

  const parties: PartyReconParty[] = [];
  const warnings: string[] = [];
  let matchedCount = 0;
  let ledgerOnlyCount = 0;
  let statementOnlyCount = 0;

  for (const [key, name] of partyNames) {
    const ledgerRows = ledgerByParty.get(key) ?? [];
    const statementRows = statementByParty.get(key) ?? [];
    const usedStatement = new Set<number>();
    const matchedLedger = new Set<number>();
    const matched: PartyMatch[] = [];

    ledgerRows.forEach((ledgerRow, ledgerIndex) => {
      const doc = normalise(ledgerRow.documentNumber);
      let twinIndex = -1;
      if (doc) {
        twinIndex = statementRows.findIndex(
          (row, index) => !usedStatement.has(index) && normalise(row.documentNumber) === doc,
        );
      }
      if (twinIndex < 0) {
        twinIndex = statementRows.findIndex(
          (row, index) =>
            !usedStatement.has(index) &&
            row.date === ledgerRow.date &&
            Math.abs(row.balanceMinor - ledgerRow.balanceMinor) <= tolerance,
        );
      }
      if (twinIndex < 0) return;
      usedStatement.add(twinIndex);
      matchedLedger.add(ledgerIndex);
      const twin = statementRows[twinIndex]!;
      matched.push({
        party: name,
        documentNumber: ledgerRow.documentNumber || twin.documentNumber || "(no document)",
        ledgerMinor: ledgerRow.balanceMinor,
        statementMinor: twin.balanceMinor,
        differenceMinor: ledgerRow.balanceMinor - twin.balanceMinor,
      });
    });

    const ledgerOnly = ledgerRows.filter((_, index) => !matchedLedger.has(index));
    const statementOnly = statementRows.filter((_, index) => !usedStatement.has(index));

    const ledgerClosing = ledgerRows.reduce((sum, row) => sum + row.balanceMinor, 0);
    const statementClosing = statementRows.reduce((sum, row) => sum + row.balanceMinor, 0);
    const difference = ledgerClosing - statementClosing;
    const status: PartyReconParty["status"] =
      Math.abs(difference) <= tolerance && ledgerOnly.length === 0 && statementOnly.length === 0
        ? "matched"
        : ledgerRows.length === 0
          ? "statement-only"
          : statementRows.length === 0
            ? "ledger-only"
            : "difference";

    if (Math.abs(difference) > tolerance) {
      warnings.push(
        `${name}: books ${money(ledgerClosing)} vs statement ${money(statementClosing)} — difference ${money(difference)}.`,
      );
    }

    matchedCount += matched.length;
    ledgerOnlyCount += ledgerOnly.length;
    statementOnlyCount += statementOnly.length;
    parties.push({
      party: name,
      ledgerClosingMinor: ledgerClosing,
      statementClosingMinor: statementClosing,
      differenceMinor: difference,
      status,
      matched,
      ledgerOnly,
      statementOnly,
    });
  }

  parties.sort((a, b) => Math.abs(b.differenceMinor) - Math.abs(a.differenceMinor) || a.party.localeCompare(b.party));

  return {
    side: input.side,
    parties,
    totals: {
      parties: parties.length,
      ledgerClosingMinor: parties.reduce((sum, row) => sum + row.ledgerClosingMinor, 0),
      statementClosingMinor: parties.reduce((sum, row) => sum + row.statementClosingMinor, 0),
      differenceMinor: parties.reduce((sum, row) => sum + row.differenceMinor, 0),
      matched: matchedCount,
      ledgerOnly: ledgerOnlyCount,
      statementOnly: statementOnlyCount,
    },
    warnings,
    methodology: [
      `Reconciled ${input.side} balances from the books against the party statements.`,
      "Rows match on party + document number first, then on party + date + amount when no document number exists.",
      "A difference is reported, never adjusted or written off by the engine.",
      `Tolerance ${money(tolerance)} is applied only to the matched amount comparison; the closing difference is always shown.`,
    ],
  };
}

// ---------------------------------------------------------------------------
// Intercompany
// ---------------------------------------------------------------------------

export interface IntercompanyLink {
  entityA: string;
  entityB: string;
  /** In A's books: the amount B owes A (A's receivable from B). */
  receivableABMinor: number;
  /** In B's books: the amount B owes A (B's payable to A). */
  payableBAMinor: number;
}

export interface IntercompanyRow {
  entityA: string;
  entityB: string;
  receivableABMinor: number;
  payableBAMinor: number;
  differenceMinor: number;
  status: "matched" | "mismatch";
}

export interface IntercompanyReconResult {
  rows: IntercompanyRow[];
  totalDifferenceMinor: number;
  mismatched: number;
  methodology: string[];
}

/**
 * Reconcile one intercompany link: A's receivable must equal B's payable.
 * The difference is what one of the two ledgers must explain.
 */
export function reconcileIntercompany(input: {
  links: IntercompanyLink[];
  toleranceMinor?: number;
}): IntercompanyReconResult {
  const tolerance = Math.max(0, Math.trunc(input.toleranceMinor ?? 0));
  const rows: IntercompanyRow[] = input.links.map((link) => {
    if (!Number.isFinite(link.receivableABMinor) || !Number.isFinite(link.payableBAMinor)) {
      throw new PartyReconError(`Intercompany link ${link.entityA} → ${link.entityB} has a non-numeric balance.`);
    }
    const differenceMinor = link.receivableABMinor - link.payableBAMinor;
    return {
      entityA: link.entityA,
      entityB: link.entityB,
      receivableABMinor: link.receivableABMinor,
      payableBAMinor: link.payableBAMinor,
      differenceMinor,
      status: Math.abs(differenceMinor) <= tolerance ? "matched" : "mismatch",
    };
  });

  return {
    rows,
    totalDifferenceMinor: rows.reduce((sum, row) => sum + row.differenceMinor, 0),
    mismatched: rows.filter((row) => row.status === "mismatch").length,
    methodology: [
      "Each link compares entity A's receivable from entity B with entity B's payable to entity A.",
      "A non-zero difference means one of the two ledgers is incomplete, misposted or recorded in a different period.",
      `Tolerance ${money(tolerance)} absorbs rounding only.`,
    ],
  };
}
