import { ArrowRight, CheckCircle2, Info, Sparkles } from "lucide-react";
import { formatMoney } from "../../utils/currency";
import AvatarBadge from "../ui/AvatarBadge";

export default function DebtSuggestionsPanel({
  debtsData,
  currentUserId,
  isAdmin,
  onSelectSuggestion,
}) {
  if (!debtsData) return null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-navy-900 px-2.5 py-0.5 text-[11px] font-semibold text-mint-400">
            <Sparkles className="h-3 w-3" /> Who Owes Whom · Optimized Transfers
          </span>
          <h3 className="mt-2 text-base font-bold text-slate-900">
            Suggested Repayment Plan ({debtsData.suggestions.length})
          </h3>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Outstanding Debt</p>
          <p className="text-lg font-bold tabular-nums text-slate-900">
            {formatMoney(debtsData.total_outstanding_debt, debtsData.currency)}
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-mint-600" />
        <span>{debtsData.note}</span>
      </div>

      {debtsData.is_settled || debtsData.suggestions.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-mint-500/40 bg-mint-50/40 p-6 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-mint-500" />
          <p className="mt-2 text-sm font-bold text-slate-900">All Group Balances Settled</p>
          <p className="mt-1 text-xs text-slate-500">
            No repayments are needed right now.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {debtsData.suggestions.map((item) => {
            const canRecord = isAdmin || item.from_user_id === currentUserId;
            return (
              <div
                key={`${item.from_user_id}-${item.to_user_id}`}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2">
                    <AvatarBadge
                      name={item.from_user_name}
                      color={item.from_avatar_color}
                      size="sm"
                    />
                    <span className="text-sm font-bold text-slate-900">
                      {item.from_user_name}
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                    pays <ArrowRight className="h-3 w-3 text-mint-600" />
                  </span>

                  <div className="flex items-center gap-2">
                    <AvatarBadge
                      name={item.to_user_name}
                      color={item.to_avatar_color}
                      size="sm"
                    />
                    <span className="text-sm font-bold text-slate-900">
                      {item.to_user_name}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <span className="text-base font-bold tabular-nums text-navy-900">
                    {formatMoney(item.amount, item.currency)}
                  </span>

                  <button
                    type="button"
                    disabled={!canRecord}
                    title={
                      canRecord
                        ? "Record this repayment as pending"
                        : "Only the sender or group admin can record this repayment"
                    }
                    onClick={() => onSelectSuggestion?.(item)}
                    className="rounded-xl bg-mint-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-mint-600 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Record Repayment
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
