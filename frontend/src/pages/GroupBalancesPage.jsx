import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  Scale,
  Users,
} from "lucide-react";
import {
  getGroupBalanceSummary,
  getGroupBalances,
  getGroupDebts,
} from "../api/balances";
import { getGroupDetails, listGroups } from "../api/groups";
import DebtSuggestionsPanel from "../components/settlements/DebtSuggestionsPanel";
import RecordRepaymentModal from "../components/settlements/RecordRepaymentModal";
import AvatarBadge from "../components/ui/AvatarBadge";
import { useAuth } from "../context/AuthContext";
import { formatMoney } from "../utils/currency";
import { extractApiError } from "../utils/errors";

export default function GroupBalancesPage() {
  const { groupId: routeGroupId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(routeGroupId || "");
  const [groupDetail, setGroupDetail] = useState(null);
  const [balancesData, setBalancesData] = useState(null);
  const [summaryData, setSummaryData] = useState(null);
  const [debtsData, setDebtsData] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const [repayModalOpen, setRepayModalOpen] = useState(false);
  const [selectedSuggestion, setSelectedSuggestion] = useState(null);

  useEffect(() => {
    setSelectedGroupId(routeGroupId || "");
  }, [routeGroupId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const grpList = await listGroups();
      setGroups(grpList);

      const activeId = routeGroupId || selectedGroupId || grpList[0]?.id || "";
      if (!activeId) {
        setGroupDetail(null);
        setBalancesData(null);
        setSummaryData(null);
        setDebtsData(null);
        setLoading(false);
        return;
      }
      setSelectedGroupId(activeId);

      const [grp, bal, sum, dbt] = await Promise.all([
        getGroupDetails(activeId),
        getGroupBalances(activeId),
        getGroupBalanceSummary(activeId),
        getGroupDebts(activeId),
      ]);
      setGroupDetail(grp);
      setBalancesData(bal);
      setSummaryData(sum);
      setDebtsData(dbt);
    } catch (err) {
      setError(extractApiError(err, "Unable to load group balances."));
    } finally {
      setLoading(false);
    }
  }, [routeGroupId, selectedGroupId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleGroupSwitch = (newId) => {
    setSelectedGroupId(newId);
    if (routeGroupId) {
      navigate(`/groups/${newId}/balances`);
    }
  };

  const isAdmin = groupDetail?.my_role === "admin";
  const currency = balancesData?.currency || "INR";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {selectedGroupId && (
        <Link
          to={`/groups/${selectedGroupId}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Back to {groupDetail?.name || "Group"}
        </Link>
      )}

      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-50 px-2.5 py-0.5 text-xs font-semibold text-mint-600">
            <Scale className="h-3.5 w-3.5" /> Balance Engine
          </span>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {balancesData ? `${balancesData.group_name} · Balances` : "Balance Dashboard"}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Net Balance = Total Paid − Total Share (adjusted by completed settlements).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {groups.length > 0 && (
            <select
              value={selectedGroupId}
              onChange={(e) => handleGroupSwitch(e.target.value)}
              aria-label="Select group"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          )}

          {selectedGroupId && (
            <Link
              to={`/groups/${selectedGroupId}/settlements`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-navy-800"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 text-mint-400" /> Settlement History
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
        >
          {error}
        </div>
      )}

      {feedback && (
        <div className="rounded-2xl border border-mint-500/30 bg-mint-50 px-4 py-3 text-sm font-medium text-mint-700">
          {feedback}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-200/70" />
            ))}
          </div>
          <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70" />
        </div>
      ) : !balancesData ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm">
          <Users className="mx-auto h-9 w-9 text-slate-400" />
          <p className="mt-3 text-base font-semibold text-slate-800">No groups available</p>
          <p className="mt-1 text-sm text-slate-500">
            Create or join a group to calculate member balances and settlements.
          </p>
          <Link
            to="/groups"
            className="mt-4 inline-flex items-center rounded-xl bg-mint-500 px-4 py-2 text-xs font-semibold text-white hover:bg-mint-600"
          >
            Go to Group Management
          </Link>
        </div>
      ) : (
        <>
          {balancesData.unsplit_expense_count > 0 && (
            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 sm:flex-row sm:items-center">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  <strong>{balancesData.unsplit_expense_count}</strong> unsplit{" "}
                  {balancesData.unsplit_expense_count === 1 ? "expense" : "expenses"} totaling{" "}
                  <strong>{formatMoney(balancesData.unsplit_expense_amount, currency)}</strong>{" "}
                  are excluded until split allocations are saved.
                </span>
              </div>
              <Link
                to={`/groups/${selectedGroupId}/expenses`}
                className="shrink-0 font-bold text-amber-900 underline"
              >
                Configure Splits
              </Link>
            </div>
          )}

          {/* KPI Summary Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Total Group Spending
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {formatMoney(summaryData?.total_expenses || "0.00", currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Finalized split expenses</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Outstanding Debt
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-rose-600">
                {formatMoney(summaryData?.total_outstanding_debt || "0.00", currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Total owed by debtors</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Outstanding Credit
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-mint-600">
                {formatMoney(summaryData?.total_outstanding_credit || "0.00", currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Total owed to creditors</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Members
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {balancesData.member_count}
              </p>
              <p className="mt-1 text-xs text-slate-500">Active ledger participants</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Reconciliation
              </p>
              <p className="mt-2 flex items-center gap-1.5 text-lg font-bold text-mint-600">
                <CheckCircle2 className="h-5 w-5" />
                {summaryData?.reconciliation_status || "RECONCILED"}
              </p>
              <p className="mt-1 text-xs tabular-nums text-slate-500">
                Net Sum: {formatMoney(balancesData.net_balance_sum, currency)}
              </p>
            </div>
          </div>

          {/* Member Balance Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-bold text-slate-900">Member Balances</h3>
              <p className="text-xs text-slate-500">
                Positive balances receive money; negative balances owe money.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-6 py-3.5">Member</th>
                    <th className="px-4 py-3.5 text-right">Total Paid</th>
                    <th className="px-4 py-3.5 text-right">Total Share</th>
                    <th className="px-4 py-3.5 text-right">Net Balance</th>
                    <th className="px-6 py-3.5 text-right">Receive / Pay Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {balancesData.members.map((m) => {
                    const isCreditor = m.status === "creditor";
                    const isDebtor = m.status === "debtor";
                    const absDisplay = String(m.net_balance).startsWith("-")
                      ? String(m.net_balance).slice(1)
                      : String(m.net_balance);

                    return (
                      <tr key={m.user_id} className="hover:bg-slate-50/70">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <AvatarBadge name={m.full_name} color={m.avatar_color} size="sm" />
                            <div>
                              <p className="font-semibold text-slate-900">{m.full_name}</p>
                              <p className="text-xs text-slate-500">{m.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4 text-right font-medium tabular-nums text-slate-800">
                          {formatMoney(m.total_paid, currency)}
                        </td>
                        <td className="px-4 py-4 text-right font-medium tabular-nums text-slate-800">
                          {formatMoney(m.total_share, currency)}
                        </td>
                        <td
                          className={`px-4 py-4 text-right font-bold tabular-nums ${
                            isCreditor
                              ? "text-mint-600"
                              : isDebtor
                                ? "text-rose-600"
                                : "text-slate-600"
                          }`}
                        >
                          {isCreditor ? "+" : ""}
                          {formatMoney(m.net_balance, currency)}
                        </td>
                        <td className="px-6 py-4 text-right">
                          {isCreditor ? (
                            <span className="inline-flex rounded-full bg-mint-50 px-3 py-1 text-xs font-semibold tabular-nums text-mint-700">
                              Receives {formatMoney(absDisplay, currency)}
                            </span>
                          ) : isDebtor ? (
                            <span className="inline-flex rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold tabular-nums text-rose-700">
                              Owes {formatMoney(absDisplay, currency)}
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                              Settled ({formatMoney("0.00", currency)})
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Who Owes Whom Suggestions */}
          <DebtSuggestionsPanel
            debtsData={debtsData}
            currentUserId={user?.id || ""}
            isAdmin={isAdmin}
            onSelectSuggestion={(suggestion) => {
              setSelectedSuggestion(suggestion);
              setRepayModalOpen(true);
            }}
          />

          <RecordRepaymentModal
            open={repayModalOpen}
            groupId={selectedGroupId}
            currency={currency}
            members={balancesData.members}
            initialSuggestion={selectedSuggestion}
            currentUserId={user?.id || ""}
            isAdmin={isAdmin}
            onClose={() => {
              setRepayModalOpen(false);
              setSelectedSuggestion(null);
            }}
            onRecorded={async () => {
              setFeedback(
                "Pending repayment recorded. Confirm completion in Settlement History to update balances."
              );
              await loadData();
            }}
          />
        </>
      )}
    </div>
  );
}
