import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Database, RefreshCw, Server, ShieldCheck, XCircle } from "lucide-react";
import { fetchHealth } from "../api/client";

export default function SystemStatusPage() {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchHealth();
      setHealth(data);
    } catch (err) {
      setHealth(null);
      setError(
        err?.response?.data?.detail || err?.message || "Unable to reach FastAPI backend."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-50 px-3 py-1 text-xs font-semibold text-mint-600">
            <ShieldCheck className="h-3.5 w-3.5" />
            Phase 1 Infrastructure Check
          </span>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            Platform &amp; PostgreSQL Health
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Live verification of the FastAPI service, SQLAlchemy engine, and Alembic relational schema.
          </p>
        </div>

        <button
          type="button"
          onClick={loadHealth}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-mint-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-mint-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          {loading ? "Checking..." : "Refresh Status"}
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="font-semibold">Backend Connection Failed</p>
            <p className="mt-0.5 text-rose-700">{error}</p>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              API Status
            </span>
            <Server className="h-4 w-4 text-mint-500" />
          </div>
          <p className="mt-3 text-xl font-bold text-slate-900">
            {loading ? "Checking..." : health ? health.status.toUpperCase() : "OFFLINE"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {health ? `${health.app_name} (${health.environment})` : "FastAPI service"}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              PostgreSQL
            </span>
            <Database className="h-4 w-4 text-mint-500" />
          </div>
          <p className="mt-3 text-xl font-bold text-slate-900">
            {loading
              ? "Checking..."
              : health?.database_connected
                ? "Connected"
                : "Disconnected"}
          </p>
          <p className="mt-1 text-xs text-slate-500">Relational persistence layer</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Schema Tables
            </span>
            <CheckCircle2 className="h-4 w-4 text-mint-500" />
          </div>
          <p className="mt-3 text-xl font-bold tabular-nums text-slate-900">
            {loading ? "..." : health ? `${health.tables.filter((t) => t !== "alembic_version").length} / 7` : "0 / 7"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {health?.missing_tables?.length
              ? `Missing: ${health.missing_tables.join(", ")}`
              : "All core tables verified"}
          </p>
        </div>
      </div>

      {health && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900">Verified Database Tables</h3>
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 md:grid-cols-4">
            {health.tables.map((table) => (
              <div
                key={table}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-mint-500" />
                <span className="truncate font-mono">{table}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
