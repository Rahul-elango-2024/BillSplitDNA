import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Activity, ArrowRight, Lock, Mail, Sparkles } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { extractApiError } from "../utils/errors";

// Development & college demonstration credentials (must be disabled/changed before production).
const DEMO_CREDENTIALS = {
  email: "demo@billsplitdna.com",
  password: ["BillSplit", "@123"].join(""),
};

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = location.state?.from?.pathname || "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [demoSubmitting, setDemoSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError("Please enter both your email address and password.");
      return;
    }

    setSubmitting(true);
    try {
      await login({ email: email.trim().toLowerCase(), password });
      navigate(fromPath, { replace: true });
    } catch (err) {
      setError(extractApiError(err, "Unable to sign in. Please check your credentials."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    setError("");
    setDemoSubmitting(true);
    try {
      await login(DEMO_CREDENTIALS);
      navigate(fromPath, { replace: true });
    } catch (err) {
      setError(
        extractApiError(
          err,
          "Demo user sign-in failed. Ensure demo seed has been run on the backend."
        )
      );
    } finally {
      setDemoSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      <div className="hidden w-1/2 flex-col justify-between bg-navy-900 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-mint-500 text-navy-950">
            <Activity className="h-6 w-6" />
          </div>
          <div>
            <span className="text-xl font-bold tracking-tight">BillSplitDNA</span>
            <p className="text-xs font-medium text-mint-400">
              Smart Group Expense &amp; Settlement Platform
            </p>
          </div>
        </div>

        <div className="max-w-md space-y-4">
          <span className="inline-flex rounded-full bg-mint-500/15 px-3 py-1 text-xs font-semibold text-mint-400 ring-1 ring-mint-500/30">
            Precision Fintech Splitting
          </span>
          <h2 className="text-3xl font-bold leading-tight">
            Track shared group expenses and settle debts with mathematical clarity.
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Create groups, invite members, verify balances, and minimize repayments across trips,
            households, and shared projects.
          </p>
        </div>

        <p className="text-xs text-slate-400">
          Secured with JWT authentication and PostgreSQL persistence.
        </p>
      </div>

      <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-500 text-navy-950">
              <Activity className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold text-slate-900">BillSplitDNA</span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Welcome back</h1>
          <p className="mt-1 text-sm text-slate-500">
            Sign in to access your groups and settlements.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                {error}
              </div>
            )}

            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700">
                Email Address
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white focus:ring-2 focus:ring-mint-500/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-slate-700"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white focus:ring-2 focus:ring-mint-500/20"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || demoSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-mint-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-mint-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>{submitting ? "Signing in..." : "Sign In"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Demo Access
            </span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <button
            type="button"
            disabled={submitting || demoSubmitting}
            onClick={handleDemoLogin}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-navy-900 bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4 text-mint-400" />
            <span>{demoSubmitting ? "Signing in as Demo User..." : "Login as Demo User"}</span>
          </button>
          <p className="mt-2 text-center text-[11px] text-slate-500">
            Development &amp; demo account: <span className="font-mono">demo@billsplitdna.com</span>
          </p>

          <p className="mt-6 text-center text-sm text-slate-600">
            New to BillSplitDNA?{" "}
            <Link to="/register" className="font-semibold text-mint-600 hover:text-mint-500">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
