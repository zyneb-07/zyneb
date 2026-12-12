"use client";

import { AlertTriangle, Loader2, TrendingUp } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Card, CardContent } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/client/api";
import type { MemberProfitability } from "@/lib/engine/firm-profitability";

interface ClientRow {
  engagementId: string;
  engagementName: string;
  revenueMinor: number;
  collectedMinor: number;
  standardValueMinor: number;
  costMinor: number;
  marginMinor: number;
  marginPct: number | null;
  realisationPct: number | null;
  effectiveRatePerHourMinor: number | null;
  billableMinutes: number;
  totalMinutes: number;
  unpricedMinutes: number;
}

interface ProfitabilityView {
  profitability: {
    from: string;
    to: string;
    totals: {
      revenueMinor: number;
      collectedMinor: number;
      standardValueMinor: number;
      costMinor: number;
      marginMinor: number;
      marginPct: number | null;
      realisationPct: number | null;
      billableMinutes: number;
      totalMinutes: number;
      unpricedMinutes: number;
      utilisationPct: number | null;
    };
    clients: ClientRow[];
    members: MemberProfitability[];
  };
  costRates: Record<string, number>;
  members: { userId: string; name: string; role: string }[];
  expenses: {
    totalMinor: number;
    count: number;
    byCategory: { category: string; amountMinor: number; sharePct: number }[];
  };
  netProfitMinor: number;
}

