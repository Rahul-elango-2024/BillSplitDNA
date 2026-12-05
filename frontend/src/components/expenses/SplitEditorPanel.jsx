import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Equal, Hash, Percent, Scale, AlertCircle } from "lucide-react";
import { saveExpenseSplit } from "../../api/splits";
import { formatMoney } from "../../utils/currency";
import { extractApiError } from "../../utils/errors";
import {
  computeSplitPreview,
  formatPaiseString,
  formatScaledPercent,
} from "../../utils/splitMath";
import AvatarBadge from "../ui/AvatarBadge";

const METHODS = [
  { id: "equal", label: "Equal", icon: Equal, hint: "Split evenly with deterministic paise rounding" },
  { id: "exact", label: "Exact Amount", icon: Scale, hint: "Assign exact ₹ amounts per member" },
  { id: "percentage", label: "Percentage", icon: Percent, hint: "Allocate shares summing to 100%" },
  { id: "shares", label: "Shares", icon: Hash, hint: "Proportional units (e.g., 1, 2, 3)" },
];

export default function SplitEditorPanel({
  groupId,
  expense,
  members = [],
  savedSplit = null,
  canModify = true,
  onSaved,
  onCancel,
}) {
  const [method, setMethod] = useState("equal");
  const [selectedIds, setSelectedIds] = useState([]);
  const [exactInputs, setExactInputs] = useState({});
  const [pctInputs, setPctInputs] = useState({});
  const [shareInputs, setShareInputs] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    if (!expense) return;
    setError("");
    setSuccessMsg("");

    const allocs = savedSplit?.allocations || expense.participants || [];
    const activeIds =
      allocs.length > 0 ? allocs.map((a) => a.user_id) : members.map((m) => m.user_id);

    setMethod(savedSplit?.split_method || expense.split_method || "equal");
    setSelectedIds(activeIds);

    const nextExact = {};
    const nextPct = {};
    const nextShares = {};
    members.forEach((m) => {
      const existing = allocs.find((a) => a.user_id === m.user_id);
      nextExact[m.user_id] = existing ? String(existing.owed_amount || "0.00") : "0.00";
      nextPct[m.user_id] =
        existing && existing.percentage !== null && existing.percentage !== undefined
          ? String(Number(existing.percentage))
          : "0";
      nextShares[m.user_id] =
        existing && existing.shares !== null && existing.shares !== undefined
          ? String(Number(existing.shares))
          : "1";
    });
    setExactInputs(nextExact);
    setPctInputs(nextPct);
    setShareInputs(nextShares);
  }, [expense, savedSplit, members]);

  const orderedSelectedMembers = useMemo(
    () => members.filter((m) => selectedIds.includes(m.user_id)),
    [members, selectedIds]
  );

  const preview = useMemo(() => {
    if (!expense) return null;
    return computeSplitPreview({
      method,
      totalAmountStr: String(expense.amount),
      participants: orderedSelectedMembers.map((m) => ({
        user_id: m.user_id,
        exactInput: exactInputs[m.user_id] ?? "0.00",
        percentageInput: pctInputs[m.user_id] ?? "0",
        sharesInput: shareInputs[m.user_id] ?? "1",
      })),
    });
  }, [expense, method, orderedSelectedMembers, exactInputs, pctInputs, shareInputs]);

  const previewMap = useMemo(() => {
    const map = {};
    (preview?.rows || []).forEach((r) => {
      map[r.user_id] = r;
    });
    return map;
  }, [preview]);

  const toggleParticipant = (userId) => {
    if (!canModify) return;
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleSave = async () => {
    if (!preview?.valid || !canModify) return;
    setError("");
    setSuccessMsg("");
    setSaving(true);

    let payload;
    if (method === "equal") {
      payload = {
        split_method: "equal",
        participant_ids: orderedSelectedMembers.map((m) => m.user_id),
      };
    } else if (method === "exact") {
      payload = {
        split_method: "exact",
        allocations: orderedSelectedMembers.map((m) => ({
          user_id: m.user_id,
          amount: (exactInputs[m.user_id] || "0.00").trim(),
        })),
      };
    } else if (method === "percentage") {
      payload = {
        split_method: "percentage",
        allocations: orderedSelectedMembers.map((m) => ({
          user_id: m.user_id,
          percentage: (pctInputs[m.user_id] || "0").trim(),
        })),
      };
    } else {
      payload = {
        split_method: "shares",
        allocations: orderedSelectedMembers.map((m) => ({
          user_id: m.user_id,
          shares: (shareInputs[m.user_id] || "1").trim(),
        })),
      };
    }

    try {
      const updated = await saveExpenseSplit(groupId, expense.id, payload);
      setSuccessMsg("Split allocations saved and reconciled.");
      onSaved?.(updated);
    } catch (err) {
      setError(extractApiError(err, "Failed to save split allocations."));
    } finally {
      setSaving(false);
    }
  };

  if (!expense) return null;

  const currency = expense.currency || "INR";

  return (
    <div className="space-y-6">
      {/* Step 1: Select Splitting Method */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Step 1 · Select Splitting Method
        </p>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {METHODS.map(({ id, label, icon: Icon, hint }) => {
            const active = method === id;
            return (
              <button
                key={id}
                type="button"
                disabled={!canModify}
                onClick={() => setMethod(id)}
                className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                  active
                    ? "border-mint-500 bg-mint-50/70 ring-1 ring-mint-500"
                    : "border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-white"
                } disabled:cursor-not-allowed disabled:opacity-70`}
              >
                <div className="flex items-center gap-2">
                  <Icon className={`h-4 w-4 ${active ? "text-mint-600" : "text-slate-500"}`} />
                  <span className="text-sm font-bold text-slate-900">{label}</span>
                </div>
                <span className="mt-1 text-[11px] text-slate-500">{hint}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2 & 3: Participants and Method-Specific Inputs */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Step 2 &amp; 3 · Participants &amp; Allocations ({orderedSelectedMembers.length} selected)
            </p>
          </div>
          {canModify && (
            <button
              type="button"
              onClick={() => setSelectedIds(members.map((m) => m.user_id))}
              className="text-xs font-semibold text-mint-600 hover:text-mint-500"
            >
              Include all group members
            </button>
          )}
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {members.map((member) => {
            const selected = selectedIds.includes(member.user_id);
            const rowPreview = previewMap[member.user_id];

            return (
              <div
                key={member.user_id}
                className={`flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center ${
                  selected ? "opacity-100" : "opacity-55"
                }`}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={selected}
                    disabled={!canModify}
                    onChange={() => toggleParticipant(member.user_id)}
                    aria-label={`Include ${member.full_name}`}
                    className="h-4 w-4 rounded border-slate-300 text-mint-500 focus:ring-mint-500"
                  />
                  <AvatarBadge name={member.full_name} color={member.avatar_color} size="sm" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{member.full_name}</p>
                    <p className="text-xs text-slate-500">{member.email}</p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3">
                  {selected && method === "exact" && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-500">{currency}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={!canModify}
                        value={exactInputs[member.user_id] ?? ""}
                        onChange={(e) =>
                          setExactInputs((prev) => ({ ...prev, [member.user_id]: e.target.value }))
                        }
                        aria-label={`Exact amount for ${member.full_name}`}
                        className="w-28 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-right text-sm tabular-nums text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
                      />
                    </div>
                  )}

                  {selected && method === "percentage" && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={!canModify}
                        value={pctInputs[member.user_id] ?? ""}
                        onChange={(e) =>
                          setPctInputs((prev) => ({ ...prev, [member.user_id]: e.target.value }))
                        }
                        aria-label={`Percentage for ${member.full_name}`}
                        className="w-24 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-right text-sm tabular-nums text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
                      />
                      <span className="text-xs font-semibold text-slate-500">%</span>
                    </div>
                  )}

                  {selected && method === "shares" && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={!canModify}
                        value={shareInputs[member.user_id] ?? ""}
                        onChange={(e) =>
                          setShareInputs((prev) => ({ ...prev, [member.user_id]: e.target.value }))
                        }
                        aria-label={`Shares for ${member.full_name}`}
                        className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-right text-sm tabular-nums text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
                      />
                      <span className="text-xs font-semibold text-slate-500">shares</span>
                    </div>
                  )}

                  <div className="min-w-[110px] text-right">
                    <p className="text-sm font-bold tabular-nums text-slate-900">
                      {selected && rowPreview
                        ? formatMoney(rowPreview.owedStr, currency)
                        : formatMoney("0.00", currency)}
                    </p>
                    {selected && rowPreview?.roundingAdjusted && (
                      <span className="inline-block rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                        +₹0.01 rounding
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Step 4, 5 & 6: Split Summary, Reconciliation & Save */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Split Summary &amp; Reconciliation
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-slate-50 p-3.5">
            <p className="text-[11px] font-semibold uppercase text-slate-500">Expense Amount</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
              {formatMoney(expense.amount, currency)}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 p-3.5">
            <p className="text-[11px] font-semibold uppercase text-slate-500">Allocated</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
              {formatMoney(formatPaiseString(preview?.allocatedPaise ?? 0n), currency)}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 p-3.5">
            <p className="text-[11px] font-semibold uppercase text-slate-500">
              {method === "percentage" ? "Remaining %" : "Remaining Amount"}
            </p>
            <p
              className={`mt-1 text-lg font-bold tabular-nums ${
                (method === "percentage"
                  ? preview?.remainingPctScaled === 0n
                  : preview?.remainingPaise === 0n) && preview?.valid
                  ? "text-mint-600"
                  : "text-rose-600"
              }`}
            >
              {method === "percentage"
                ? formatScaledPercent(preview?.remainingPctScaled ?? 0n)
                : formatMoney(formatPaiseString(preview?.remainingPaise ?? 0n), currency)}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 p-3.5">
            <p className="text-[11px] font-semibold uppercase text-slate-500">Participants</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
              {orderedSelectedMembers.length}
            </p>
          </div>
        </div>

        <div className="mt-4">
          {preview?.valid ? (
            <div className="flex items-center gap-2 rounded-xl border border-mint-500/30 bg-mint-50 px-3.5 py-2.5 text-xs font-semibold text-mint-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Allocated amount = Expense amount · Remaining amount ={" "}
              {formatMoney("0.00", currency)}
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {preview?.error || "Adjust allocations to reconcile with the expense total."}
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
          >
            {error}
          </div>
        )}

        {successMsg && (
          <div className="mt-3 rounded-xl border border-mint-500/30 bg-mint-50 px-3.5 py-2.5 text-xs font-medium text-mint-700">
            {successMsg}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
          )}
          {canModify ? (
            <button
              type="button"
              disabled={!preview?.valid || saving}
              onClick={handleSave}
              className="rounded-xl bg-mint-500 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-mint-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "Saving Split..." : "Save Split"}
            </button>
          ) : (
            <span className="text-xs font-medium text-slate-500">
              Only the expense creator or a group admin can modify this split.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
