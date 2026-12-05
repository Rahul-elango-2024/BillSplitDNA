import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeftRight,
  ArrowRight,
  FolderKanban,
  GitBranch,
  History,
  Plus,
  Receipt,
  Scale,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";
import { fetchDashboardSummary } from "../api/dashboard";
import CreateGroupModal from "../components/ui/CreateGroupModal";
import { useAuth } from "../context/AuthContext";
import { formatMoney } from "../utils/currency";
import { extractApiError } from "../utils/errors";
import { parseScaledDecimal } from "../utils/splitMath";

function toBigIntPaise(val) {
  const str = String(val ?? "0").replace(/^-/, "");
  const parsed = parseScaledDecimal(str, 2);
  return parsed.valid ? parsed.value : 0n;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchDashboardSummary();
      setSummary(data);
    } catch (err) {
      setError(extractApiError(err, "Failed to load dashboard overview."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const currency = summary?.primary_currency || user?.default_currency || "INR";
  const categories = summary?.category_spending || [];
  const maxCategoryPaise = categories.reduce((max, c) => {
    const p = toBigIntPaise(c.amount);
    return p > max ? p : max;
  }, 1n);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl bg-navy-900 p-6 text-white shadow-sm sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center rounded-full bg-mint-500/15 px-3 py-1 text-xs font-semibold text-mint-400">
            Financial Overview
          </span>
          <h2 className="mt-2 text-2xl font-bold tracking-tight">
            Welcome back, {user?.full_name}
          </h2>
          <p className="mt-1 text-sm text-slate-300">
            Live balances, shared expenses, smart splits, and settlement activity across your groups.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/expenses"
            className="inline-flex items-center gap-2 rounded-xl border border-navy-700 bg-navy-800 px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-navy-700"
          >
            <Receipt className="h-4 w-4 text-mint-400" />
            Expenses
          </Link>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-mint-500 px-4 py-2.5 text-sm font-semibold text-navy-950 shadow-sm transition hover:bg-mint-400"
          >
            <Plus className="h-4 w-4" />
            Create Group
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

      {/* 4 Live KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Active Groups
            </span>
            <FolderKanban className="h-4 w-4 text-mint-500" />
          </div>
          <p className="mt-3 text-3xl font-bold tabular-nums text-slate-900">
            {loading ? "—" : summary?.total_groups ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {loading ? "" : `${summary?.admin_groups ?? 0} groups you admin`}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Group Spending
            </span>
            <Receipt className="h-4 w-4 text-mint-500" />
          </div>
          <p className="mt-3 text-3xl font-bold tabular-nums text-slate-900">
            {loading ? "—" : formatMoney(summary?.total_group_spending || "0.00", currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {loading ? "" : `${summary?.total_expenses_count ?? 0} recorded expenses`}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Owed To You
            </span>
            <TrendingUp className="h-4 w-4 text-mint-500" />
          </div>
          <p className="mt-3 text-3xl font-bold tabular-nums text-mint-600">
            {loading ? "—" : formatMoney(summary?.total_owed_to_you || "0.00", currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Total positive group balances</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              You Owe
            </span>
            <TrendingDown className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-3 text-3xl font-bold tabular-nums text-rose-600">
            {loading ? "—" : formatMoney(summary?.total_you_owe || "0.00", currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Pending repayments across groups</p>
        </div>
      </div>

      {/* Groups & Category Spending Chart */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">Your Groups &amp; Net Position</h3>
            <Link
              to="/groups"
              className="inline-flex items-center gap-1 text-xs font-semibold text-mint-600 hover:text-mint-500"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {loading ? (
            <div className="mt-4 space-y-3">
              {[1, 2, 3].map((item) => (
                <div key={item} className="h-16 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : (summary?.groups || []).length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
              <Users className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-semibold text-slate-700">No groups yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Create your first group to start adding members, scanning receipts, and settling bills.
              </p>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-mint-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-mint-600"
              >
                <Plus className="h-3.5 w-3.5" /> Create Group
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {summary.groups.slice(0, 5).map((group) => {
                const netStr = String(group.my_net_balance || "0.00");
                const isNeg = netStr.startsWith("-");
                const isZero = netStr === "0.00";
                return (
                  <Link
                    key={group.group_id}
                    to={`/groups/${group.group_id}`}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-4 transition hover:border-mint-500/40 hover:bg-mint-50/20 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 pr-4">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-bold text-slate-900">{group.name}</p>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            group.my_role === "admin"
                              ? "bg-mint-50 text-mint-600"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {group.my_role}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {group.member_count} {group.member_count === 1 ? "member" : "members"} · Total
                        spend {formatMoney(group.total_expenses, group.currency)}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <p
                        className={`text-sm font-bold tabular-nums ${
                          isZero
                            ? "text-slate-600"
                            : isNeg
                              ? "text-rose-600"
                              : "text-mint-600"
                        }`}
                      >
                        {!isZero && !isNeg ? "+" : ""}
                        {formatMoney(group.my_net_balance, group.currency)}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {isZero ? "Settled" : isNeg ? "You owe" : "Owed to you"}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">Spending by Category</h3>
          <p className="mt-1 text-xs text-slate-500">Distribution across recorded expenses.</p>

          {loading ? (
            <div className="mt-4 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-9 animate-pulse rounded-lg bg-slate-100" />
              ))}
            </div>
          ) : categories.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
              Record expenses to visualize category spending.
            </div>
          ) : (
            <div className="mt-4 space-y-3.5">
              {categories.slice(0, 5).map((cat) => {
                const p = toBigIntPaise(cat.amount);
                const pct = Number((p * 100n) / maxCategoryPaise);
                return (
                  <div key={cat.category}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-semibold text-slate-700">{cat.category}</span>
                      <span className="shrink-0 font-bold tabular-nums text-slate-900">
                        {formatMoney(cat.amount, currency)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-mint-500 transition-all"
                        style={{ width: `${Math.max(6, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-6 border-t border-slate-100 pt-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Quick Links
            </h4>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs font-semibold">
              <Link
                to="/split"
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-slate-700 hover:bg-slate-50"
              >
                <GitBranch className="h-3.5 w-3.5 text-mint-500" /> Split Bill
              </Link>
              <Link
                to="/balances"
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-slate-700 hover:bg-slate-50"
              >
                <Scale className="h-3.5 w-3.5 text-mint-500" /> Balances
              </Link>
              <Link
                to="/settlements"
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-mint-500" /> Settle Up
              </Link>
              <Link
                to="/history"
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-slate-700 hover:bg-slate-50"
              >
                <History className="h-3.5 w-3.5 text-mint-500" /> History
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Expenses & Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">Recent Expenses</h3>
            <Link
              to="/expenses"
              className="inline-flex items-center gap-1 text-xs font-semibold text-mint-600 hover:text-mint-500"
            >
              All expenses <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {(summary?.recent_expenses || []).length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">No expenses recorded yet.</p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100">
              {summary.recent_expenses.map((exp) => (
                <Link
                  key={exp.id}
                  to={`/groups/${exp.group_id}/expenses`}
                  className="flex items-center justify-between py-3 transition hover:bg-slate-50"
                >
                  <div className="min-w-0 pr-3">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {exp.description}
                    </p>
                    <p className="text-xs text-slate-500">
                      {exp.group_name} · Paid by {exp.payer_name} · {exp.split_method}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-bold tabular-nums text-slate-900">
                    {formatMoney(exp.amount, exp.currency)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">Recent Activity</h3>
            <Link
              to="/history"
              className="inline-flex items-center gap-1 text-xs font-semibold text-mint-600 hover:text-mint-500"
            >
              Full history <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {(summary?.recent_activity || []).length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">No recent audit events yet.</p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100">
              {summary.recent_activity.map((act) => (
                <div key={act.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">{act.summary}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {act.actor_name} · {act.group_name}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {new Date(act.created_at).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <CreateGroupModal
        open={createOpen}
        defaultCurrency={user?.default_currency || "INR"}
        onClose={() => setCreateOpen(false)}
        onCreated={() => loadDashboard()}
      />
    </div>
  );
}
