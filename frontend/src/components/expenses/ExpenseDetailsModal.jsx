import { Link } from "react-router-dom";
import {
  Calendar,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Pencil,
  Tag,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { formatMoney } from "../../utils/currency";
import AvatarBadge from "../ui/AvatarBadge";

export default function ExpenseDetailsModal({
  expense,
  canModify = false,
  onClose,
  onEdit,
  onDelete,
  onViewReceipt,
}) {
  if (!expense) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-navy-950/60 p-4 backdrop-blur-sm">
      <div className="my-8 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-50 px-2.5 py-0.5 text-[11px] font-semibold text-mint-600">
              <Tag className="h-3 w-3" />
              {expense.category || "Uncategorized"}
            </span>
            <h3 className="mt-2 text-xl font-bold text-slate-900">{expense.description}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close expense details"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-2xl bg-navy-900 p-4 text-white">
          <p className="text-xs font-medium text-slate-300">Total Amount</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-mint-400">
            {formatMoney(expense.amount, expense.currency)}
          </p>
          <p className="mt-1 text-xs text-slate-400">Currency: {expense.currency}</p>
        </div>

        <div className="mt-5 space-y-3 text-sm">
          <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5">
            <span className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <UserCheck className="h-4 w-4 text-mint-500" /> Paid By
            </span>
            <span className="font-semibold text-slate-900">{expense.payer.full_name}</span>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5">
            <span className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Calendar className="h-4 w-4 text-mint-500" /> Expense Date
            </span>
            <span className="font-medium text-slate-900">
              {new Date(expense.expense_date + "T00:00:00").toLocaleDateString()}
            </span>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5">
            <span className="text-xs font-semibold text-slate-500">Recorded By</span>
            <span className="font-medium text-slate-900">{expense.creator.full_name}</span>
          </div>

          {expense.merchant && (
            <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5">
              <span className="text-xs font-semibold text-slate-500">Merchant</span>
              <span className="font-semibold text-slate-900">{expense.merchant}</span>
            </div>
          )}

          {expense.receipt_id && (
            <div className="flex items-center justify-between rounded-xl border border-mint-500/30 bg-mint-50/60 px-3.5 py-2.5">
              <span className="flex items-center gap-2 text-xs font-semibold text-mint-800">
                <ImageIcon className="h-4 w-4 text-mint-600" /> Receipt Attached
              </span>
              <button
                type="button"
                onClick={() => onViewReceipt?.(expense.receipt_id)}
                className="rounded-lg bg-mint-500 px-3 py-1 text-xs font-semibold text-white hover:bg-mint-600"
              >
                View / Download
              </button>
            </div>
          )}

          {expense.notes && (
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <FileText className="h-3.5 w-3.5 text-mint-500" /> Notes
              </p>
              <p className="mt-1 text-sm text-slate-700">{expense.notes}</p>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Users className="h-3.5 w-3.5 text-mint-500" />
                Split Breakdown ({expense.split_method} · {expense.participants.length}{" "}
                {expense.participants.length === 1 ? "participant" : "participants"})
              </p>
              <Link
                to={`/groups/${expense.group_id}/expenses/${expense.id}/split`}
                onClick={onClose}
                className="inline-flex items-center gap-1 text-xs font-semibold text-mint-600 hover:text-mint-500"
              >
                <GitBranch className="h-3.5 w-3.5" /> Configure Split
              </Link>
            </div>
            <div className="mt-2.5 space-y-2">
              {expense.participants.map((p) => (
                <div
                  key={p.user_id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <AvatarBadge name={p.full_name} color={p.avatar_color} size="sm" />
                    <div>
                      <span className="text-xs font-semibold text-slate-800">{p.full_name}</span>
                      {p.percentage !== null && p.percentage !== undefined && (
                        <span className="ml-2 text-[11px] text-slate-500">
                          ({Number(p.percentage)}%)
                        </span>
                      )}
                      {p.shares !== null && p.shares !== undefined && (
                        <span className="ml-2 text-[11px] text-slate-500">
                          ({Number(p.shares)} shares)
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="text-xs font-bold tabular-nums text-slate-900">
                    {formatMoney(p.owed_amount, expense.currency)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
          <span className="text-[11px] text-slate-400">
            Updated {new Date(expense.updated_at).toLocaleString()}
          </span>

          <div className="flex items-center gap-2">
            {canModify && (
              <>
                <button
                  type="button"
                  onClick={() => onEdit?.(expense)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => onDelete?.(expense)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
