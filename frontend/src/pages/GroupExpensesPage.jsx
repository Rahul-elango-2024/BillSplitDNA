import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Calendar,
  Eye,
  Filter,
  GitBranch,
  Image as ImageIcon,
  Pencil,
  Plus,
  Receipt,
  ScanLine,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import {
  EXPENSE_CATEGORIES,
  deleteExpense,
  getExpenseDetails,
  listGroupExpenses,
} from "../api/expenses";
import { getGroupDetails } from "../api/groups";
import ExpenseDetailsModal from "../components/expenses/ExpenseDetailsModal";
import ExpenseFormModal from "../components/expenses/ExpenseFormModal";
import ReceiptScannerModal from "../components/receipts/ReceiptScannerModal";
import ReceiptViewerModal from "../components/receipts/ReceiptViewerModal";
import AvatarBadge from "../components/ui/AvatarBadge";
import ConfirmModal from "../components/ui/ConfirmModal";
import { useAuth } from "../context/AuthContext";
import { formatMoney } from "../utils/currency";
import { extractApiError } from "../utils/errors";

const PAGE_SIZE = 10;

export default function GroupExpensesPage() {
  const { groupId } = useParams();
  const { user } = useAuth();

  const [group, setGroup] = useState(null);
  const [expensesData, setExpensesData] = useState({
    items: [],
    total: 0,
    page: 1,
    page_size: PAGE_SIZE,
    total_amount: "0.00",
  });
  const [loadingGroup, setLoadingGroup] = useState(true);
  const [loadingExpenses, setLoadingExpenses] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  // Filters & pagination
  const [search, setSearch] = useState("");
  const [payerId, setPayerId] = useState("");
  const [category, setCategory] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [detailExpense, setDetailExpense] = useState(null);
  const [expenseToDelete, setExpenseToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [viewerReceiptId, setViewerReceiptId] = useState(null);

  const loadGroup = useCallback(async () => {
    setLoadingGroup(true);
    setError("");
    try {
      const data = await getGroupDetails(groupId);
      setGroup(data);
    } catch (err) {
      setError(extractApiError(err, "Unable to load group."));
    } finally {
      setLoadingGroup(false);
    }
  }, [groupId]);

  const loadExpenses = useCallback(async () => {
    setLoadingExpenses(true);
    try {
      const data = await listGroupExpenses(groupId, {
        page,
        page_size: PAGE_SIZE,
        search: search.trim() || undefined,
        payer_id: payerId || undefined,
        category: category || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      });
      setExpensesData(data);
    } catch (err) {
      setError(extractApiError(err, "Unable to load group expenses."));
    } finally {
      setLoadingExpenses(false);
    }
  }, [groupId, page, search, payerId, category, dateFrom, dateTo]);

  useEffect(() => {
    loadGroup();
  }, [loadGroup]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const canModifyExpense = (expense) =>
    group?.my_role === "admin" || expense.created_by === user?.id;

  const handleOpenAdd = () => {
    setEditingExpense(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (expense) => {
    setDetailExpense(null);
    setEditingExpense(expense);
    setFormOpen(true);
  };

  const handleViewDetails = async (expense) => {
    try {
      const fresh = await getExpenseDetails(groupId, expense.id);
      setDetailExpense(fresh);
    } catch (err) {
      setError(extractApiError(err, "Unable to load expense details."));
    }
  };

  const handleConfirmDelete = async () => {
    if (!expenseToDelete) return;
    setDeleting(true);
    setError("");
    setFeedback("");
    try {
      await deleteExpense(groupId, expenseToDelete.id);
      setFeedback(`Deleted expense "${expenseToDelete.description}".`);
      setExpenseToDelete(null);
      setDetailExpense(null);
      await loadExpenses();
    } catch (err) {
      setExpenseToDelete(null);
      setError(extractApiError(err, "Unable to delete expense."));
    } finally {
      setDeleting(false);
    }
  };

  const handleClearFilters = () => {
    setSearch("");
    setPayerId("");
    setCategory("");
    setDateFrom("");
    setDateTo("");
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil((expensesData.total || 0) / PAGE_SIZE));

  if (loadingGroup) {
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        <div className="h-32 animate-pulse rounded-2xl bg-slate-200/70" />
        <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70" />
      </div>
    );
  }

  if (error && !group) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-rose-200 bg-white p-8 shadow-sm">
        <h2 className="text-lg font-bold text-rose-700">Cannot Access Group Expenses</h2>
        <p className="mt-2 text-sm text-slate-600">{error}</p>
        <Link
          to="/groups"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Groups
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Link
        to={`/groups/${groupId}`}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back to {group?.name}
      </Link>

      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-50 px-2.5 py-0.5 text-xs font-semibold text-mint-600">
            <Receipt className="h-3.5 w-3.5" /> Group Expenses
          </span>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{group?.name}</h2>
          <p className="mt-1 text-sm text-slate-500">
            Track, filter, and manage shared expenses recorded in this group.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-navy-800"
          >
            <ScanLine className="h-4 w-4 text-mint-400" />
            Scan Receipt (OCR)
          </button>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-mint-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-mint-600"
          >
            <Plus className="h-4 w-4" />
            Add Expense
          </button>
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

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Total Recorded Expenses
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
            {formatMoney(expensesData.total_amount, expensesData.items[0]?.currency || "INR")}
          </p>
          <p className="mt-1 text-xs text-slate-500">Sum of matching expenses</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Expense Count
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
            {expensesData.total}
          </p>
          <p className="mt-1 text-xs text-slate-500">Sorted newest first</p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Filter className="h-3.5 w-3.5 text-mint-500" /> Filter &amp; Search
          </span>
          {(search || payerId || category || dateFrom || dateTo) && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="text-xs font-semibold text-mint-600 hover:text-mint-500"
            >
              Reset filters
            </button>
          )}
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search description..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
            />
          </div>

          <select
            value={payerId}
            onChange={(e) => {
              setPayerId(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by payer"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
          >
            <option value="">All payers</option>
            {(group?.members || []).map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.full_name}
              </option>
            ))}
          </select>

          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by category"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
          >
            <option value="">All categories</option>
            {EXPENSE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="Date from"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="Date to"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loadingExpenses ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-14 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : expensesData.items.length === 0 ? (
          <div className="p-10 text-center">
            <Receipt className="mx-auto h-9 w-9 text-slate-400" />
            <p className="mt-3 text-base font-semibold text-slate-800">No expenses found</p>
            <p className="mt-1 text-sm text-slate-500">
              {search || payerId || category || dateFrom || dateTo
                ? "Try clearing your search or date filters."
                : "Click Add Expense to record the first bill for this group."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {expensesData.items.map((expense) => {
              const allowed = canModifyExpense(expense);
              return (
                <div
                  key={expense.id}
                  className="flex flex-col justify-between gap-4 p-4 transition hover:bg-slate-50/70 sm:flex-row sm:items-center sm:px-6"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleViewDetails(expense)}
                        className="truncate text-left text-sm font-bold text-slate-900 hover:text-mint-600"
                      >
                        {expense.description}
                      </button>
                      {expense.category && (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                          {expense.category}
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1.5">
                        <AvatarBadge
                          name={expense.payer.full_name}
                          color={expense.payer.avatar_color}
                          size="sm"
                        />
                        Paid by <strong className="text-slate-700">{expense.payer.full_name}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-mint-500" />
                        {expense.participants.length}{" "}
                        {expense.participants.length === 1 ? "participant" : "participants"}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {new Date(expense.expense_date + "T00:00:00").toLocaleDateString()}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <div className="text-right">
                      <p className="text-base font-bold tabular-nums text-slate-900">
                        {formatMoney(expense.amount, expense.currency)}
                      </p>
                      <p className="text-[11px] text-slate-400">{expense.currency}</p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {expense.receipt_id && (
                        <button
                          type="button"
                          onClick={() => setViewerReceiptId(expense.receipt_id)}
                          className="rounded-lg border border-mint-500/30 bg-mint-50 p-2 text-mint-700 transition hover:bg-mint-100"
                          title="View / Download Receipt"
                          aria-label={`View receipt for ${expense.description}`}
                        >
                          <ImageIcon className="h-4 w-4" />
                        </button>
                      )}
                      <Link
                        to={`/groups/${groupId}/expenses/${expense.id}/split`}
                        className="inline-flex items-center gap-1 rounded-lg border border-mint-500/30 bg-mint-50 px-2.5 py-1.5 text-xs font-semibold text-mint-700 transition hover:bg-mint-100"
                        title="Configure split"
                      >
                        <GitBranch className="h-3.5 w-3.5" />
                        <span className="capitalize">{expense.split_method}</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleViewDetails(expense)}
                        className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                        title="View details"
                        aria-label={`View ${expense.description}`}
                      >
                        <Eye className="h-4 w-4" />
                      </button>

                      {allowed && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(expense)}
                            className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                            title="Edit expense"
                            aria-label={`Edit ${expense.description}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpenseToDelete(expense)}
                            className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-600 transition hover:bg-rose-100"
                            title="Delete expense"
                            aria-label={`Delete ${expense.description}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-6 py-3 text-xs text-slate-600">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold hover:bg-slate-50 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold hover:bg-slate-50 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      <ExpenseFormModal
        open={formOpen}
        groupId={groupId}
        members={group?.members || []}
        expense={editingExpense}
        defaultPayerId={user?.id || ""}
        onClose={() => {
          setFormOpen(false);
          setEditingExpense(null);
        }}
        onSaved={async (_, wasEditing) => {
          setFeedback(wasEditing ? "Expense updated." : "Expense recorded.");
          await loadExpenses();
        }}
      />

      <ExpenseDetailsModal
        expense={detailExpense}
        canModify={detailExpense ? canModifyExpense(detailExpense) : false}
        onClose={() => setDetailExpense(null)}
        onEdit={handleOpenEdit}
        onDelete={(exp) => setExpenseToDelete(exp)}
        onViewReceipt={(rid) => {
          setDetailExpense(null);
          setViewerReceiptId(rid);
        }}
      />

      <ReceiptScannerModal
        open={scannerOpen}
        groupId={groupId}
        members={group?.members || []}
        existingExpenses={expensesData.items || []}
        defaultPayerId={user?.id || ""}
        onClose={() => setScannerOpen(false)}
        onCompleted={async (actionType) => {
          setFeedback(
            actionType === "linked"
              ? "Receipt linked to existing expense."
              : "Receipt confirmed and expense saved with split allocations."
          );
          await loadExpenses();
        }}
      />

      <ReceiptViewerModal
        open={Boolean(viewerReceiptId)}
        groupId={groupId}
        receiptId={viewerReceiptId}
        onClose={() => setViewerReceiptId(null)}
      />

      <ConfirmModal
        open={Boolean(expenseToDelete)}
        title="Delete Expense"
        message={
          expenseToDelete
            ? `Are you sure you want to permanently delete "${expenseToDelete.description}" (${formatMoney(
                expenseToDelete.amount,
                expenseToDelete.currency
              )})?`
            : ""
        }
        confirmLabel="Delete Expense"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setExpenseToDelete(null)}
      />
    </div>
  );
}
