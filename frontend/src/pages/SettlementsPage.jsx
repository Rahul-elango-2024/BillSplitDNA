import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowLeftRight, Plus, Scale, Users } from "lucide-react";
import {
  getGroupBalanceSummary,
  getGroupBalances,
  getGroupDebts,
} from "../api/balances";
import { getGroupDetails, listGroups } from "../api/groups";
import {
  cancelSettlement,
  completeSettlement,
  listSettlements,
} from "../api/settlements";
import DebtSuggestionsPanel from "../components/settlements/DebtSuggestionsPanel";
import RecordRepaymentModal from "../components/settlements/RecordRepaymentModal";
import SettlementHistoryPanel from "../components/settlements/SettlementHistoryPanel";
import ConfirmModal from "../components/ui/ConfirmModal";
import { useAuth } from "../context/AuthContext";
import { formatMoney } from "../utils/currency";
import { extractApiError } from "../utils/errors";

export default function SettlementsPage() {
  const { groupId: routeGroupId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(routeGroupId || "");
  const [groupDetail, setGroupDetail] = useState(null);
  const [balancesData, setBalancesData] = useState(null);
  const [summaryData, setSummaryData] = useState(null);
  const [debtsData, setDebtsData] = useState(null);
  const [settlementsData, setSettlementsData] = useState({ items: [], total: 0 });
  const [statusFilter, setStatusFilter] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  // Modals
  const [repayModalOpen, setRepayModalOpen] = useState(false);
  const [selectedSuggestion, setSelectedSuggestion] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null); // { type: 'complete' | 'cancel', settlement }
  const [processingAction, setProcessingAction] = useState(false);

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
        setSettlementsData({ items: [], total: 0 });
        setLoading(false);
        return;
      }
      setSelectedGroupId(activeId);

      const [grp, bal, sum, dbt, stl] = await Promise.all([
        getGroupDetails(activeId),
        getGroupBalances(activeId),
        getGroupBalanceSummary(activeId),
        getGroupDebts(activeId),
        listSettlements(activeId, { page: 1, page_size: 50, status: statusFilter || undefined }),
      ]);
      setGroupDetail(grp);
      setBalancesData(bal);
      setSummaryData(sum);
      setDebtsData(dbt);
      setSettlementsData(stl);
    } catch (err) {
      setError(extractApiError(err, "Unable to load settlements."));
    } finally {
      setLoading(false);
    }
  }, [routeGroupId, selectedGroupId, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleGroupSwitch = (newId) => {
    setSelectedGroupId(newId);
    if (routeGroupId) {
      navigate(`/groups/${newId}/settlements`);
    }
  };

  const handleConfirmStatusAction = async () => {
    if (!confirmAction) return;
    setProcessingAction(true);
    setError("");
    setFeedback("");
    try {
      if (confirmAction.type === "complete") {
        await completeSettlement(selectedGroupId, confirmAction.settlement.id);
        setFeedback("Settlement marked as COMPLETED and balances updated.");
      } else {
        await cancelSettlement(selectedGroupId, confirmAction.settlement.id);
        setFeedback("Pending settlement cancelled without modifying balances.");
      }
      setConfirmAction(null);
      await loadData();
    } catch (err) {
      setConfirmAction(null);
      setError(extractApiError(err, "Unable to update settlement."));
    } finally {
      setProcessingAction(false);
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
            <ArrowLeftRight className="h-3.5 w-3.5" /> Settlement Lifecycle
          </span>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {groupDetail ? `${groupDetail.name} · Settlements` : "Settlement Management"}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Record manual repayments, confirm completions, and inspect settlement history.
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
            <>
              <Link
                to={`/groups/${selectedGroupId}/balances`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Scale className="h-3.5 w-3.5 text-mint-500" /> View Balances
              </Link>
              <button
                type="button"
                disabled={debtsData?.is_settled}
                onClick={() => {
                  setSelectedSuggestion(null);
                  setRepayModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-mint-500 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-mint-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-4 w-4" /> Record Repayment
              </button>
            </>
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
          <div className="h-28 animate-pulse rounded-2xl bg-slate-200/70" />
          <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70" />
        </div>
      ) : !balancesData ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm">
          <Users className="mx-auto h-9 w-9 text-slate-400" />
          <p className="mt-3 text-base font-semibold text-slate-800">No groups available</p>
          <Link
            to="/groups"
            className="mt-4 inline-flex items-center rounded-xl bg-mint-500 px-4 py-2 text-xs font-semibold text-white hover:bg-mint-600"
          >
            Go to Group Management
          </Link>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Completed Settlements
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-mint-600">
                {formatMoney(summaryData?.total_completed_settlements || "0.00", currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Confirmed repayments</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Remaining Outstanding Debt
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {formatMoney(summaryData?.total_outstanding_debt || "0.00", currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Across unsettled members</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Recorded Transfers
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {settlementsData.total}
              </p>
              <p className="mt-1 text-xs text-slate-500">Matching current filter</p>
            </div>
          </div>

          <DebtSuggestionsPanel
            debtsData={debtsData}
            currentUserId={user?.id || ""}
            isAdmin={isAdmin}
            onSelectSuggestion={(suggestion) => {
              setSelectedSuggestion(suggestion);
              setRepayModalOpen(true);
            }}
          />

          <SettlementHistoryPanel
            settlements={settlementsData.items || []}
            statusFilter={statusFilter}
            onStatusFilterChange={(val) => setStatusFilter(val)}
            currentUserId={user?.id || ""}
            isAdmin={isAdmin}
            onComplete={(stl) => setConfirmAction({ type: "complete", settlement: stl })}
            onCancel={(stl) => setConfirmAction({ type: "cancel", settlement: stl })}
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
              setFeedback("Repayment recorded with status PENDING.");
              await loadData();
            }}
          />

          <ConfirmModal
            open={Boolean(confirmAction)}
            title={
              confirmAction?.type === "complete"
                ? "Confirm Settlement Completion"
                : "Cancel Pending Repayment"
            }
            message={
              confirmAction
                ? confirmAction.type === "complete"
                  ? `Confirm that ${confirmAction.settlement.from_user.full_name} has paid ${formatMoney(
                      confirmAction.settlement.amount,
                      confirmAction.settlement.currency
                    )} to ${confirmAction.settlement.to_user.full_name}? Completed settlements cannot be edited or deleted.`
                  : `Cancel this pending repayment of ${formatMoney(
                      confirmAction.settlement.amount,
                      confirmAction.settlement.currency
                    )}? Cancelled settlements do not affect balances.`
                : ""
            }
            confirmLabel={
              confirmAction?.type === "complete" ? "Confirm Complete" : "Cancel Repayment"
            }
            loading={processingAction}
            onConfirm={handleConfirmStatusAction}
            onCancel={() => setConfirmAction(null)}
          />
        </>
      )}
    </div>
  );
}
