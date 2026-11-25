"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { requireAuth } from "@/lib/auth/guard";
import { useDSC } from "@/lib/contexts";

interface EngagementSummary {
  id: string;
  name: string;
  code: string | null;
  gstin: string | null;
  status: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  clientName: string;
  clientId: string;
}

interface EngagementTeamMember {
  id: string;
  userId: string;
  practiceRole: string;
  userName: string | null;
  userEmail: string | null;
  assignedAt: string;
}

interface EngagementDetails {
  engagement: EngagementSummary;
  team: EngagementTeamMember[];
  datasetsCount: number;
  reconciliationsCount: number;
  reportsCount: number;
}

/** Engagement Details Page.
 *  Organized layout with sections/tabs:
 *  1. Overview
 *  2. Client Details
 *  3. GST Registration
 *  4. Team
 *  5. Assignments
 *  6. Datasets
 *  7. Reconciliations
 *  8. Reports
 *  9. Activity History
 */
export default function EngagementDetailsPage() {
  const { engagementId } = useParams();
  const router = useRouter();
  const { user, organization } = requireAuth();
  const { capability, isValid, daysUntilExpiry, isConfigured } = useDSC();

  const [engagement, setEngagement] = useState<EngagementDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openModal, setOpenModal] = useState(false);
  const [newMember, setNewMember] = useState<{ userId: string; practiceRole: string }>({
    userId: "",
    practiceRole: "ASSISTANT",
  });

  const loadEngagement = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch(`/api/organization/engagements/${engagementId}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Engagement not found");
      const data = (await response.json()) as EngagementDetails;
      setEngagement(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load engagement");
      router.back();
    } finally {
      setLoading(false);
    }
  }, [engagementId]);

  const addMember = useCallback(async () => {
    if (!newMember.userId || !newMember.practiceRole) return;
    try {
      await fetch(`/api/organization/engagements/${engagementId}/members`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: newMember.userId,
          practiceRole: newMember.practiceRole,
        }),
      });
      setOpenModal(false);
      setNewMember({ userId: "", practiceRole: "ASSISTANT" });
      void loadEngagement();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to add member");
    }
  }, [engagementId]);

  const removeMember = useCallback(async (userId: string) => {
    if (!window.confirm("Are you sure you want to remove this member?")) return;
    try {
      await fetch(`/api/organization/engagements/${engagementId}/members?userId=${userId}`, {
        method: "DELETE",
        credentials: "include",
      });
      void loadEngagement();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to remove member");
    }
  }, [engagementId]);

  const updateMemberRole = useCallback(async (memberId: string, newRole: string) => {
    if (!window.confirm(`Update member role to ${newRole}?`)) return;
    try {
      await fetch(`/api/organization/engagements/${engagementId}/members`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          engagementId,
          userId: memberId,
          practiceRole: newRole,
        }),
      });
      void loadEngagement();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update member role");
    }
  }, [engagementId]);

  useEffect(() => {
    void loadEngagement();
  }, [loadEngagement]);

  if (loading) {
    return (
      <div className="p-8">
        <div className="animate-spin rounded-bolt h-12 w-12 mx-auto mb-4"></div>
        <p className="text-gray-600">Loading engagement details…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-8 text-red-600">
        <p>{error}</p>
        <button
          onClick={() => void loadEngagement()}
          className="mt-4 text-blue-600 underline"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!engagement) {
    return (
      <div className="p-8 text-gray-600">
        <p>Engagement not found or access denied.</p>
        <button
          onClick={() => router.back()}
          className="mt-4 text-blue-600 underline"
        >
          Back to Engagements
        </button>
      </div>
    );
  }

  // Format dates
  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString("en-IN", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 py-3">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-bold text-gray-900">
              {engagement.engagement.name}
            </h1>
            <p className="text-sm text-gray-500">
              {engagement.engagement.code || "—"}
            </p>
          </div>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto p-6">
        <div className="grid lg:grid-cols-12 gap-6">

          {/* 1. Overview Section */}
          <div className="lg:col-span-8 bg-white rounded-lg p-6 shadow-sm">
            <h2 className="text-lg font-medium text-gray-500 uppercase tracking-wider mb-4">Overview</h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-gray-500">Engagement Name</p>
                <p className="font-medium text-gray-900">{engagement.engagement.name}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Reference Code</p>
                <p className="font-medium text-gray-900">{engagement.engagement.code || "—"}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Status</p>
                <span className={`inline-block px-2 py-1 rounded text-xs font-medium ${
                  engagement.engagement.status === "ACTIVE"
                    ? "bg-green-100 text-green-800"
                  : engagement.engagement.status === "ARCHIVED"
                    ? "bg-gray-100 text-gray-800"
                  : "bg-blue-100 text-blue-800"
                }`}>
                  {engagement.engagement.status}
                </span>
              </div>
              <div>
                <p className="text-sm text-gray-500">GSTIN</p>
                <p className="font-medium text-gray-900">{engagement.engagement.gstin || "—"}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Client</p>
                <p className="font-medium text-gray-900">{engagement.engagement.clientName}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Created</p>
                <p className="font-medium text-gray-900">{formatDate(engagement.engagement.createdAt)}</p>
              </div>
            </div>
            {engagement.engagement.description && (
              <div className="mt-4 p-4 bg-gray-50 rounded-lg">
                <p className="text-sm text-gray-500">Description</p>
                <p className="mt-1 break-all text-gray-800">{engagement.engagement.description}</p>
              </div>
            )}
          </div>

          {/* 2. GST Registration Section */}
          <div className="lg:col-span-4 bg-white rounded-lg p-6 shadow-sm">
            <h2 className="text-lg font-medium text-gray-500 uppercase tracking-wider mb-4">GST Registration</h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-gray-500">GSTIN</p>
                <p className="font-medium text-gray-900">{engagement.engagement.gstin || "Not specified"}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Status</p>
                <span className={`inline-block px-2 py-1 rounded text-xs font-medium ${
                  engagement.engagement.status === "ACTIVE"
                    ? "bg-green-100 text-green-800"
                  : "bg-gray-100 text-gray-800"
                }`}>
                  {engagement.engagement.status}
                </span>
              </div>
            </div>
            {engagement.engagement.gstin && (
              <p className="mt-3 text-sm text-gray-500">
                Format: 15 characters (state code + PAN + check character)
              </p>
            )}
          </div>

          {/* 3. Team Section */}
          <div className="bg-white rounded-lg p-6 shadow-sm">
            <h2 className="text-lg font-medium text-gray-500 uppercase tracking-wider mb-4">
              Team ({engagement.team.length})
            </h2>
            {engagement.team.length === 0 && (
              <p className="text-sm text-gray-500">No team members assigned.</p>
            )}
            <div className="overflow-x-auto">
              <table className="table-fixed w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 text-left text-xs text-gray-500 uppercase">
                    <th className="py-3">Name</th>
                    <th className="py-3">Role</th>
                    <th className="py-3">Assigned At</th>
                    <th className="py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {engagement.team.map((member) => (
                    <tr key={member.id} className="border-b hover:bg-gray-50">
                      <td className="py-3 font-medium">
                        {member.userName || "—"}
                      </td>
                      <td className="py-3">
                        <span className={`inline-block px-2 py-1 rounded text-xs font-medium ${{
                          PARTNER: "bg-purple-100 text-purple-800",
                          MANAGER: "bg-blue-100 text-blue-800",
                          REVIEWER: "bg-indigo-100 text-indigo-800",
                          SENIOR: "bg-teal-100 text-teal-800",
                          ASSISTANT: "bg-gray-100 text-gray-800",
                          AUDITOR: "bg-gray-100 text-gray-800",
                        }[member.practiceRole]}`}>
                          {member.practiceRole}
                        </span>
                      </td>
                      <td className="py-3 text-sm text-gray-500">
                        {new Date(member.assignedAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          onClick={() => removeMember(member.id)}
                          className="text-xs text-red-600 hover:underline"
                        >
                          Remove
                        </button>
                        <button
                          onClick={() =>
                            setNewMember({ userId: member.userId, practiceRole: member.practiceRole }),
                            setOpenModal(true)
                          }
                          className="text-xs text-blue-600 hover:underline ml-2"
                        >
                          Update
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Add Member Modal */}
            {openModal && (
              <div className="fixed inset-0 bg-black/50 backdrop-blur z-50 flex items-center justify-center p-4">
                <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-xl">
                  <h3 className="text-lg font-medium text-gray-900 mb-4">Add/Update Team Member</h3>
                  <div className="grid grid-cols-2 gap-4 mb-4">
                    <div>
                      <label className="block text-sm text-gray-500 mb-1">
                        User ID
                      </label>
                      <input
                        value={newMember.userId}
                        onChange={(e) =>
                          setNewMember({ ...newMember, userId: e.target.value })
                        }
                        type="text"
                        className="w-full border rounded px-3 py-2"
                        placeholder="userId"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-sm text-gray-500 mb-1">
                        Practice Role
                      </label>
                      <select
                        value={newMember.practiceRole}
                        onChange={(e) =>
                          setNewMember({ ...newMember, practiceRole: e.target.value })
                        }
                        className="w-full border rounded px-3 py-2"
                      >
                        <option value="PARTNER">PARTNER</option>
                        <option value="MANAGER">MANAGER</option>
                        <option value="REVIEWER">REVIEWER</option>
                        <option value="SENIOR">SENIOR</option>
                        <option value="ASSISTANT">ASSISTANT</option>
                        <option value="AUDITOR">AUDITOR</option>
                      </select>
                    </div>
                  </div>
                  <div className="flex justify-end gap-3 mt-6">
                    <button
                      onClick={() => {
                        setOpenModal(false);
                        setNewMember({ userId: "", practiceRole: "ASSISTANT" });
                      }}
                      className="px-4 py-2 text-gray-500 hover:text-gray-700"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={addMember}
                      className="px-4 py-2 bg-blue-600 text-white hover:bg-blue-700"
                    >
                      {openModal ? "Update" : "Add"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 4. Assignments Section */}
          <div className="lg:col-span-4 bg-white rounded-lg p-6 shadow-sm">
            <h2 className="text-lg font-medium text-gray-500 uppercase tracking-wider mb-4">
              Assignments
            </h2>
            {engagement.engagement.assignedManagerId && (
              <div className="mb-4 p-3 bg-blue-50 rounded-lg">
                <p className="text-sm text-gray-500">Manager</p>
                <p className="font-medium text-gray-900">
                  {engagement.team.find((m) => m.practiceRole === "MANAGER")?.userName ||
                    "—"}
                </p>
              </div>
            )}
            {engagement.engagement.assignedReviewerId && (
              <div className="mb-4 p-3 bg-indigo-50 rounded-lg">
                <p className="text-sm text-gray-500">Reviewer</p>
                <p className="font-medium text-gray-900">
                  {engagement.team.find((m) => m.practiceRole === "REVIEWER")?.userName ||
                    "—"}
                </p>
              </div>
            )}
            {!(engagement.engagement.assignedManagerId || engagement.engagement.assignedReviewerId) && (
              <p className="text-sm text-gray-500">
                No manager or reviewer assigned. Use the team section above to assign.
              </p>
            )}
          </div>

          {/* 5. Statistics Section */}
          <div className="lg:col-span-12 mt-4 bg-white rounded-lg p-6 shadow-sm">
            <h2 className="text-lg font-medium text-gray-500 uppercase tracking-wider mb-4">
              Activity Summary
            </h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-gray-500">Datasets</p>
                <p className="font-medium text-gray-900">{engagement.datasetsCount}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Reconciliations</p>
                <p className="font-medium text-gray-900">
                  {engagement.reconciliationsCount}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Reports</p>
                <p className="font-medium text-gray-900">
                  {engagement.reportsCount}
                </p>
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}