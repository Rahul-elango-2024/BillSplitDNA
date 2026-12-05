import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Link2,
  ScanLine,
  UploadCloud,
  X,
} from "lucide-react";
import { EXPENSE_CATEGORIES } from "../../api/expenses";
import {
  confirmReceiptExpense,
  linkReceiptToExpense,
  uploadReceiptForOcr,
} from "../../api/receipts";
import { formatMoney } from "../../utils/currency";
import { extractApiError } from "../../utils/errors";
import { computeSplitPreview, formatPaiseString } from "../../utils/splitMath";

const CURRENCIES = ["INR", "USD", "EUR", "GBP", "CAD", "AUD"];
const SPLIT_METHODS = [
  { id: "equal", label: "Equal" },
  { id: "exact", label: "Exact Amount" },
  { id: "percentage", label: "Percentage" },
  { id: "shares", label: "Shares" },
];

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export default function ReceiptScannerModal({
  open,
  groupId,
  members = [],
  existingExpenses = [],
  defaultPayerId = "",
  onClose,
  onCompleted,
}) {
  const [file, setFile] = useState(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState("");
  const [scanning, setScanning] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [showRawText, setShowRawText] = useState(false);
  const [mode, setMode] = useState("create"); // "create" | "link"

  // Editable expense confirmation state
  const [description, setDescription] = useState("");
  const [merchant, setMerchant] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [payerId, setPayerId] = useState("");
  const [expenseDate, setExpenseDate] = useState(todayIso());
  const [category, setCategory] = useState("");
  const [notes, setNotes] = useState("");

  // Split state integrated with Phase 4 rules
  const [splitMethod, setSplitMethod] = useState("equal");
  const [selectedIds, setSelectedIds] = useState([]);
  const [exactInputs, setExactInputs] = useState({});
  const [pctInputs, setPctInputs] = useState({});
  const [shareInputs, setShareInputs] = useState({});
  const [idempotencyKey, setIdempotencyKey] = useState("");

  // Link-to-existing mode
  const [linkExpenseId, setLinkExpenseId] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setReceipt(null);
    setError("");
    setShowRawText(false);
    setMode("create");
    setSplitMethod("equal");
    setSelectedIds(members.map((m) => m.user_id));
    setPayerId(defaultPayerId || members[0]?.user_id || "");
    setCurrency("INR");
    setExpenseDate(todayIso());
    setDescription("");
    setMerchant("");
    setAmount("");
    setCategory("");
    setNotes("");
    setLinkExpenseId(existingExpenses[0]?.id || "");
    setIdempotencyKey(
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    );

    const ex = {};
    const pc = {};
    const sh = {};
    members.forEach((m) => {
      ex[m.user_id] = "0.00";
      pc[m.user_id] = "0";
      sh[m.user_id] = "1";
    });
    setExactInputs(ex);
    setPctInputs(pc);
    setShareInputs(sh);
  }, [open, members, existingExpenses, defaultPayerId]);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    };
  }, [localPreviewUrl]);

  const orderedSelectedMembers = useMemo(
    () => members.filter((m) => selectedIds.includes(m.user_id)),
    [members, selectedIds]
  );

  const splitPreview = useMemo(() => {
    return computeSplitPreview({
      method: splitMethod,
      totalAmountStr: amount,
      participants: orderedSelectedMembers.map((m) => ({
        user_id: m.user_id,
        exactInput: exactInputs[m.user_id] ?? "0.00",
        percentageInput: pctInputs[m.user_id] ?? "0",
        sharesInput: shareInputs[m.user_id] ?? "1",
      })),
    });
  }, [splitMethod, amount, orderedSelectedMembers, exactInputs, pctInputs, shareInputs]);

  if (!open) return null;

  const handleFileChange = (selectedFile) => {
    setError("");
    if (!selectedFile) return;
    if (selectedFile.size > 10 * 1024 * 1024) {
      setError("Receipt image exceeds maximum allowed size of 10 MB.");
      return;
    }
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setFile(selectedFile);
    setLocalPreviewUrl(URL.createObjectURL(selectedFile));
  };

  const handleScanUpload = async () => {
    if (!file) {
      setError("Please select a receipt image first.");
      return;
    }
    setScanning(true);
    setError("");
    try {
      const parsed = await uploadReceiptForOcr(groupId, file);
      setReceipt(parsed);
      setMerchant(parsed.extracted_merchant || "");
      setDescription(
        parsed.extracted_merchant ? `${parsed.extracted_merchant} Receipt` : "Scanned Receipt"
      );
      setAmount(parsed.extracted_amount ? String(parsed.extracted_amount) : "");
      setExpenseDate(parsed.extracted_date || todayIso());
    } catch (err) {
      setError(extractApiError(err, "Failed to upload and parse receipt."));
    } finally {
      setScanning(false);
    }
  };

  const toggleParticipant = (uid) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleConfirmCreate = async (e) => {
    e.preventDefault();
    if (!receipt) return;
    setError("");

    if (!description.trim()) {
      setError("Description cannot be empty.");
      return;
    }
    if (!splitPreview.valid) {
      setError(splitPreview.error || "Please resolve split allocations before confirming.");
      return;
    }

    const payload = {
      description: description.trim(),
      merchant: merchant.trim() || null,
      amount: amount.trim(),
      currency,
      payer_id: payerId,
      expense_date: expenseDate,
      category: category || null,
      notes: notes.trim() || null,
      split_method: splitMethod,
      idempotency_key: idempotencyKey,
    };

    if (splitMethod === "equal") {
      payload.participant_ids = orderedSelectedMembers.map((m) => m.user_id);
    } else if (splitMethod === "exact") {
      payload.allocations = orderedSelectedMembers.map((m) => ({
        user_id: m.user_id,
        amount: (exactInputs[m.user_id] || "0.00").trim(),
      }));
    } else if (splitMethod === "percentage") {
      payload.allocations = orderedSelectedMembers.map((m) => ({
        user_id: m.user_id,
        percentage: (pctInputs[m.user_id] || "0").trim(),
      }));
    } else {
      payload.allocations = orderedSelectedMembers.map((m) => ({
        user_id: m.user_id,
        shares: (shareInputs[m.user_id] || "1").trim(),
      }));
    }

    setSubmitting(true);
    try {
      const created = await confirmReceiptExpense(groupId, receipt.id, payload);
      onCompleted?.("created", created);
      onClose?.();
    } catch (err) {
      setError(extractApiError(err, "Failed to confirm receipt expense."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLinkExisting = async (e) => {
    e.preventDefault();
    if (!receipt || !linkExpenseId) return;
    setSubmitting(true);
    setError("");
    try {
      const linked = await linkReceiptToExpense(groupId, receipt.id, linkExpenseId);
      onCompleted?.("linked", linked);
      onClose?.();
    } catch (err) {
      setError(extractApiError(err, "Failed to link receipt to expense."));
    } finally {
      setSubmitting(false);
    }
  };

  const confidenceNum = Number(receipt?.ocr_confidence ?? 0);
  const confidenceBadge =
    confidenceNum >= 80
      ? { label: `High (${receipt.ocr_confidence}%)`, cls: "bg-mint-50 text-mint-700" }
      : confidenceNum >= 50
        ? { label: `Medium (${receipt.ocr_confidence}%)`, cls: "bg-amber-50 text-amber-700" }
        : { label: `Low (${receipt?.ocr_confidence ?? "0"}%)`, cls: "bg-rose-50 text-rose-700" };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-navy-950/65 p-4 backdrop-blur-sm">
      <div className="my-8 w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-50 px-2.5 py-0.5 text-xs font-semibold text-mint-600">
              <ScanLine className="h-3.5 w-3.5" /> Tesseract Receipt OCR
            </span>
            <h3 className="mt-1.5 text-lg font-bold text-slate-900">
              Scan, Review &amp; Confirm Receipt
            </h3>
            <p className="text-xs text-slate-500">
              Expenses are never created automatically — review, edit, and split before saving.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close scanner"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
          >
            {error}
          </div>
        )}

        {!receipt ? (
          <div className="mt-5 space-y-4">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-8 text-center transition hover:border-mint-500 hover:bg-mint-50/20">
              <UploadCloud className="h-10 w-10 text-mint-500" />
              <p className="mt-3 text-sm font-semibold text-slate-800">
                {file ? file.name : "Choose a receipt image to scan"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                PNG, JPG, WEBP, BMP, or TIFF up to 10 MB
              </p>
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff,image/*"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
              />
            </label>

            {localPreviewUrl && (
              <div className="flex justify-center rounded-xl border border-slate-200 bg-slate-100 p-3">
                <img
                  src={localPreviewUrl}
                  alt="Selected receipt preview"
                  className="max-h-64 w-auto rounded-lg object-contain"
                />
              </div>
            )}

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!file || scanning}
                onClick={handleScanUpload}
                className="inline-flex items-center gap-2 rounded-xl bg-mint-500 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-mint-600 disabled:opacity-50"
              >
                <ScanLine className="h-4 w-4" />
                {scanning ? "Running OCR..." : "Upload & Scan Receipt"}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 grid gap-6 lg:grid-cols-5">
            {/* Left column: Receipt Preview & OCR Metadata */}
            <div className="space-y-3 lg:col-span-2">
              {localPreviewUrl && (
                <div className="flex justify-center rounded-xl border border-slate-200 bg-slate-100 p-2.5">
                  <img
                    src={localPreviewUrl}
                    alt="Uploaded receipt"
                    className="max-h-60 w-auto rounded object-contain"
                  />
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">OCR Confidence</span>
                  <span className={`rounded-full px-2.5 py-0.5 font-bold ${confidenceBadge.cls}`}>
                    {confidenceBadge.label}
                  </span>
                </div>
                {receipt.ocr_error && (
                  <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[11px] text-amber-800">
                    {receipt.ocr_error}
                  </p>
                )}

                {receipt.extracted_line_items?.length > 0 && (
                  <div className="mt-3 border-t border-slate-200 pt-2.5">
                    <p className="font-semibold text-slate-700">
                      Detected Line Items ({receipt.extracted_line_items.length})
                    </p>
                    <div className="mt-1.5 max-h-28 space-y-1 overflow-y-auto text-slate-600">
                      {receipt.extracted_line_items.map((item, idx) => (
                        <div key={idx} className="flex justify-between">
                          <span className="truncate pr-2">{item.description}</span>
                          <span className="font-semibold tabular-nums">
                            {formatMoney(item.amount, currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {receipt.ocr_raw_text && (
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() => setShowRawText((v) => !v)}
                      className="inline-flex items-center gap-1 font-semibold text-mint-600 hover:text-mint-500"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {showRawText ? "Hide raw text" : "View raw OCR text"}
                    </button>
                    {showRawText && (
                      <pre className="mt-2 max-h-32 overflow-auto rounded-lg bg-navy-900 p-2.5 text-[10px] text-slate-200">
                        {receipt.ocr_raw_text}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right column: Mode Switch + Review & Split Confirmation */}
            <div className="lg:col-span-3">
              <div className="mb-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => setMode("create")}
                  className={`flex-1 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    mode === "create"
                      ? "bg-navy-900 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-600"
                  }`}
                >
                  Confirm &amp; Create Expense
                </button>
                <button
                  type="button"
                  disabled={existingExpenses.length === 0}
                  onClick={() => setMode("link")}
                  className={`flex-1 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:opacity-45 ${
                    mode === "link"
                      ? "bg-navy-900 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-600"
                  }`}
                >
                  Link to Existing Expense
                </button>
              </div>

              {mode === "link" ? (
                <form onSubmit={handleLinkExisting} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Select Existing Expense
                    </label>
                    <select
                      value={linkExpenseId}
                      onChange={(e) => setLinkExpenseId(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
                    >
                      {existingExpenses.map((exp) => (
                        <option key={exp.id} value={exp.id}>
                          {exp.description} ({formatMoney(exp.amount, exp.currency)} · {exp.expense_date})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || !linkExpenseId}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-mint-500 px-4 py-2 text-xs font-semibold text-white hover:bg-mint-600 disabled:opacity-50"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      {submitting ? "Linking..." : "Link Receipt"}
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleConfirmCreate} className="space-y-3.5">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Merchant</label>
                      <input
                        type="text"
                        value={merchant}
                        onChange={(e) => setMerchant(e.target.value)}
                        placeholder="Detected merchant"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Expense Title
                      </label>
                      <input
                        type="text"
                        required
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Total Amount
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        required
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="0.00"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs tabular-nums text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Currency</label>
                      <select
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Date</label>
                      <input
                        type="date"
                        required
                        value={expenseDate}
                        onChange={(e) => setExpenseDate(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Paid By</label>
                      <select
                        value={payerId}
                        onChange={(e) => setPayerId(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
                      >
                        {members.map((m) => (
                          <option key={m.user_id} value={m.user_id}>
                            {m.full_name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Category</label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
                      >
                        <option value="">Uncategorized</option>
                        {EXPENSE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Phase 4 Split Selector */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">Split Method</span>
                      <div className="flex flex-wrap gap-1">
                        {SPLIT_METHODS.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setSplitMethod(m.id)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                              splitMethod === m.id
                                ? "bg-mint-500 text-white"
                                : "border border-slate-200 bg-white text-slate-600"
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="mt-2.5 max-h-36 space-y-1.5 overflow-y-auto">
                      {members.map((m) => {
                        const checked = selectedIds.includes(m.user_id);
                        const row = splitPreview.rows.find((r) => r.user_id === m.user_id);
                        return (
                          <div
                            key={m.user_id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleParticipant(m.user_id)}
                                className="rounded border-slate-300 text-mint-500"
                              />
                              <span className="font-medium text-slate-800">{m.full_name}</span>
                            </label>

                            <div className="flex items-center gap-2">
                              {checked && splitMethod === "exact" && (
                                <input
                                  type="text"
                                  value={exactInputs[m.user_id] ?? "0.00"}
                                  onChange={(e) =>
                                    setExactInputs((p) => ({ ...p, [m.user_id]: e.target.value }))
                                  }
                                  className="w-20 rounded border border-slate-200 px-2 py-0.5 text-right tabular-nums"
                                />
                              )}
                              {checked && splitMethod === "percentage" && (
                                <input
                                  type="text"
                                  value={pctInputs[m.user_id] ?? "0"}
                                  onChange={(e) =>
                                    setPctInputs((p) => ({ ...p, [m.user_id]: e.target.value }))
                                  }
                                  className="w-16 rounded border border-slate-200 px-2 py-0.5 text-right tabular-nums"
                                />
                              )}
                              {checked && splitMethod === "shares" && (
                                <input
                                  type="text"
                                  value={shareInputs[m.user_id] ?? "1"}
                                  onChange={(e) =>
                                    setShareInputs((p) => ({ ...p, [m.user_id]: e.target.value }))
                                  }
                                  className="w-16 rounded border border-slate-200 px-2 py-0.5 text-right tabular-nums"
                                />
                              )}
                              <span className="min-w-[75px] text-right font-bold tabular-nums text-slate-900">
                                {checked && row
                                  ? formatMoney(row.owedStr, currency)
                                  : formatMoney("0.00", currency)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between text-[11px]">
                      {splitPreview.valid ? (
                        <span className="flex items-center gap-1 font-semibold text-mint-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Reconciled: {formatMoney(formatPaiseString(splitPreview.allocatedPaise), currency)}
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 font-semibold text-rose-600">
                          <AlertCircle className="h-3.5 w-3.5" />
                          {splitPreview.error}
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Notes</label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Optional receipt notes"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
                    />
                  </div>

                  <div className="flex justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || !splitPreview.valid}
                      className="rounded-xl bg-mint-500 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-mint-600 disabled:opacity-50"
                    >
                      {submitting ? "Saving..." : "Confirm & Save Expense"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
