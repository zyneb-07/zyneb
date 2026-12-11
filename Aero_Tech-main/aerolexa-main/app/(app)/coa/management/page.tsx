"use client"
/**
 * Account Management Workspace - simplified version
 */

import { useSearchParams } from 'next/navigation';
import { useState, useEffect } from 'react';

export default function AccountManagementPage() {
  const sp = useSearchParams();
  const org = sp.get('org') || '';
  const user = sp.get('user') || '';

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [filters, setFilters] = useState({
    classification: '',
    kind: '',
    isActive: '',
    isPostable: '',
    search: '',
  });

  const [accounts, setAccounts] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadAccounts();
  }, [filters.search, page, limit]);

  const loadAccounts = async () => {
    setLoading(true);
    try {
      const searchParams = new URLSearchParams({
        ...filters,
        page: page.toString(),
        limit: limit.toString(),
        organizationId: org,
        userId: user,
      });

      const response = await fetch(`/api/coa/accounts?${searchParams}`, {
        headers: {
          'Content-Type': 'application/json',
        },
      });
      const data = await response.json();
      setAccounts(data.accounts);
      setTotal(data.total);
    } catch (error: any) {
      console.error('Failed to load accounts:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = (data: any) => {
    setPage(1);
    loadAccounts();
    alert(`Account ${data.code} - ${data.name} created`);
  };

  const handleDelete = (id: string, code: string, name: string) => {
    if (!window.confirm(`Delete account ${code} - ${name}?`)) return;
    fetch(`/api/coa/accounts/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
    }).then(() => {
      setPage(1);
      loadAccounts();
      alert(`Account ${code} - ${name} deleted`);
    });
  };

  return (
    <div>
      <h1>Chart of Accounts Management</h1>

      <div className="mb-4">
        <label>Search: <input
          type="text"
          value={filters.search}
          onChange={(e) => setFilters({ ...filters, search: e.target.value })}
        /></label>

        <label>
          Classification:
          <select
            value={filters.classification}
            onChange={(e) =>
              setFilters({
                ...filters,
                classification: e.target.value,
              })}
          >
            <option value="">All</option>
            <option value="ASSETS">Assets</option>
            <option value="LIABILITIES">Liabilities</option>
            <option value="EQUITY">Equity</option>
          </select>
        </label>

        <label>
          Kind:
          <select
            value={filters.kind}
            onChange={(e) =>
              setFilters({
                ...filters,
                kind: e.target.value,
              })}
          >
            <option value="">All</option>
            <option value="GROUP">Group</option>
            <option value="LEDGER">Ledger</option>
          </select>
        </label>

        <label>
          Postable:
          <select
            value={filters.isPostable}
            onChange={(e) =>
              setFilters({
                ...filters,
                isPostable: e.target.value,
              })}
          >
            <option value="">All</option>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        </label>

        <label>
          Status:
          <select
            value={filters.isActive}
            onChange={(e) =>
              setFilters({
                ...filters,
                isActive: e.target.value,
              })}
          >
            <option value="">All</option>
            <option value="true">Active</option>
            <option value="false">Archived</option>
          </select>
        </label>

        <button
          onClick={() => setPage(1)}
          className="bg-accent-strong hover:bg-accent-hover text-on-accent font-medium py-2 px-4 rounded"
        >
          Reset
        </button>
      </div>

      <div className="mb-6">
        {loading ? (
          <p>Loading...</p>
        ) : accounts.length === 0 ? (
          <p>No accounts found. Create a new account to get started.</p>
        ) : (
          <table className="border w-full rounded-md">
            <thead>
              <tr className="bg-surface-3">
                <th className="border p-2">Code</th>
                <th className="border p-2">Name</th>
                <th className="border p-2">Classification</th>
                <th className="border p-2">Postable</th>
                <th className="border p-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((account: any) => (
                <tr key={account.id} className="border-b">
                  <td className="border p-2">{account.code}</td>
                  <td className="border p-2">{account.name}</td>
                  <td className="border p-2">
                    <span>{account.classification}</span>
                  </td>
                  <td className="border p-2">
                    <span>{account.isPostable ? 'Yes' : 'No'}</span>
                  </td>
                  <td className="border p-2">
                    <button
                      className="text-danger-foreground hover:text-danger-foreground"
                      onClick={() => handleDelete(account.id, account.code, account.name)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {total > 0 && (
        <div className="text-right">
          <span>
            Page {page} of {Math.ceil(total / limit)}
          </span>
        </div>
      )}
    </div>
  );
}