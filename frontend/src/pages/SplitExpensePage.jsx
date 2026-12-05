import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, GitBranch, Receipt } from "lucide-react";
import { getExpenseDetails, listGroupExpenses } from "../api/expenses";
import { getGroupDetails, listGroups } from "../api/groups";
import { getExpenseSplit } from "../api/splits";
import SplitEditorPanel from "../components/expenses/SplitEditorPanel";
import { useAuth } from "../context/AuthContext";
import { formatMoney } from "../utils/currency";
import { extractApiError } from "../utils/errors";

export default function SplitExpensePage() {
  const { groupId: routeGroupId, expenseId: routeExpenseId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(routeGroupId || "");
  const [groupExpenses, setGroupExpenses] = useState([]);
  const [selectedExpenseId, setSelectedExpenseId] = useState(routeExpenseId || "");

  const [groupDetail, setGroupDetail] = useState(null);
  const [expenseDetail, setExpenseDetail] = useState(null);
  const [savedSplit, setSavedSplit] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setSelectedGroupId(routeGroupId || "");
    setSelectedExpenseId(routeExpenseId || "");
  }, [routeGroupId, routeExpenseId]);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const grpList = await listGroups();
      setGroups(grpList);

      const activeGroupId = routeGroupId || selectedGroupId || grpList[0]?.id || "";
      if (!activeGroupId) {
        setGroupDetail(null);
        setGroupExpenses([]);
        setExpenseDetail(null);
        setSavedSplit(null);
        setLoading(false);
        return;
      }
      setSelectedGroupId(activeGroupId);

      const [grpDet, expList] = await Promise.all([
        getGroupDetails(activeGroupId),
        listGroupExpenses(activeGroupId, { page: 1, page_size: 100 }),
      ]);
      setGroupDetail(grpDet);
      setGroupExpenses(expList.items || []);

      const activeExpenseId =
        routeExpenseId || selectedExpenseId || expList.items?.[0]?.id || "";
      if (!activeExpenseId) {
        setSelectedExpenseId("");
        setExpenseDetail(null);
        setSavedSplit(null);
        setLoading(false);
        return;
      }
      setSelectedExpenseId(activeExpenseId);

      const [expDet, splitDet] = await Promise.all([
        getExpenseDetails(activeGroupId, activeExpenseId),
        getExpenseSplit(activeGroupId, activeExpenseId),
      ]);
      setExpenseDetail(expDet);
      setSavedSplit(splitDet);
    } catch (err) {
      setError(extractApiError(err, "Unable to load expense split details."));
    } finally {
      setLoading(false);
    }
  }, [routeGroupId, routeExpenseId, selectedGroupId, selectedExpenseId]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const handleGroupChange = (newGroupId) => {
    setSelectedGroupId(newGroupId);
    setSelectedExpenseId("");
    if (routeGroupId) {
      navigate("/split");
    }
  };

  const handleExpenseChange = (newExpenseId) => {
    setSelectedExpenseId(newExpenseId);
    if (selectedGroupId && newExpenseId) {
      navigate(`/groups/${selectedGroupId}/expenses/${newExpenseId}/split`);
    }
  };

  const canModify =
    groupDetail?.my_role === "admin" || expenseDetail?.created_by === user?.id;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {selectedGroupId && (
        <Link
          to={`/groups/${selectedGroupId}/expenses`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Group Expenses
        </Link>
      )}

      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-50 px-2.5 py-0.5 text-xs font-semibold text-mint-600">
            <GitBranch className="h-3.5 w-3.5" /> Smart Splitting Engine
          </span>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            Expense Splitting
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Distribute shared bills using Equal, Exact Amount, Percentage, or Share-Based splits.
          </p>
        </div>

        {expenseDetail && (
          <div className="rounded-xl bg-navy-900 px-4 py-3 text-right text-white">
            <p className="text-[11px] font-medium text-slate-300">{expenseDetail.description}</p>
            <p className="mt-0.5 text-xl font-bold tabular-nums text-mint-400">
              {formatMoney(expenseDetail.amount, expenseDetail.currency)}
            </p>
          </div>
        )}
      </div>

      {/* Group and Expense Picker */}
      {groups.length > 0 && (
        <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2">
          <div>
            <label htmlFor="split-group-select" className="block text-xs font-semibold text-slate-700">
              Group
            </label>
            <select
              id="split-group-select"
              value={selectedGroupId}
              onChange={(e) => handleGroupChange(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="split-expense-select"
              className="block text-xs font-semibold text-slate-700"
            >
              Expense
            </label>
            <select
              id="split-expense-select"
              value={selectedExpenseId}
              onChange={(e) => handleExpenseChange(e.target.value)}
              disabled={groupExpenses.length === 0}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-mint-500 focus:bg-white disabled:opacity-50"
            >
              {groupExpenses.length === 0 ? (
                <option value="">No expenses in this group</option>
              ) : (
                groupExpenses.map((exp) => (
                  <option key={exp.id} value={exp.id}>
                    {exp.description} ({formatMoney(exp.amount, exp.currency)})
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="h-28 animate-pulse rounded-2xl bg-slate-200/70" />
          <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70" />
        </div>
      ) : !expenseDetail ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm">
          <Receipt className="mx-auto h-9 w-9 text-slate-400" />
          <p className="mt-3 text-base font-semibold text-slate-800">No expense selected</p>
          <p className="mt-1 text-sm text-slate-500">
            Record an expense inside a group first, then configure how it is split.
          </p>
          <Link
            to={selectedGroupId ? `/groups/${selectedGroupId}/expenses` : "/groups"}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-mint-500 px-4 py-2 text-xs font-semibold text-white hover:bg-mint-600"
          >
            Go to Expenses
          </Link>
        </div>
      ) : (
        <SplitEditorPanel
          groupId={selectedGroupId}
          expense={expenseDetail}
          members={groupDetail?.members || []}
          savedSplit={savedSplit}
          canModify={canModify}
          onSaved={async (updated) => {
            setSavedSplit(updated);
            const refreshedExp = await getExpenseDetails(selectedGroupId, expenseDetail.id);
            setExpenseDetail(refreshedExp);
          }}
        />
      )}
    </div>
  );
}
