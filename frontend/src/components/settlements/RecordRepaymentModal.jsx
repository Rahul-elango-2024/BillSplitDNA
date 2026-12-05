import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { recordSettlement } from "../../api/settlements";
import { formatMoney } from "../../utils/currency";
import { extractApiError } from "../../utils/errors";
import { formatPaiseString, parseScaledDecimal } from "../../utils/splitMath";

export default function RecordRepaymentModal({
  open,
  groupId,
  currency = "INR",
  members = [],
  initialSuggestion = null,
  currentUserId = "",
  isAdmin = false,
  onClose,
  onRecorded,
}) {
  const [fromUserId, setFromUserId] = useState("");
  const [toUserId, setToUserId] = useState("");
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const debtors = useMemo(
    () => members.filter((m) => m.status === "debtor"),
    [members]
  );
  const creditors = useMemo(
    () => members.filter((m) => m.status === "creditor"),
    [members]
  );

  useEffect(() => {
    if (!open) return;
    setError("");
    if (initialSuggestion) {
      setFromUserId(initialSuggestion.from_user_id);
      setToUserId(initialSuggestion.to_user_id);
      setAmount(String(initialSuggestion.amount));
      setNotes("Settlement repayment");
    } else {
      const defaultSender =
        debtors.find((d) => d.user_id === currentUserId)?.user_id ||
        debtors[0]?.user_id ||
        "";
      const defaultReceiver = creditors[0]?.user_id || "";
      setFromUserId(defaultSender);
      setToUserId(defaultReceiver);
      setAmount("");
      setNotes("");
    }
  }, [open, initialSuggestion, debtors, creditors, currentUserId]);

  const senderMember = members.find((m) => m.user_id === fromUserId);
  const receiverMember = members.find((m) => m.user_id === toUserId);

  const senderDebtPaise = useMemo(() => {
    if (!senderMember) return 0n;
    const raw = String(senderMember.net_balance || "0");
    if (!raw.startsWith("-")) return 0n;
    const parsed = parseScaledDecimal(raw.slice(1), 2);
    return parsed.valid ? parsed.value : 0n;
  }, [senderMember]);

  const receiverCreditPaise = useMemo(() => {
    if (!receiverMember) return 0n;
    const raw = String(receiverMember.net_balance || "0");
    if (raw.startsWith("-")) return 0n;
    const parsed = parseScaledDecimal(raw, 2);
    return parsed.valid ? parsed.value : 0n;
  }, [receiverMember]);

  const maxAllowablePaise =
    senderDebtPaise < receiverCreditPaise ? senderDebtPaise : receiverCreditPaise;

  if (!open) return null;

  const canActForSender = isAdmin || (fromUserId && fromUserId === currentUserId);

  const validateClient = () => {
    if (!fromUserId || !toUserId) {
      return "Please select both a sender and a receiver.";
    }
    if (fromUserId === toUserId) {
      return "Sender and receiver must be different members.";
    }
    if (!canActForSender) {
      return "Only the sender or a group admin can record a repayment for this member.";
    }
    const parsed = parseScaledDecimal(amount, 2);
    if (!parsed.valid || parsed.value <= 0n) {
      return parsed.valid ? "Amount must be greater than zero." : parsed.reason;
    }
    if (maxAllowablePaise <= 0n) {
      return "Selected sender and receiver have no matching outstanding balance.";
    }
    if (parsed.value > maxAllowablePaise) {
      return `Amount exceeds maximum allowable repayment of ${formatMoney(
        formatPaiseString(maxAllowablePaise),
        currency
      )}.`;
    }
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    const clientErr = validateClient();
    if (clientErr) {
      setError(clientErr);
      return;
    }

    setSubmitting(true);
    try {
      const created = await recordSettlement(groupId, {
        from_user_id: fromUserId,
        to_user_id: toUserId,
        amount: amount.trim(),
        notes: notes.trim() || null,
      });
      onRecorded?.(created);
      onClose?.();
    } catch (err) {
      setError(extractApiError(err, "Failed to record repayment."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Record Repayment</h3>
            <p className="text-xs text-slate-500">
              Creates a <strong>PENDING</strong> settlement awaiting confirmation.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="stl-from" className="block text-xs font-semibold text-slate-700">
              Sender (Debtor)
            </label>
            <select
              id="stl-from"
              value={fromUserId}
              onChange={(e) => setFromUserId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
            >
              <option value="">Select sender</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name} ({formatMoney(m.net_balance, currency)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="stl-to" className="block text-xs font-semibold text-slate-700">
              Receiver (Creditor)
            </label>
            <select
              id="stl-to"
              value={toUserId}
              onChange={(e) => setToUserId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
            >
              <option value="">Select receiver</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name} ({formatMoney(m.net_balance, currency)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center">
            <div>
              <p className="text-[10px] font-semibold uppercase text-slate-500">Sender Debt</p>
              <p className="mt-0.5 text-xs font-bold tabular-nums text-rose-600">
                {formatMoney(formatPaiseString(senderDebtPaise), currency)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase text-slate-500">Receiver Credit</p>
              <p className="mt-0.5 text-xs font-bold tabular-nums text-mint-600">
                {formatMoney(formatPaiseString(receiverCreditPaise), currency)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase text-slate-500">Max Allowable</p>
              <p className="mt-0.5 text-xs font-bold tabular-nums text-slate-900">
                {formatMoney(formatPaiseString(maxAllowablePaise), currency)}
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="stl-amount" className="block text-xs font-semibold text-slate-700">
              Amount ({currency})
            </label>
            <input
              id="stl-amount"
              type="text"
              inputMode="decimal"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm tabular-nums text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="stl-notes" className="block text-xs font-semibold text-slate-700">
              Notes <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="stl-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Bank transfer / cash repayment"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-mint-500 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-mint-600 disabled:opacity-60"
            >
              {submitting ? "Recording..." : "Record Pending Repayment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
