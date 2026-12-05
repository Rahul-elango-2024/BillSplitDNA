import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Calendar, Plus, Receipt, Search, Users } from "lucide-react";
import { EXPENSE_CATEGORIES, listAllExpenses } from "../api/expenses";
import { getGroupDetails, listGroups } from "../api/groups";
import ExpenseFormModal from "../components/expenses/ExpenseFormModal";
import { useAuth } from "../context/AuthContext";
import { formatMoney } from "../utils/currency";
import { extractApiError } from "../utils/errors";

export default function ExpensesPage() {
  const { user } = useAuth();
  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [selectedGroupDetail, setSelectedGroupDetail] = useState(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [expensesData, setExpensesData] = useState({ items: [], total: 0, total_amount: "0.00" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [formOpen, setFormOpen] = useState(false);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [grpList, expResp] = await Promise.all([
        listGroups(),
        listAllExpenses({
          group_id: selectedGroupId || undefined,
          search: search.trim() || undefined,
          category: category || undefined,
        }),
      ]);
      setGroups(grpList);
      setExpensesData(expResp);
    } catch (err) {
      setError(extractApiError(err, "Unable to load expenses."));
    } finally {
      setLoading(false);
    }
  }, [selectedGroupId, search, category]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  const handleOpenAddExpense = async () => {
    const targetGroupId = selectedGroupId || groups[0]?.id;
    if (!targetGroupId) return;
    setError("");
    try {
      const detail = await getGroupDetails(targetGroupId);
      setSelectedGroupDetail(detail);
      setFormOpen(true);
    } catch (err) {
      setError(extractApiError(err, "Unable to load group members."));
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Expense Management</h2>
          <p className="mt-1 text-sm text-slate-500">
            Inspect expenses across all your groups or jump into a group ledger to edit &amp; filter.
          </p>
        </div>

        {groups.length > 0 && (
          <button
            type="button"
            onClick={handleOpenAddExpense}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-mint-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-mint-600"
          >
            <Plus className="h-4 w-4" />
            Add Expense
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      )}

      {feedback && (
        <div className="rounded-2xl border border-mint-500/30 bg-mint-50 px-4 py-3 text-sm font-medium text-mint-700">
          {feedback}
        </div>
      )}

      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search expense description..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
          />
        </div>

        <select
          value={selectedGroupId}
          onChange={(e) => setSelectedGroupId(e.target.value)}
          aria-label="Filter by group"
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
        >
          <option value="">All my groups</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter by category"
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
        >
          <option value="">All categories</option>
          {EXPENSE_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-14 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <div className="p-10 text-center">
            <Users className="mx-auto h-9 w-9 text-slate-400" />
            <p className="mt-3 text-base font-semibold text-slate-800">Create a group first</p>
            <p className="mt-1 text-sm text-slate-500">
              Expenses belong to groups. Create or join a group to start recording expenses.
            </p>
            <Link
              to="/groups"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-mint-500 px-4 py-2 text-xs font-semibold text-white hover:bg-mint-600"
            >
              Go to Group Management <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : expensesData.items.length === 0 ? (
          <div className="p-10 text-center">
            <Receipt className="mx-auto h-9 w-9 text-slate-400" />
            <p className="mt-3 text-base font-semibold text-slate-800">No expenses recorded yet</p>
            <p className="mt-1 text-sm text-slate-500">
              Add an expense above or open a group to manage its expense ledger.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {expensesData.items.map((exp) => (
              <Link
                key={exp.id}
                to={`/groups/${exp.group_id}/expenses`}
                className="flex flex-col justify-between gap-3 p-4 transition hover:bg-slate-50 sm:flex-row sm:items-center sm:px-6"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-slate-900">{exp.description}</p>
                    {exp.group_name && (
                      <span className="rounded-full bg-navy-900 px-2.5 py-0.5 text-[10px] font-semibold text-mint-400">
                        {exp.group_name}
                      </span>
                    )}
                    {exp.category && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                        {exp.category}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                    <span>Paid by {exp.payer.full_name}</span>
                    <span>{exp.participants.length} participants</span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      {new Date(exp.expense_date + "T00:00:00").toLocaleDateString()}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-end sm:self-center">
                  <span className="text-base font-bold tabular-nums text-slate-900">
                    {formatMoney(exp.amount, exp.currency)}
                  </span>
                  <ArrowRight className="h-4 w-4 text-slate-400" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {selectedGroupDetail && (
        <ExpenseFormModal
          open={formOpen}
          groupId={selectedGroupDetail.id}
          groupName={selectedGroupDetail.name}
          members={selectedGroupDetail.members || []}
          defaultPayerId={user?.id || ""}
          onClose={() => setFormOpen(false)}
          onSaved={async () => {
            setFeedback("Expense recorded.");
            await loadInitial();
          }}
        />
      )}
    </div>
  );
}
