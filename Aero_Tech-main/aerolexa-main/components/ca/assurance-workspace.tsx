"use client";

import { AlertTriangle, FileCheck2, Play } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/form";
import { Badge, Card, CardContent } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/client/api";

/**
 * Assurance checks — three verification tools that had engine + API coverage
 * but no screen:
 *   1. debtor / creditor / intercompany reconciliation;
 *   2. financial statement verification;
 *   3. client document classification and checklist.
 *
 * Inputs are JSON or short CSV-like lists because the caller is usually
 * pasting an export. Every verdict comes from the engine; this component only
 * parses the input and renders the result.
 */

type Tab = "party" | "statements" | "documents";

const PARTY_EXAMPLE = `[
  {"party":"Acme Traders","documentNumber":"INV-1","date":"2025-04-01","balanceMinor":100000},
  {"party":"Acme Traders","documentNumber":"INV-2","date":"2025-04-05","balanceMinor":200000}
]`;

const INTERCOMPANY_EXAMPLE = `[
  {"entityA":"Alpha Pvt Ltd","entityB":"Beta LLP","receivableABMinor":100000,"payableBAMinor":100000}
]`;

const STATEMENT_EXAMPLE = `{
  "trialBalance": [
    {"accountCode":"1000","accountName":"Cash and bank","accountType":"asset","debitMinor":100000,"creditMinor":0,"mapped":true},
    {"accountCode":"3000","accountName":"Share capital","accountType":"equity","debitMinor":0,"creditMinor":100000,"mapped":true}
  ],
  "balanceSheet": {"assetsMinor":100000,"liabilitiesMinor":0,"equityMinor":100000,"cashAndBankMinor":100000,"retainedEarningsMinor":0,"priorRetainedEarningsMinor":0,"dividendsMinor":0},
  "profitAndLoss": {"revenueMinor":0,"expensesMinor":0,"netProfitMinor":0},
  "cashFlow": {"operatingMinor":0,"investingMinor":0,"financingMinor":0,"openingCashMinor":100000,"closingCashMinor":100000}
}`;

const RECEIVED_EXAMPLE = `[
  {"kind":"gstr-1","fileName":"gstr1.xlsx","receivedOn":"2025-04-08"},
  {"kind":"bank-statement","fileName":"bank.pdf","receivedOn":"2025-04-12"}
]`;

