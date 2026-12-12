"use client";

import { AlertTriangle, CheckCircle2, ClipboardList, Loader2, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Badge, Card, CardContent } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/client/api";

/**
 * Shared exception review queue.
 *
 * Every reconciliation (GST, TDS, bank, ledger) writes here. The row is not a
 * comment: it carries the evidence, an owner, a due date and an append-only
 * trail. Closing it needs a note, so a resolved exception always says how it
 * was cleared.
 */

type Severity = "critical" | "warning" | "info";
type Status = "open" | "assigned" | "resolved" | "dismissed";

interface ExceptionEvent {
  id: string;
  kind: string;
  actorId: string;
  note: string | null;
  createdAt: string;
}

interface ExceptionRow {
  id: string;
  source: string;
  sourceRef: string;
  title: string;
  detail: string;
  amountMinor: number;
  severity: Severity;
  status: Status;
  ownerId: string | null;
  ownerName: string | null;
  dueDate: string | null;
  evidence: string[];
  resolutionNote: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  events: ExceptionEvent[];
}

interface ExceptionSummary {
  total: number;
  open: number;
  assigned: number;
  resolved: number;
  dismissed: number;
  critical: number;
  overdue: number;
}

interface Member {
  userId: string;
  name: string;
  role: string;
}

const SOURCE_LABEL: Record<string, string> = {
  gst: "GST",
  tds: "TDS",
  bank: "Bank",
  ledger: "Ledger",
};

const STATUS_TONE: Record<Status, "critical" | "warning" | "success" | "default" | "info"> = {
  open: "critical",
  assigned: "warning",
  resolved: "success",
  dismissed: "default",
};

const SEVERITY_TONE: Record<Severity, "critical" | "warning" | "info"> = {
  critical: "critical",
  warning: "warning",
  info: "info",
};

