import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { EXPENSE_CATEGORIES, createExpense, updateExpense } from "../../api/expenses";
import { extractApiError } from "../../utils/errors";

const CURRENCIES = ["INR", "USD", "EUR", "GBP", "CAD", "AUD"];

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

export default function ExpenseFormModal({
  open,
  groupId,
  groupName = "",
  members = [],
  expense = null,
  defaultPayerId = "",
  onClose,
  onSaved,
}) {
  const isEditing = Boolean(expense);

  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [payerId, setPayerId] = useState("");
  const [participantIds, setParticipantIds] = useState([]);
  const [expenseDate, setExpenseDate] = useState(todayIsoDate());
  const [category, setCategory] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    if (expense) {
      setDescription(expense.description || "");
      setAmount(String(expense.amount || ""));
      setCurrency(expense.currency || "INR");
      setPayerId(expense.payer_id || "");
      setParticipantIds(expense.participant_ids || []);
      setExpenseDate(expense.expense_date || todayIsoDate());
      setCategory(expense.category || "");
      setNotes(expense.notes || "");
    } else {
      setDescription("");
      setAmount("");
      setCurrency("INR");
      setPayerId(defaultPayerId || members[0]?.user_id || "");
      setParticipantIds(members.map((m) => m.user_id));
      setExpenseDate(todayIsoDate());
      setCategory("");
      setNotes("");
    }
  }, [open, expense, members, defaultPayerId]);

  if (!open) return null;

  const toggleParticipant = (userId) => {
    setParticipantIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleSelectAll = () => {
    setParticipantIds(members.map((m) => m.user_id));
  };

  const handleClearAll = () => {
    setParticipantIds([]);
  };

  const validateClient = () => {
    if (!description.trim()) {
      return "Expense description cannot be empty.";
    }
    if (!/^\d+(\.\d{1,2})?$/.test(amount.trim()) || Number(amount.trim()) <= 0) {
      return "Enter a valid positive amount with up to 2 decimal places.";
    }
    if (!payerId) {
      return "Please select who paid for this expense.";
    }
    if (participantIds.length === 0) {
      return "Select at least one participant.";
    }
    if (!expenseDate) {
      return "Please select an expense date.";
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

    const payload = {
      description: description.trim(),
      amount: amount.trim(),
      currency,
      payer_id: payerId,
      participant_ids: participantIds,
      expense_date: expenseDate,
      category: category || null,
      notes: notes.trim() || null,
    };

    setSubmitting(true);
    try {
      const saved = isEditing
        ? await updateExpense(groupId, expense.id, payload)
        : await createExpense(groupId, payload);
      onSaved?.(saved, isEditing);
      onClose?.();
    } catch (err) {
      setError(extractApiError(err, "Failed to save expense."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-navy-950/60 p-4 backdrop-blur-sm">
      <div className="my-8 w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              {isEditing ? "Edit Expense" : "Add Group Expense"}
            </h3>
            <p className="text-xs text-slate-500">
              {groupName ? `Group: ${groupName} · ` : ""}
              {isEditing
                ? "Update expense details, payer, or participants."
                : "Record a new shared expense and select participants."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close expense modal"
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
            <label htmlFor="exp-desc" className="block text-xs font-semibold text-slate-700">
              Description / Title
            </label>
            <input
              id="exp-desc"
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Dinner at Coastal Kitchen"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white focus:ring-2 focus:ring-mint-500/20"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="exp-amount" className="block text-xs font-semibold text-slate-700">
                Amount ({currency})
              </label>
              <input
                id="exp-amount"
                type="text"
                inputMode="decimal"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm tabular-nums text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white focus:ring-2 focus:ring-mint-500/20"
              />
            </div>

            <div>
              <label htmlFor="exp-currency" className="block text-xs font-semibold text-slate-700">
                Currency
              </label>
              <select
                id="exp-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white"
              >
                {CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="exp-payer" className="block text-xs font-semibold text-slate-700">
                Paid By
              </label>
              <select
                id="exp-payer"
                required
                value={payerId}
                onChange={(e) => setPayerId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white"
              >
                <option value="">Select payer</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="exp-date" className="block text-xs font-semibold text-slate-700">
                Expense Date
              </label>
              <input
                id="exp-date"
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="exp-category" className="block text-xs font-semibold text-slate-700">
              Category <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <select
              id="exp-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white"
            >
              <option value="">Uncategorized</option>
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                Participants ({participantIds.length} selected)
              </span>
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="font-semibold text-mint-600 hover:text-mint-500"
                >
                  Select all
                </button>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="font-semibold text-slate-500 hover:text-slate-700"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="mt-2 grid max-h-40 gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2.5 sm:grid-cols-2">
              {members.map((member) => {
                const selected = participantIds.includes(member.user_id);
                return (
                  <button
                    key={member.user_id}
                    type="button"
                    onClick={() => toggleParticipant(member.user_id)}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                      selected
                        ? "border-mint-500 bg-mint-50 font-semibold text-slate-900"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    <span className="truncate pr-2">{member.full_name}</span>
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        selected
                          ? "border-mint-500 bg-mint-500 text-white"
                          : "border-slate-300 bg-white"
                      }`}
                    >
                      {selected && <Check className="h-3 w-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="exp-notes" className="block text-xs font-semibold text-slate-700">
              Notes <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="exp-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Receipt reference, invoice number, or context..."
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white"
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
              className="rounded-xl bg-mint-500 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-mint-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "Saving..." : isEditing ? "Update Expense" : "Save Expense"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
