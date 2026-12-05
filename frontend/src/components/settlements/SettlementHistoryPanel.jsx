import { ArrowRight, CheckCircle2, Clock, XCircle } from "lucide-react";
import { formatMoney } from "../../utils/currency";
import AvatarBadge from "../ui/AvatarBadge";

const STATUS_BADGES = {
  PENDING: "bg-amber-50 text-amber-700 border-amber-200",
  COMPLETED: "bg-mint-50 text-mint-700 border-mint-500/30",
  CANCELLED: "bg-slate-100 text-slate-600 border-slate-200",
};

export default function SettlementHistoryPanel({
  settlements = [],
  statusFilter = "",
  onStatusFilterChange,
  currentUserId = "",
  isAdmin = false,
  onComplete,
  onCancel,
}) {
  const filters = [
    { value: "", label: "All" },
    { value: "PENDING", label: "Pending" },
    { value: "COMPLETED", label: "Completed" },
    { value: "CANCELLED", label: "Cancelled" },
  ];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-base font-bold text-slate-900">Settlement History</h3>
          <p className="text-xs text-slate-500">
            Completed repayments are immutable and permanently reflected in balances.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {filters.map((f) => {
            const active = statusFilter === f.value;
            return (
              <button
                key={f.label}
                type="button"
                onClick={() => onStatusFilterChange?.(f.value)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-navy-900 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {settlements.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
          <Clock className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-slate-700">No settlements recorded</p>
          <p className="mt-1 text-xs text-slate-500">
            {statusFilter
              ? `No ${statusFilter.toLowerCase()} settlements match this filter.`
              : "Record a repayment from the suggestions panel or Record Repayment button."}
          </p>
        </div>
      ) : (
        <div className="mt-4 divide-y divide-slate-100">
          {settlements.map((stl) => {
            const canComplete =
              stl.status === "PENDING" && (isAdmin || currentUserId === stl.from_user_id);
            const canCancel =
              stl.status === "PENDING" &&
              (isAdmin ||
                currentUserId === stl.from_user_id ||
                currentUserId === stl.created_by);

            return (
              <div
                key={stl.id}
                className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <AvatarBadge
                        name={stl.from_user.full_name}
                        color={stl.from_user.avatar_color}
                        size="sm"
                      />
                      <span className="text-sm font-bold text-slate-900">
                        {stl.from_user.full_name}
                      </span>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                    <div className="flex items-center gap-1.5">
                      <AvatarBadge
                        name={stl.to_user.full_name}
                        color={stl.to_user.avatar_color}
                        size="sm"
                      />
                      <span className="text-sm font-bold text-slate-900">
                        {stl.to_user.full_name}
                      </span>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        STATUS_BADGES[stl.status] || STATUS_BADGES.PENDING
                      }`}
                    >
                      {stl.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    <span>Recorded {new Date(stl.created_at).toLocaleString()}</span>
                    <span>By {stl.creator.full_name}</span>
                    {stl.completed_at && (
                      <span className="text-mint-700">
                        Completed {new Date(stl.completed_at).toLocaleString()}
                      </span>
                    )}
                    {stl.notes && <span className="italic text-slate-600">“{stl.notes}”</span>}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <span className="text-base font-bold tabular-nums text-slate-900">
                    {formatMoney(stl.amount, stl.currency)}
                  </span>

                  {stl.status === "PENDING" && (
                    <div className="flex items-center gap-1.5">
                      {canComplete && (
                        <button
                          type="button"
                          onClick={() => onComplete?.(stl)}
                          className="inline-flex items-center gap-1 rounded-xl bg-mint-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-mint-600"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Confirm Complete
                        </button>
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => onCancel?.(stl)}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Cancel
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
