import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Filter, History, Search } from "lucide-react";
import { listGroups } from "../api/groups";
import { listGroupHistory, listHistory } from "../api/history";
import AvatarBadge from "../components/ui/AvatarBadge";
import { extractApiError } from "../utils/errors";

const PAGE_SIZE = 15;

const ENTITY_TYPES = ["expense", "settlement", "receipt", "group", "member"];
const ACTIONS = [
  "created",
  "updated",
  "deleted",
  "split_updated",
  "completed",
  "cancelled",
  "ocr_parsed",
  "ocr_failed",
  "linked",
  "member_added",
  "member_removed",
];

const ACTION_BADGES = {
  created: "bg-mint-50 text-mint-700 border-mint-500/30",
  completed: "bg-mint-50 text-mint-700 border-mint-500/30",
  linked: "bg-mint-50 text-mint-700 border-mint-500/30",
  ocr_parsed: "bg-sky-50 text-sky-700 border-sky-200",
  split_updated: "bg-indigo-50 text-indigo-700 border-indigo-200",
  updated: "bg-amber-50 text-amber-700 border-amber-200",
  deleted: "bg-rose-50 text-rose-700 border-rose-200",
  cancelled: "bg-rose-50 text-rose-700 border-rose-200",
  ocr_failed: "bg-rose-50 text-rose-700 border-rose-200",
};

export default function TransactionHistoryPage() {
  const { groupId: routeGroupId } = useParams();

  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(routeGroupId || "");
  const [entityType, setEntityType] = useState("");
  const [action, setAction] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [historyData, setHistoryData] = useState({
    items: [],
    total: 0,
    page: 1,
    page_size: PAGE_SIZE,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setSelectedGroupId(routeGroupId || "");
    setPage(1);
  }, [routeGroupId]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const grpList = await listGroups();
      setGroups(grpList);

      const params = {
        entity_type: entityType || undefined,
        action: action || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        search: search.trim() || undefined,
        page,
        page_size: PAGE_SIZE,
      };

      const data = routeGroupId
        ? await listGroupHistory(routeGroupId, params)
        : await listHistory({ ...params, group_id: selectedGroupId || undefined });
      setHistoryData(data);
    } catch (err) {
      setError(extractApiError(err, "Unable to load transaction history."));
    } finally {
      setLoading(false);
    }
  }, [routeGroupId, selectedGroupId, entityType, action, dateFrom, dateTo, search, page]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleReset = () => {
    if (!routeGroupId) setSelectedGroupId("");
    setEntityType("");
    setAction("");
    setDateFrom("");
    setDateTo("");
    setSearch("");
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil((historyData.total || 0) / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {routeGroupId && (
        <Link
          to={`/groups/${routeGroupId}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Group Details
        </Link>
      )}

      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-50 px-2.5 py-0.5 text-xs font-semibold text-mint-600">
            <History className="h-3.5 w-3.5" /> Immutable Audit Trail
          </span>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            Transaction History
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Audit log of expense creation, edits, splits, repayments, receipts, and group activity.
          </p>
        </div>

        <div className="rounded-xl bg-navy-900 px-4 py-2.5 text-right text-white">
          <p className="text-[11px] text-slate-300">Matching Events</p>
          <p className="text-xl font-bold tabular-nums text-mint-400">{historyData.total}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Filter className="h-3.5 w-3.5 text-mint-500" /> Filter Audit Logs
          </span>
          {(selectedGroupId || entityType || action || dateFrom || dateTo || search) && (
            <button
              type="button"
              onClick={handleReset}
              className="text-xs font-semibold text-mint-600 hover:text-mint-500"
            >
              Reset filters
            </button>
          )}
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search summary..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
            />
          </div>

          {!routeGroupId && (
            <select
              value={selectedGroupId}
              onChange={(e) => {
                setSelectedGroupId(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by group"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
            >
              <option value="">All my groups</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by entity type"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
          >
            <option value="">All entity types</option>
            {ENTITY_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by action"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
          >
            <option value="">All actions</option>
            {ACTIONS.map((a) => (
              <option key={a} value={a}>
                {a}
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
            aria-label="From date"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="To date"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-mint-500 focus:bg-white"
          />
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

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-14 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : historyData.items.length === 0 ? (
          <div className="p-10 text-center">
            <History className="mx-auto h-9 w-9 text-slate-400" />
            <p className="mt-3 text-base font-semibold text-slate-800">No audit entries found</p>
            <p className="mt-1 text-sm text-slate-500">
              Adjust your filters or record expenses, splits, receipts, or settlements.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {historyData.items.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center sm:px-6"
              >
                <div className="flex items-start gap-3">
                  <AvatarBadge
                    name={item.actor_name}
                    color={item.actor_avatar_color}
                    size="sm"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{item.summary}</span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                          ACTION_BADGES[item.action] ||
                          "border-slate-200 bg-slate-100 text-slate-700"
                        }`}
                      >
                        {item.action}
                      </span>
                      <span className="rounded-full bg-navy-900 px-2 py-0.5 text-[10px] font-semibold uppercase text-mint-400">
                        {item.entity_type}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      <strong className="text-slate-700">{item.actor_name}</strong> ·{" "}
                      <span>{item.group_name}</span>
                    </p>
                  </div>
                </div>

                <span className="shrink-0 text-xs tabular-nums text-slate-400">
                  {new Date(item.created_at).toLocaleString()}
                </span>
              </div>
            ))}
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
    </div>
  );
}