function money(minor: number): string {
  return `₹${(minor / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function hours(minutes: number): string {
  return (minutes / 60).toFixed(1);
}

function percent(value: number | null): string {
  return value === null ? "—" : `${value}%`;
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint: string; tone?: "critical" }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <p
          className={
            tone === "critical" ? "mt-1 text-2xl font-semibold text-destructive" : "mt-1 text-2xl font-semibold"
          }
        >
          {value}
        </p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

/**
 * Firm profitability: revenue (ex-GST) against the cost of recorded time, by
 * client and by member. Unpriced time is shown, never assumed to be free.
 */
export function FirmProfitabilityPanel() {
  const [view, setView] = useState<ProfitabilityView | null>(null);
  const [from, setFrom] = useState(() => `${new Date().toISOString().slice(0, 7)}-01`);
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [rateDraft, setRateDraft] = useState<Record<string, string>>({});
  const [expenseForm, setExpenseForm] = useState({
    category: "rent",
    description: "",
    amount: "",
    expenseDate: new Date().toISOString().slice(0, 10),
    paidTo: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingExpense, setSavingExpense] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    async (range?: { from: string; to: string }) => {
      setLoading(true);
      try {
        const query = new URLSearchParams(range ?? { from, to });
        const data = await api<ProfitabilityView>(`/api/organization/practice/profitability?${query.toString()}`);
        setView(data);
        setRateDraft(
          Object.fromEntries(
            data.members.map((member) => [member.userId, ((data.costRates[member.userId] ?? 0) / 100).toString()]),
          ),
        );
        setError(null);
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [from, to],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const saveRates = useCallback(async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const costRates = Object.fromEntries(
        Object.entries(rateDraft).map(([userId, value]) => [
          userId,
          Math.max(0, Math.round(Number(value || "0") * 100)),
        ]),
      );
      await api("/api/organization/practice/profitability", {
        method: "POST",
        body: JSON.stringify({ costRates }),
      });
      setNotice("Cost rates saved. Margin now uses the recorded cost of each member's time.");
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }, [rateDraft, load]);

  const addExpense = useCallback(async () => {
    setSavingExpense(true);
    setError(null);
    setNotice(null);
    try {
      const amount = Number(expenseForm.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error("Enter the expense amount in rupees.");
      if (expenseForm.description.trim().length < 3) throw new Error("Describe the expense.");
      await api("/api/organization/practice/expenses", {
        method: "POST",
        body: JSON.stringify({
          category: expenseForm.category,
          description: expenseForm.description,
          amountMinor: Math.round(amount * 100),
          expenseDate: expenseForm.expenseDate,
          paidTo: expenseForm.paidTo || null,
        }),
      });
      setNotice("Expense recorded. Net profit now uses it.");
      setExpenseForm((current) => ({ ...current, description: "", amount: "", paidTo: "" }));
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSavingExpense(false);
    }
  }, [expenseForm, load]);

  const totals = view?.profitability.totals;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <TrendingUp className="h-4 w-4" /> Firm profitability
        </h2>
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      </div>

      {notice ? (
        <div className="rounded-md border border-success/30 bg-success/10 px-3 py-2 text-sm text-success-foreground">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <label className="text-xs text-muted-foreground">
            From
            <Input className="mt-1" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label className="text-xs text-muted-foreground">
            To
            <Input className="mt-1" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </label>
          <Button size="sm" variant="secondary" onClick={() => void load({ from, to })} disabled={loading}>
            Apply period
          </Button>
          <p className="text-xs text-muted-foreground">
            Revenue is the invoice subtotal (GST excluded). Cost uses each member&apos;s recorded rate.
          </p>
        </CardContent>
      </Card>

      {totals ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Stat label="Revenue" value={money(totals.revenueMinor)} hint="Invoiced in the period, ex-GST" />
            <Stat label="Cost of time" value={money(totals.costMinor)} hint="Recorded minutes × cost rate" />
            <Stat
              label="Margin"
              value={money(totals.marginMinor)}
              hint={totals.marginPct === null ? "No revenue this period" : `${totals.marginPct}% of revenue`}
              tone={totals.marginMinor < 0 ? "critical" : undefined}
            />
            <Stat
              label="Realisation"
              value={percent(totals.realisationPct)}
              hint={`Billed against ${money(totals.standardValueMinor)} of standard time`}
            />
            <Stat
              label="Utilisation"
              value={percent(totals.utilisationPct)}
              hint={`${hours(totals.billableMinutes)} billable of ${hours(totals.totalMinutes)} hours`}
            />
          </div>

          {view ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat
                label="Firm expenses"
                value={money(view.expenses.totalMinor)}
                hint={`${view.expenses.count} row(s) in the period`}
              />
              <Stat
                label="Net firm profit"
                value={money(view.netProfitMinor)}
                hint="Margin after firm expenses"
                tone={view.netProfitMinor < 0 ? "critical" : undefined}
              />
            </div>
          ) : null}

          {totals.unpricedMinutes > 0 ? (
            <div className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
              <AlertTriangle className="mr-1 inline h-4 w-4 text-warning-foreground" />
              {hours(totals.unpricedMinutes)} hours have no cost rate. Margin is overstated until those rates are
              recorded below.
            </div>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardContent className="p-0">
                <table className="w-full text-sm">
                  <caption className="sr-only">Profitability by client</caption>
                  <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Client</th>
                      <th className="px-3 py-2 text-right">Revenue</th>
                      <th className="px-3 py-2 text-right">Cost</th>
                      <th className="px-3 py-2 text-right">Margin</th>
                      <th className="px-3 py-2 text-right">Realisation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.profitability.clients.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-4 text-muted-foreground">
                          No time or invoices in this period.
                        </td>
                      </tr>
                    ) : (
                      view.profitability.clients.map((client) => (
                        <tr key={client.engagementId} className="border-t">
                          <td className="px-3 py-2">{client.engagementName}</td>
                          <td className="px-3 py-2 text-right">{money(client.revenueMinor)}</td>
                          <td className="px-3 py-2 text-right">{money(client.costMinor)}</td>
                          <td
                            className={
                              client.marginMinor < 0
                                ? "px-3 py-2 text-right font-semibold text-destructive"
                                : "px-3 py-2 text-right"
                            }
                          >
                            {money(client.marginMinor)}
                            <span className="ml-1 text-xs text-muted-foreground">{percent(client.marginPct)}</span>
                          </td>
                          <td className="px-3 py-2 text-right">{percent(client.realisationPct)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-0">
                <table className="w-full text-sm">
                  <caption className="sr-only">Profitability by member</caption>
                  <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Member</th>
                      <th className="px-3 py-2 text-right">Hours</th>
                      <th className="px-3 py-2 text-right">Billable</th>
                      <th className="px-3 py-2 text-right">Cost</th>
                      <th className="px-3 py-2 text-right">Utilisation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.profitability.members.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-4 text-muted-foreground">
                          No time recorded in this period.
                        </td>
                      </tr>
                    ) : (
                      view.profitability.members.map((member) => (
                        <tr key={member.userId} className="border-t">
                          <td className="px-3 py-2">{member.userName}</td>
                          <td className="px-3 py-2 text-right">{hours(member.minutes)}</td>
                          <td className="px-3 py-2 text-right">{hours(member.billableMinutes)}</td>
                          <td className="px-3 py-2 text-right">{money(member.costMinor)}</td>
                          <td className="px-3 py-2 text-right">{percent(member.utilisationPct)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}

      <details className="rounded-lg border">
        <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
          Cost rates per member ({view?.members.length ?? 0})
        </summary>
        <div className="space-y-2 border-t px-3 py-3">
          <p className="text-xs text-muted-foreground">
            Enter what one hour of each member&apos;s time costs the firm, excluding GST. A blank or zero rate leaves
            their minutes unpriced, and the margin warning stays visible.
          </p>
          {view?.members.length ? (
            <ul className="space-y-2">
              {view.members.map((member) => (
                <li key={member.userId} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-[180px] text-sm">
                    {member.name} <span className="text-xs text-muted-foreground">({member.role})</span>
                  </span>
                  <label className="flex items-center gap-1 text-xs text-muted-foreground">
                    ₹/hour
                    <Input
                      className="w-28"
                      type="number"
                      min={0}
                      step="1"
                      value={rateDraft[member.userId] ?? "0"}
                      onChange={(event) =>
                        setRateDraft((current) => ({ ...current, [member.userId]: event.target.value }))
                      }
                    />
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No firm members yet.</p>
          )}
          <Button size="sm" onClick={() => void saveRates()} disabled={saving || !view?.members.length}>
            {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
            Save cost rates
          </Button>
        </div>
      </details>

      <details className="rounded-lg border">
        <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
          Firm expenses ({view?.expenses.count ?? 0})
        </summary>
        <div className="space-y-3 border-t px-3 py-3">
          <p className="text-xs text-muted-foreground">
            Rent, salaries, software, travel and other costs the firm bears. Net profit is the contribution margin minus
            these rows. Record the net cost, not the GST.
          </p>
          {view?.expenses.byCategory.length ? (
            <ul className="grid gap-1 text-sm sm:grid-cols-2">
              {view.expenses.byCategory.map((row) => (
                <li key={row.category} className="flex items-center justify-between border-b border-line/60 py-1">
                  <span className="capitalize text-muted-foreground">{row.category}</span>
                  <span>
                    {money(row.amountMinor)}
                    <span className="ml-1 text-xs text-muted-foreground">{row.sharePct}%</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No expenses recorded in this period.</p>
          )}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
            <label className="text-xs text-muted-foreground">
              Category
              <Select
                className="mt-1"
                value={expenseForm.category}
                onChange={(event) => setExpenseForm((current) => ({ ...current, category: event.target.value }))}
                options={[
                  { value: "salaries", label: "Salaries" },
                  { value: "rent", label: "Rent" },
                  { value: "software", label: "Software" },
                  { value: "professional", label: "Professional fees" },
                  { value: "travel", label: "Travel" },
                  { value: "marketing", label: "Marketing" },
                  { value: "other", label: "Other" },
                ]}
              />
            </label>
            <label className="text-xs text-muted-foreground sm:col-span-2">
              Description
              <Input
                className="mt-1"
                value={expenseForm.description}
                onChange={(event) => setExpenseForm((current) => ({ ...current, description: event.target.value }))}
                placeholder="Office rent — April"
              />
            </label>
            <label className="text-xs text-muted-foreground">
              Amount ₹
              <Input
                className="mt-1"
                type="number"
                min={0}
                step="0.01"
                value={expenseForm.amount}
                onChange={(event) => setExpenseForm((current) => ({ ...current, amount: event.target.value }))}
              />
            </label>
            <label className="text-xs text-muted-foreground">
              Date
              <Input
                className="mt-1"
                type="date"
                value={expenseForm.expenseDate}
                onChange={(event) => setExpenseForm((current) => ({ ...current, expenseDate: event.target.value }))}
              />
            </label>
            <label className="text-xs text-muted-foreground">
              Paid to
              <Input
                className="mt-1"
                value={expenseForm.paidTo}
                onChange={(event) => setExpenseForm((current) => ({ ...current, paidTo: event.target.value }))}
                placeholder="Landlord"
              />
            </label>
          </div>
          <Button size="sm" onClick={() => void addExpense()} disabled={savingExpense}>
            {savingExpense ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
            Record expense
          </Button>
        </div>
      </details>
    </section>
  );
}
