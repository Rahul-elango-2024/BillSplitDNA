import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Calendar, Plus, Search, Users } from "lucide-react";
import { listGroups } from "../api/groups";
import CreateGroupModal from "../components/ui/CreateGroupModal";
import { useAuth } from "../context/AuthContext";
import { extractApiError } from "../utils/errors";

export default function GroupsPage() {
  const { user } = useAuth();
  const [groups, setGroups] = useState([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const loadGroups = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await listGroups();
      setGroups(data);
    } catch (err) {
      setError(extractApiError(err, "Unable to fetch groups."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  const filtered = groups.filter((group) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      group.name.toLowerCase().includes(q) ||
      (group.description || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Group Management</h2>
          <p className="mt-1 text-sm text-slate-500">
            Create expense groups, inspect memberships, and open group details.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-mint-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-mint-600"
        >
          <Plus className="h-4 w-4" />
          Create Group
        </button>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search groups by name or description..."
          className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 shadow-sm outline-none transition focus:border-mint-500 focus:ring-2 focus:ring-mint-500/20"
        />
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((item) => (
            <div key={item} className="h-44 animate-pulse rounded-2xl bg-slate-200/70" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm">
          <Users className="mx-auto h-9 w-9 text-slate-400" />
          <p className="mt-3 text-base font-semibold text-slate-800">
            {groups.length === 0 ? "You are not in any groups yet" : "No groups match your search"}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {groups.length === 0
              ? "Click Create Group to start organizing shared expenses."
              : "Try clearing your search filter or create a new group."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((group) => (
            <div
              key={group.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-mint-500/40 hover:shadow-md"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-lg font-bold text-slate-900">{group.name}</h3>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                      group.my_role === "admin"
                        ? "bg-mint-50 text-mint-600"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {group.my_role}
                  </span>
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-slate-500">
                  {group.description || "No description added yet."}
                </p>
              </div>

              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                    <Users className="h-3.5 w-3.5 text-mint-500" />
                    {group.member_count} {group.member_count === 1 ? "member" : "members"}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    {new Date(group.created_at).toLocaleDateString()}
                  </span>
                </div>

                <Link
                  to={`/groups/${group.id}`}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-navy-800"
                >
                  Open Group Details <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      <CreateGroupModal
        open={createOpen}
        defaultCurrency={user?.default_currency || "USD"}
        onClose={() => setCreateOpen(false)}
        onCreated={() => loadGroups()}
      />
    </div>
  );
}