function money(minor: number): string {
  return `₹${(minor / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function fmt(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : iso;
}

export function ExceptionQueue({ version = 0 }: { version?: number }) {
  const [rows, setRows] = useState<ExceptionRow[]>([]);
  const [summary, setSummary] = useState<ExceptionSummary | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [filter, setFilter] = useState<"live" | "all" | "closed">("live");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [ownerDraft, setOwnerDraft] = useState<Record<string, string>>({});
  const [dueDraft, setDueDraft] = useState<Record<string, string>>({});
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [queue, memberData] = await Promise.all([
        api<{ exceptions: ExceptionRow[]; summary: ExceptionSummary }>("/api/organization/exceptions"),
        api<{ members: Member[] }>("/api/organization/members").catch(() => ({ members: [] })),
      ]);
      setRows(queue.exceptions);
      setSummary(queue.summary);
      setMembers(memberData.members);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, version]);

  const patch = useCallback(
    async (id: string, body: Record<string, unknown>, message: string) => {
      setBusy(id);
      setError(null);
      setNotice(null);
      try {
        await api(`/api/organization/exceptions/${id}`, { method: "PATCH", body: JSON.stringify(body) });
        setNotice(message);
        await load();
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setBusy(null);
      }
    },
    [load],
  );

  const visible = rows.filter((row) => {
    const live = row.status === "open" || row.status === "assigned";
    if (filter === "live") return live;
    if (filter === "closed") return !live;
    return true;
  });

  return (
    <section className="mt-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-h3 text-foreground">
            <ClipboardList aria-hidden className="size-5" /> Exception review queue
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-muted">
            Every GST, TDS, bank and ledger exception lands here with its evidence, an owner, a due date and a close
            note. Re-running a reconciliation refreshes the same row instead of duplicating it.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={filter === "live" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setFilter("live")}
          >
            Open {summary?.open ?? 0}
          </Button>
          <Button
            type="button"
            variant={filter === "all" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setFilter("all")}
          >
            All {summary?.total ?? 0}
          </Button>
          <Button
            type="button"
            variant={filter === "closed" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setFilter("closed")}
          >
            Closed {(summary?.resolved ?? 0) + (summary?.dismissed ?? 0)}
          </Button>
        </div>
      </div>

      {summary && summary.overdue > 0 ? (
        <div className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-foreground">
          <AlertTriangle aria-hidden className="mr-1 inline size-4 text-danger" />
          {summary.overdue} exception{summary.overdue === 1 ? "" : "s"} past the due date. Assign an owner and a new
          date, or close them with a note.
        </div>
      ) : null}

      {notice ? (
        <p className="rounded-md border border-success/30 bg-success/10 px-3 py-2 text-sm text-success-foreground">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-foreground">
          <AlertTriangle aria-hidden className="mr-1 inline size-4 text-danger" />
          {error}
        </p>
      ) : null}

      {loading && rows.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Loader2 aria-hidden className="size-4 animate-spin" /> Loading the queue…
        </p>
      ) : visible.length === 0 ? (
        <Card>
          <CardContent className="text-sm text-muted">
            {filter === "closed"
              ? "Nothing has been closed yet."
              : "No tracked exceptions. Run a reconciliation and choose “Track exceptions” to open the queue."}
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {visible.map((row) => {
            const closed = row.status === "resolved" || row.status === "dismissed";
            const isBusy = busy === row.id;
            return (
              <li key={row.id}>
                <Card>
                  <CardContent className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">{row.title}</p>
                        <p className="mt-1 text-caption text-muted">
                          {SOURCE_LABEL[row.source] ?? row.source} · {row.sourceRef}
                          {row.amountMinor > 0 ? ` · ${money(row.amountMinor)} at risk` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-1">
                        <Badge variant={SEVERITY_TONE[row.severity]}>{row.severity}</Badge>
                        <Badge variant={STATUS_TONE[row.status]}>{row.status}</Badge>
                      </div>
                    </div>

                    <p className="text-sm text-muted">{row.detail}</p>

                    <div className="flex flex-wrap gap-4 text-caption text-muted">
                      <span>Owner: {row.ownerName ?? "unassigned"}</span>
                      <span>Due: {fmt(row.dueDate)}</span>
                      <span>Raised: {fmt(row.createdAt)}</span>
                      {row.resolutionNote ? <span>Close note: {row.resolutionNote}</span> : null}
                    </div>

                    {row.evidence.length > 0 ? (
                      <details className="text-caption text-muted">
                        <summary className="cursor-pointer hover:text-foreground">
                          Evidence ({row.evidence.length})
                        </summary>
                        <ul className="mt-1 list-disc space-y-0.5 pl-5">
                          {row.evidence.map((line, index) => (
                            <li key={`${row.id}-ev-${index}`}>{line}</li>
                          ))}
                        </ul>
                      </details>
                    ) : null}

                    <details className="text-caption text-muted">
                      <summary className="cursor-pointer hover:text-foreground">Trail ({row.events.length})</summary>
                      <ul className="mt-1 space-y-0.5">
                        {row.events.map((event) => (
                          <li key={event.id}>
                            <span className="uppercase tracking-wide">{event.kind}</span> · {fmt(event.createdAt)}
                            {event.note ? ` · ${event.note}` : ""}
                          </li>
                        ))}
                      </ul>
                    </details>

                    {closed ? (
                      <div className="flex flex-wrap items-center gap-2 border-t border-line/60 pt-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={isBusy}
                          onClick={() => void patch(row.id, { action: "reopen" }, "Exception reopened.")}
                          icon={<RotateCcw aria-hidden className="size-3.5" />}
                        >
                          Reopen
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-2 border-t border-line/60 pt-2">
                        <div className="flex flex-wrap items-end gap-2">
                          <label className="text-caption text-muted">
                            Assign to
                            <Select
                              className="mt-1"
                              value={ownerDraft[row.id] ?? row.ownerId ?? ""}
                              onChange={(event) =>
                                setOwnerDraft((current) => ({ ...current, [row.id]: event.target.value }))
                              }
                              placeholder="Choose a member"
                              options={members.map((member) => ({
                                value: member.userId,
                                label: `${member.name} (${member.role})`,
                              }))}
                            />
                          </label>
                          <label className="text-caption text-muted">
                            Due
                            <Input
                              className="mt-1"
                              type="date"
                              value={dueDraft[row.id] ?? row.dueDate ?? ""}
                              onChange={(event) =>
                                setDueDraft((current) => ({ ...current, [row.id]: event.target.value }))
                              }
                            />
                          </label>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={isBusy || !(ownerDraft[row.id] ?? row.ownerId)}
                            onClick={() =>
                              void patch(
                                row.id,
                                {
                                  action: "assign",
                                  ownerId: ownerDraft[row.id] ?? row.ownerId,
                                  dueDate: dueDraft[row.id] || row.dueDate || null,
                                },
                                "Exception assigned.",
                              )
                            }
                          >
                            Assign
                          </Button>
                        </div>
                        <div className="flex flex-wrap items-end gap-2">
                          <label className="min-w-[220px] flex-1 text-caption text-muted">
                            Close note (required to resolve)
                            <Input
                              className="mt-1"
                              value={noteDraft[row.id] ?? ""}
                              onChange={(event) =>
                                setNoteDraft((current) => ({ ...current, [row.id]: event.target.value }))
                              }
                              placeholder="Supplier filed GSTR-1; credit availed this month."
                            />
                          </label>
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy || (noteDraft[row.id] ?? "").trim().length < 3}
                            onClick={() =>
                              void patch(row.id, { action: "resolve", note: noteDraft[row.id] }, "Exception resolved.")
                            }
                            icon={<CheckCircle2 aria-hidden className="size-3.5" />}
                          >
                            Resolve
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={isBusy || (noteDraft[row.id] ?? "").trim().length < 3}
                            onClick={() =>
                              void patch(row.id, { action: "dismiss", note: noteDraft[row.id] }, "Exception dismissed.")
                            }
                          >
                            Dismiss
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={isBusy || (noteDraft[row.id] ?? "").trim().length < 1}
                            onClick={() =>
                              void patch(row.id, { action: "note", note: noteDraft[row.id] }, "Note added.")
                            }
                          >
                            Add note
                          </Button>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
