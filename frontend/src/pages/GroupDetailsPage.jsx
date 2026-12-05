import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowLeftRight,
  Calendar,
  History,
  Pencil,
  Receipt,
  Scale,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import {
  addGroupMember,
  deleteGroup,
  getGroupDetails,
  removeGroupMember,
  updateGroup,
} from "../api/groups";
import AvatarBadge from "../components/ui/AvatarBadge";
import ConfirmModal from "../components/ui/ConfirmModal";
import { useAuth } from "../context/AuthContext";
import { extractApiError } from "../utils/errors";

const CURRENCIES = ["USD", "INR", "EUR", "GBP", "CAD", "AUD"];

export default function GroupDetailsPage() {
  const { groupId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [group, setGroup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");

  // Edit group state (admin only)
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCurrency, setEditCurrency] = useState("USD");
  const [savingEdit, setSavingEdit] = useState(false);

  // Add member state (admin only)
  const [memberEmail, setMemberEmail] = useState("");
  const [addingMember, setAddingMember] = useState(false);

  // Confirmation modals
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState(false);
  const [deletingGroup, setDeletingGroup] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState(null);
  const [removingMember, setRemovingMember] = useState(false);

  const loadGroup = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getGroupDetails(groupId);
      setGroup(data);
      setEditName(data.name);
      setEditDescription(data.description || "");
      setEditCurrency(data.currency);
    } catch (err) {
      setError(extractApiError(err, "Unable to load group details."));
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    loadGroup();
  }, [loadGroup]);

  const isAdmin = group?.my_role === "admin";
  const adminCount = group?.members?.filter((m) => m.role === "admin").length || 0;

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setActionError("");
    setActionSuccess("");
    if (editName.trim().length < 2) {
      setActionError("Group name must be at least 2 characters.");
      return;
    }

    setSavingEdit(true);
    try {
      const updated = await updateGroup(groupId, {
        name: editName.trim(),
        description: editDescription.trim() || null,
        currency: editCurrency,
      });
      setGroup(updated);
      setEditing(false);
      setActionSuccess("Group details updated.");
    } catch (err) {
      setActionError(extractApiError(err, "Failed to update group."));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    setActionError("");
    setActionSuccess("");
    if (!memberEmail.trim()) {
      setActionError("Please enter a registered user's email address.");
      return;
    }

    setAddingMember(true);
    try {
      await addGroupMember(groupId, memberEmail.trim().toLowerCase());
      setMemberEmail("");
      setActionSuccess("Member added to the group.");
      await loadGroup();
    } catch (err) {
      setActionError(extractApiError(err, "Unable to add member."));
    } finally {
      setAddingMember(false);
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!memberToRemove) return;
    setActionError("");
    setActionSuccess("");
    setRemovingMember(true);
    try {
      await removeGroupMember(groupId, memberToRemove.user_id);
      setMemberToRemove(null);
      setActionSuccess("Member removed from the group.");
      await loadGroup();
    } catch (err) {
      setMemberToRemove(null);
      setActionError(extractApiError(err, "Unable to remove member."));
    } finally {
      setRemovingMember(false);
    }
  };

  const handleConfirmDeleteGroup = async () => {
    setDeletingGroup(true);
    setActionError("");
    try {
      await deleteGroup(groupId);
      navigate("/groups", { replace: true });
    } catch (err) {
      setConfirmDeleteGroup(false);
      setActionError(extractApiError(err, "Unable to delete group."));
    } finally {
      setDeletingGroup(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="h-36 animate-pulse rounded-2xl bg-slate-200/70" />
        <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70" />
      </div>
    );
  }

  if (error || !group) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-rose-200 bg-white p-8 shadow-sm">
        <h2 className="text-lg font-bold text-rose-700">Cannot Open Group</h2>
        <p className="mt-2 text-sm text-slate-600">{error || "Group not found."}</p>
        <Link
          to="/groups"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Groups
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link
        to="/groups"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Group Management
      </Link>

      {actionError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
        >
          {actionError}
        </div>
      )}

      {actionSuccess && (
        <div className="rounded-2xl border border-mint-500/30 bg-mint-50 px-4 py-3 text-sm font-medium text-mint-700">
          {actionSuccess}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        {editing ? (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Edit Group Details</h2>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                Cancel
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">Group Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Currency</label>
                <select
                  value={editCurrency}
                  onChange={(e) => setEditCurrency(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
                >
                  {CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Description</label>
              <textarea
                rows={2}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-xl bg-mint-500 px-4 py-2 text-xs font-semibold text-white hover:bg-mint-600 disabled:opacity-60"
              >
                {savingEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">{group.name}</h2>
                <span className="rounded-full bg-navy-900 px-2.5 py-0.5 text-xs font-semibold text-mint-400">
                  {group.currency}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                    isAdmin ? "bg-mint-50 text-mint-600" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  Your role: {group.my_role}
                </span>
              </div>

              <p className="mt-2 text-sm text-slate-600">
                {group.description || "No description provided for this group."}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-mint-500" />
                  Created by <strong className="text-slate-700">{group.creator.full_name}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  {new Date(group.created_at).toLocaleDateString()}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-slate-400" />
                  {group.member_count} {group.member_count === 1 ? "member" : "members"}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Link
                to={`/groups/${groupId}/expenses`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-mint-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-mint-600"
              >
                <Receipt className="h-3.5 w-3.5" /> Group Expenses
              </Link>
              <Link
                to={`/groups/${groupId}/balances`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-navy-800"
              >
                <Scale className="h-3.5 w-3.5 text-mint-400" /> Balances
              </Link>
              <Link
                to={`/groups/${groupId}/settlements`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-mint-500" /> Settlements
              </Link>
              <Link
                to={`/groups/${groupId}/history`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <History className="h-3.5 w-3.5 text-mint-500" /> History
              </Link>
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit Group
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteGroup(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete Group
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">
              Group Members ({group.members.length})
            </h3>
          </div>

          <div className="mt-4 divide-y divide-slate-100">
            {group.members.map((member) => {
              const isLastAdmin = member.role === "admin" && adminCount <= 1;
              const isSelf = member.user_id === user?.id;

              return (
                <div
                  key={member.user_id}
                  className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                >
                  <div className="flex items-center gap-3">
                    <AvatarBadge name={member.full_name} color={member.avatar_color} size="md" />
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          {member.full_name}
                          {isSelf && (
                            <span className="ml-1.5 text-xs font-normal text-slate-400">
                              (you)
                            </span>
                          )}
                        </p>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            member.role === "admin"
                              ? "bg-mint-50 text-mint-600"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {member.role}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">{member.email}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-center">
                    <span className="text-[11px] text-slate-400">
                      Joined {new Date(member.joined_at).toLocaleDateString()}
                    </span>

                    {isAdmin && (
                      <button
                        type="button"
                        disabled={isLastAdmin}
                        title={
                          isLastAdmin
                            ? "Cannot remove the last admin from the group"
                            : `Remove ${member.full_name}`
                        }
                        onClick={() => setMemberToRemove(member)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-rose-600 transition hover:border-rose-200 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <UserMinus className="h-3.5 w-3.5" /> Remove
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          {isAdmin ? (
            <>
              <h3 className="text-base font-bold text-slate-900">Add Member</h3>
              <p className="mt-1 text-xs text-slate-500">
                Add an existing registered BillSplitDNA user by email address.
              </p>

              <form onSubmit={handleAddMember} className="mt-4 space-y-3">
                <div>
                  <label htmlFor="member-email" className="block text-xs font-semibold text-slate-700">
                    Registered User Email
                  </label>
                  <input
                    id="member-email"
                    type="email"
                    required
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    placeholder="teammate@example.com"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white focus:ring-2 focus:ring-mint-500/20"
                  />
                </div>

                <button
                  type="submit"
                  disabled={addingMember}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-mint-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-mint-600 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <UserPlus className="h-4 w-4" />
                  {addingMember ? "Adding..." : "Add Member"}
                </button>
              </form>
            </>
          ) : (
            <div>
              <h3 className="text-base font-bold text-slate-900">Member Permissions</h3>
              <p className="mt-2 text-sm text-slate-600">
                You are a <strong className="text-slate-900">Member</strong> of this group. Only
                group admins can edit group details, delete the group, or add and remove members.
              </p>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmDeleteGroup}
        title="Delete Group"
        message={`Are you sure you want to delete "${group.name}"? All memberships for this group will be permanently removed.`}
        confirmLabel="Delete Group"
        loading={deletingGroup}
        onConfirm={handleConfirmDeleteGroup}
        onCancel={() => setConfirmDeleteGroup(false)}
      />

      <ConfirmModal
        open={Boolean(memberToRemove)}
        title="Remove Member"
        message={
          memberToRemove
            ? `Remove ${memberToRemove.full_name} (${memberToRemove.email}) from "${group.name}"?`
            : ""
        }
        confirmLabel="Remove Member"
        loading={removingMember}
        onConfirm={handleConfirmRemoveMember}
        onCancel={() => setMemberToRemove(null)}
      />
    </div>
  );
}
