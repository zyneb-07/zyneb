"use client"
/**
 * Reconciliation Dashboard - shows import/match status and balance differences
 */

import { useSearchParams } from 'next/navigation';
import { useState, useEffect } from 'react';

export default function ReconciliationDashboardPage() {
  const searchParams = useSearchParams();
  const org = searchParams.get('org') || '';
  const user = searchParams.get('user') || '';

  const [imports, setImports] = useState<any[]>([]);
  const [matches, setMatches] = useState<any[]>([]);
  const [unmatched, setUnmatched] = useState<any[]>([]);
  const [balanceDiff, setBalanceDiff] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadData();
  }, [org, user]);

  const loadData = async () => {
    setLoading(true);
    try {
      const importUrl = new URL('/api/statements/import?' + new URLSearchParams({
        org: org,
        user: user,
        page: '1',
        limit: '50',
      }));
      const importResp = await fetch(importUrl.toString(), {
        headers: { 'Content-Type': 'application/json' },
      });
      const importData = await importResp.json();
      setImports(importData.importedTransactions || []);

      const matchUrl = new URL('/api/statements/match?' + new URLSearchParams({
        org: org,
        user: user,
      }));
      const matchResp = await fetch(matchUrl.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bankRows: imports.map((t: any) => ({
            date: t.date,
            description: t.description,
            debit: t.debit,
            credit: t.credit,
          })),
          ledgerInvoices: [],
          options: { dateWindowDays: 3, minNarrationScore: 0.6 },
        }),
      });
      const matchData = await matchResp.json();

      setMatches(matchData.results || []);
      setUnmatched(matchData.unmatched || []);
      setBalanceDiff(matchData.summary?.balanceDiff || 0);
    } catch (error: any) {
      console.error('Failed to load reconciliation data:', error);
    } finally {
      setLoading(false);
    }
  };

  const approveTransaction = async (ledgerId: string) => {
    try {
      const resp = await fetch('/api/statements/validation/report/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ledgerId, org, user }),
      });
      const data = await resp.json();
      return data.success;
    } catch (error) {
      console.error('Failed to approve transaction:', error);
      return false;
    }
  };

  const rejectTransaction = async (bankRowId: string) => {
    try {
      const resp = await fetch('/api/statements/validation/reject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankRowId, org, user }),
      });
      const data = await resp.json();
      return data.success;
    } catch (error) {
      console.error('Failed to reject transaction:', error);
      return false;
    }
  };

  const exportReport = async () => {
    try {
      const resp = await fetch('/api/statements/validation/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ org, user }),
      });
      const data = await resp.json();
      if (data.downloadUrl) {
        window.open(data.downloadUrl, '_blank');
      }
      return data.success;
    } catch (error) {
      console.error('Failed to export report:', error);
      return false;
    }
  };

  return (
    <div>
      <h1>Bank Reconciliation Dashboard</h1>

      <div>{loading ? (
        <p>Loading reconciliation data...</p>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
            <div>
              <h4 className="font-medium">Imported</h4>
              <p className="text-2xl font-bold">{imports.length}</p>
            </div>

            <div>
              <h4 className="font-medium">Matched</h4>
              <p className="text-2xl font-bold green-600">{matches.length}</p>
            </div>

            <div>
              <h4 className="font-medium">Unmatched</h4>
              <p className="text-2xl font-bold red-600">{unmatched.length}</p>
            </div>
          </div>

          <div className="mt-4">
            <button onClick={exportReport} className="btn btn-primary mr-2">
              Export Report
            </button>
            <button onClick={() => window.history.back()} className="btn btn-secondary">
              Back
            </button>
          </div>

          <div className="mt-6">
            <h3 className="font-semibold mb-4">Matched Transactions</h3>
            <table className="border w-full rounded-md">
              <thead>
                <tr className="bg-surface-3">
                  <th className="border p-2">Bank Date</th>
                  <th className="border p-2">Description</th>
                  <th className="border p-2">Amount</th>
                  <th className="border p-2">Ledger</th>
                  <th className="border p-2">Match Type</th>
                  <th className="border p-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((m: any) => (
                  <tr key={m.bankRow.id} className="border-b">
                    <td className="border p-2">{m.bankRow.date.toLocaleDateString()}</td>
                    <td className="border p-2">{m.bankRow.description}</td>
                    <td className="border p-2">{m.bankRow.debit || m.bankRow.credit}</td>
                    <td className="border p-2">{m.ledgerDescription}</td>
                    <td className="border p-2">
                      <span className={m.narrationScore > 0.8 ? 'badge bg-default' : 'badge bg-secondary'}>
                        {m.narrationScore > 0.8 ? 'High Confidence' : m.narrationScore > 0.6 ? 'Medium' : 'Low'}
                      </span>
                    </td>
                    <td className="border p-2">
                      {m.ledgerId ? (
                        <button
                          onClick={() => approveTransaction(m.ledgerId)}
                          className="btn btn-sm btn-success"
                          title="Approve this match"
                        >
                          Approve
                        </button>
                      ) : (
                        <button
                          onClick={() => rejectTransaction(m.bankRow.id)}
                          className="btn btn-sm btn-danger"
                          title="Reject this unmatched transaction"
                        >
                          Reject
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6">
            <h3 className="font-semibold mb-4">Unmatched Transactions</h3>
            <table className="border w-full rounded-md">
              <thead>
                <tr className="bg-surface-3">
                  <th className="border p-2">Bank Date</th>
                  <th className="border p-2">Description</th>
                  <th className="border p-2">Amount</th>
                  <th className="border p-2">Reason</th>
                  <th className="border p-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {unmatched.map((u: any) => (
                  <tr key={u.bankRow.id} className="border-b">
                    <td className="border p-2">{u.bankRow.date.toLocaleDateString()}</td>
                    <td className="border p-2">{u.bankRow.description}</td>
                    <td className="border p-2">{u.bankRow.debit || u.bankRow.credit}</td>
                    <td className="border p-2">{u.note}</td>
                    <td className="border p-2">
                      <button
        onClick={() => rejectTransaction(u.bankRow.id)}
        className="btn btn-sm btn-danger"
        title="Reject this unmatched transaction"
      >
        Reject
      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6">
            <h3 className="font-semibold mb-4">Balance Difference</h3>
            <p className={balanceDiff > 0 ? 'text-danger-foreground text-3xl font-bold' : 'text-success-foreground text-3xl font-bold'}>
              ₹{balanceDiff.toFixed(2)}
            </p>
            <p className="text-sm text-muted-foreground">
              Opening − Closing balance difference
            </p>
          </div>
        </>
      )}
      </div>
    </div>
  );
}