function money(minor: number): string {
  return `₹${(minor / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function parseJson<T>(text: string, label: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`${label} is not valid JSON.`);
  }
}

interface PartyResult {
  reconciliation: {
    totals: {
      parties: number;
      ledgerClosingMinor: number;
      statementClosingMinor: number;
      differenceMinor: number;
      matched: number;
      ledgerOnly: number;
      statementOnly: number;
    };
    parties: {
      party: string;
      status: string;
      ledgerClosingMinor: number;
      statementClosingMinor: number;
      differenceMinor: number;
      matched: { documentNumber: string; differenceMinor: number }[];
      ledgerOnly: unknown[];
      statementOnly: unknown[];
    }[];
    warnings: string[];
  };
}

interface IntercompanyResult {
  intercompany: {
    rows: {
      entityA: string;
      entityB: string;
      receivableABMinor: number;
      payableBAMinor: number;
      differenceMinor: number;
      status: string;
    }[];
    mismatched: number;
    totalDifferenceMinor: number;
  };
}

interface StatementResult {
  verification: {
    checks: {
      id: string;
      label: string;
      status: string;
      differenceMinor: number;
      detail: string;
      evidence: string[];
    }[];
    passed: number;
    failed: number;
    skipped: number;
    verified: boolean;
    warnings: string[];
  };
}

interface ChecklistResult {
  checklist: {
    counts: { required: number; received: number; missing: number; overdue: number };
    rows: { kind: string; label: string; status: string; receivedOn: string | null; daysLate: number }[];
    followUps: { kind: string; label: string; daysLate: number }[];
  };
}

export function AssuranceWorkspace() {
  const [tab, setTab] = useState<Tab>("party");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Party reconciliation
  const [mode, setMode] = useState<"debtor" | "creditor" | "intercompany">("debtor");
  const [ledgerText, setLedgerText] = useState("");
  const [statementText, setStatementText] = useState("");
  const [partyResult, setPartyResult] = useState<PartyResult | IntercompanyResult | null>(null);

  // Statement verification
  const [statementInput, setStatementInput] = useState("");
  const [verification, setVerification] = useState<StatementResult["verification"] | null>(null);

  // Documents
  const [fileName, setFileName] = useState("");
  const [mimeType, setMimeType] = useState("");
  const [fileText, setFileText] = useState("");
  const [classification, setClassification] = useState<{
    kind: string;
    label: string;
    confidence: number;
    evidence: string[];
  } | null>(null);
  const [requiredText, setRequiredText] = useState("gstr-1,gstr-2b,bank-statement,form-26as");
  const [receivedText, setReceivedText] = useState(RECEIVED_EXAMPLE);
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0, 10));
  const [checklist, setChecklist] = useState<ChecklistResult["checklist"] | null>(null);

  const run = async (action: () => Promise<void>) => {
    setLoading(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const runParty = () =>
    run(async () => {
      if (mode === "intercompany") {
        const links = parseJson<unknown[]>(ledgerText || "[]", "Intercompany links");
        const data = await api<IntercompanyResult>("/api/ca/party-recon", {
          method: "POST",
          body: JSON.stringify({ kind: "intercompany", links }),
        });
        setPartyResult(data);
        return;
      }
      const ledger = parseJson<unknown[]>(ledgerText || "[]", "Ledger rows");
      const statement = parseJson<unknown[]>(statementText || "[]", "Statement rows");
      if (ledger.length === 0 && statement.length === 0) throw new Error("Add at least one ledger or statement row.");
      const data = await api<PartyResult>("/api/ca/party-recon", {
        method: "POST",
        body: JSON.stringify({ kind: mode, ledger, statement }),
      });
      setPartyResult(data);
    });

  const runVerification = () =>
    run(async () => {
      const body = parseJson<Record<string, unknown>>(statementInput, "Statement input");
      const data = await api<StatementResult>("/api/ca/statement-verification", {
        method: "POST",
        body: JSON.stringify(body),
      });
      setVerification(data.verification);
    });

  const runClassify = () =>
    run(async () => {
      if (!fileName.trim()) throw new Error("Enter a file name to classify.");
      const data = await api<{ classification: NonNullable<typeof classification> }>("/api/ca/document-checklist", {
        method: "POST",
        body: JSON.stringify({
          action: "classify",
          fileName,
          mimeType: mimeType || undefined,
          text: fileText || undefined,
        }),
      });
      setClassification(data.classification);
    });

  const runChecklist = () =>
    run(async () => {
      const required = requiredText
        .split(",")
        .map((kind) => kind.trim())
        .filter(Boolean);
      if (required.length === 0) throw new Error("List at least one required document kind.");
      const received = parseJson<unknown[]>(receivedText || "[]", "Received documents");
      const data = await api<ChecklistResult>("/api/ca/document-checklist", {
        method: "POST",
        body: JSON.stringify({ action: "checklist", required, received, dueDate, asOf }),
      });
      setChecklist(data.checklist);
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["party", "Party reconciliation"],
            ["statements", "Statement verification"],
            ["documents", "Document checklist"],
          ] as [Tab, string][]
        ).map(([value, label]) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={tab === value ? "primary" : "secondary"}
            onClick={() => setTab(value)}
          >
            {label}
          </Button>
        ))}
      </div>

      {error ? (
        <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-foreground">
          <AlertTriangle className="mr-1 inline size-4 text-danger" /> {error}
        </p>
      ) : null}

      {tab === "party" ? (
        <Card>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs text-muted-foreground">
                Side
                <select
                  className="mt-1 h-10 rounded-md border border-line bg-surface px-3 text-sm"
                  value={mode}
                  onChange={(event) => setMode(event.target.value as typeof mode)}
                >
                  <option value="debtor">Debtors</option>
                  <option value="creditor">Creditors</option>
                  <option value="intercompany">Intercompany</option>
                </select>
              </label>
              <Button onClick={() => void runParty()} loading={loading} icon={<Play className="size-4" />}>
                Reconcile
              </Button>
              <Button
                variant="ghost"
                onClick={() =>
                  mode === "intercompany"
                    ? setLedgerText(INTERCOMPANY_EXAMPLE)
                    : (setLedgerText(PARTY_EXAMPLE), setStatementText(PARTY_EXAMPLE))
                }
              >
                Load example
              </Button>
            </div>

            {mode === "intercompany" ? (
              <Textarea
                label="Intercompany links (JSON)"
                value={ledgerText}
                onChange={(event) => setLedgerText(event.target.value)}
                rows={8}
                className="font-mono text-caption"
                placeholder={INTERCOMPANY_EXAMPLE}
              />
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                <Textarea
                  label="Ledger rows (JSON)"
                  helper="party, documentNumber, date, balanceMinor (paise)"
                  value={ledgerText}
                  onChange={(event) => setLedgerText(event.target.value)}
                  rows={10}
                  className="font-mono text-caption"
                  placeholder={PARTY_EXAMPLE}
                />
                <Textarea
                  label="Party statement rows (JSON)"
                  helper="Same shape; positive = receivable / payable."
                  value={statementText}
                  onChange={(event) => setStatementText(event.target.value)}
                  rows={10}
                  className="font-mono text-caption"
                  placeholder={PARTY_EXAMPLE}
                />
              </div>
            )}

            {partyResult ? <PartyResultView result={partyResult} /> : null}
          </CardContent>
        </Card>
      ) : null}

      {tab === "statements" ? (
        <Card>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void runVerification()} loading={loading} icon={<Play className="size-4" />}>
                Verify
              </Button>
              <Button variant="ghost" onClick={() => setStatementInput(STATEMENT_EXAMPLE)}>
                Load example
              </Button>
            </div>
            <Textarea
              label="Statement input (JSON)"
              helper="trialBalance, balanceSheet, profitAndLoss and cashFlow are all optional; amounts are paise."
              value={statementInput}
              onChange={(event) => setStatementInput(event.target.value)}
              rows={16}
              className="font-mono text-caption"
              placeholder={STATEMENT_EXAMPLE}
            />
            {verification ? <VerificationView result={verification} /> : null}
          </CardContent>
        </Card>
      ) : null}

      {tab === "documents" ? (
        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-3">
              <h2 className="text-sm font-semibold">Classify one document</h2>
              <div className="grid gap-3 sm:grid-cols-3">
                <Input
                  label="File name"
                  value={fileName}
                  onChange={(event) => setFileName(event.target.value)}
                  placeholder="GSTR-2B_Sept.xlsx"
                />
                <Input
                  label="MIME type"
                  value={mimeType}
                  onChange={(event) => setMimeType(event.target.value)}
                  placeholder="application/pdf"
                />
                <Input
                  label="Extracted text (optional)"
                  value={fileText}
                  onChange={(event) => setFileText(event.target.value)}
                  placeholder="Annual Information Statement"
                />
              </div>
              <Button size="sm" onClick={() => void runClassify()} loading={loading}>
                Classify
              </Button>
              {classification ? (
                <p className="text-sm">
                  <Badge variant="info">{classification.label}</Badge>{" "}
                  <span className="text-muted">
                    confidence {Math.round(classification.confidence * 100)}%
                    {classification.evidence.length ? ` · evidence: ${classification.evidence.join(", ")}` : ""}
                  </span>
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3">
              <h2 className="text-sm font-semibold">Client document checklist</h2>
              <div className="grid gap-3 sm:grid-cols-3">
                <Input
                  label="Required kinds (comma separated)"
                  value={requiredText}
                  onChange={(event) => setRequiredText(event.target.value)}
                />
                <Input
                  label="Due date"
                  type="date"
                  value={dueDate}
                  onChange={(event) => setDueDate(event.target.value)}
                />
                <Input label="As of" type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} />
              </div>
              <Textarea
                label="Received documents (JSON)"
                helper="kind, fileName, receivedOn"
                value={receivedText}
                onChange={(event) => setReceivedText(event.target.value)}
                rows={8}
                className="font-mono text-caption"
              />
              <Button size="sm" onClick={() => void runChecklist()} loading={loading}>
                Build checklist
              </Button>
              {checklist ? <ChecklistView result={checklist} /> : null}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

function PartyResultView({ result }: { result: PartyResult | IntercompanyResult }) {
  if ("intercompany" in result) {
    const data = result.intercompany;
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted">
          {data.mismatched} mismatch(es) · total difference {money(data.totalDifferenceMinor)}
        </p>
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="py-1">Entity A</th>
              <th className="py-1">Entity B</th>
              <th className="py-1 text-right">A receivable</th>
              <th className="py-1 text-right">B payable</th>
              <th className="py-1 text-right">Difference</th>
              <th className="py-1">Status</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row, index) => (
              <tr key={`${row.entityA}-${row.entityB}-${index}`} className="border-t">
                <td className="py-1">{row.entityA}</td>
                <td className="py-1">{row.entityB}</td>
                <td className="py-1 text-right">{money(row.receivableABMinor)}</td>
                <td className="py-1 text-right">{money(row.payableBAMinor)}</td>
                <td className="py-1 text-right">{money(row.differenceMinor)}</td>
                <td className="py-1">
                  <Badge variant={row.status === "matched" ? "success" : "critical"}>{row.status}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const data = result.reconciliation;
  return (
    <div className="space-y-3">
      <div className="grid gap-2 text-sm sm:grid-cols-3">
        <p>
          Parties: <strong>{data.totals.parties}</strong>
        </p>
        <p>
          Ledger closing: <strong>{money(data.totals.ledgerClosingMinor)}</strong>
        </p>
        <p>
          Difference: <strong>{money(data.totals.differenceMinor)}</strong>
        </p>
      </div>
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="py-1">Party</th>
            <th className="py-1 text-right">Books</th>
            <th className="py-1 text-right">Statement</th>
            <th className="py-1 text-right">Difference</th>
            <th className="py-1">Status</th>
          </tr>
        </thead>
        <tbody>
          {data.parties.map((row) => (
            <tr key={row.party} className="border-t">
              <td className="py-1">{row.party}</td>
              <td className="py-1 text-right">{money(row.ledgerClosingMinor)}</td>
              <td className="py-1 text-right">{money(row.statementClosingMinor)}</td>
              <td className="py-1 text-right">{money(row.differenceMinor)}</td>
              <td className="py-1">
                <Badge
                  variant={row.status === "matched" ? "success" : row.status === "difference" ? "critical" : "warning"}
                >
                  {row.status}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.warnings.length ? (
        <ul className="list-disc pl-5 text-sm text-muted">
          {data.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function VerificationView({ result }: { result: StatementResult["verification"] }) {
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 text-sm">
        <FileCheck2 className={result.verified ? "size-4 text-success-foreground" : "size-4 text-danger"} />
        {result.verified ? "All supplied identities hold." : `${result.failed} check(s) failed.`}
        <span className="text-muted">
          {result.passed} passed · {result.skipped} skipped
        </span>
      </p>
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="py-1">Check</th>
            <th className="py-1">Status</th>
            <th className="py-1 text-right">Difference</th>
            <th className="py-1">Detail</th>
          </tr>
        </thead>
        <tbody>
          {result.checks.map((check) => (
            <tr key={check.id} className="border-t">
              <td className="py-1">{check.label}</td>
              <td className="py-1">
                <Badge variant={check.status === "pass" ? "success" : check.status === "fail" ? "critical" : "default"}>
                  {check.status}
                </Badge>
              </td>
              <td className="py-1 text-right">{money(check.differenceMinor)}</td>
              <td className="py-1 text-muted">{check.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ChecklistView({ result }: { result: ChecklistResult["checklist"] }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        {result.counts.received} received · {result.counts.missing} missing · {result.counts.overdue} overdue
      </p>
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="py-1">Document</th>
            <th className="py-1">Status</th>
            <th className="py-1">Received</th>
            <th className="py-1 text-right">Days late</th>
          </tr>
        </thead>
        <tbody>
          {result.rows.map((row) => (
            <tr key={row.kind} className="border-t">
              <td className="py-1">{row.label}</td>
              <td className="py-1">
                <Badge variant={row.status === "received" ? "success" : "critical"}>{row.status}</Badge>
              </td>
              <td className="py-1">{row.receivedOn ?? "—"}</td>
              <td className="py-1 text-right">{row.daysLate || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
