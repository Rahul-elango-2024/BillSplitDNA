import { useState } from "react";
import { X } from "lucide-react";
import { createGroup } from "../../api/groups";
import { extractApiError } from "../../utils/errors";

const CURRENCIES = ["USD", "INR", "EUR", "GBP", "CAD", "AUD"];

export default function CreateGroupModal({ open, defaultCurrency = "USD", onClose, onCreated }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency || "USD");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (name.trim().length < 2) {
      setError("Group name must be at least 2 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await createGroup({
        name: name.trim(),
        description: description.trim() || null,
        currency,
      });
      setName("");
      setDescription("");
      onCreated?.(created);
      onClose?.();
    } catch (err) {
      setError(extractApiError(err, "Failed to create group."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Create New Group</h3>
            <p className="text-xs text-slate-500">
              You will automatically be assigned as the group admin.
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
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="group-name" className="block text-xs font-semibold text-slate-700">
              Group Name
            </label>
            <input
              id="group-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Tokyo Trip 2026 or Apartment 4B"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white focus:ring-2 focus:ring-mint-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="group-description"
              className="block text-xs font-semibold text-slate-700"
            >
              Description <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="group-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Shared dinners, lodging, and travel expenses..."
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white focus:ring-2 focus:ring-mint-500/20"
            />
          </div>

          <div>
            <label htmlFor="group-currency" className="block text-xs font-semibold text-slate-700">
              Currency
            </label>
            <select
              id="group-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white focus:ring-2 focus:ring-mint-500/20"
            >
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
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
              {submitting ? "Creating..." : "Create Group"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
