import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Activity, ArrowRight, Lock, Mail, User } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { extractApiError } from "../utils/errors";

const CURRENCIES = ["USD", "INR", "EUR", "GBP", "CAD", "AUD"];

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [defaultCurrency, setDefaultCurrency] = useState("USD");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const validateClient = () => {
    if (fullName.trim().length < 2) {
      return "Full name must be at least 2 characters long.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return "Please enter a valid email address.";
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      return "Password must be at least 8 characters and include both letters and digits.";
    }
    if (password !== confirmPassword) {
      return "Password and confirm password do not match.";
    }
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const validationError = validateClient();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      await register({
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        confirm_password: confirmPassword,
        default_currency: defaultCurrency,
      });
      navigate("/", { replace: true });
    } catch (err) {
      setError(extractApiError(err, "Unable to create account."));
    } finally {
      setSubmitting(false);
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
            Built for Shared Finances
          </span>
          <h2 className="text-3xl font-bold leading-tight">
            Create your account and organize every shared bill in one workspace.
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Every group keeps clear member roles, auditability, and accurate balances from day one.
          </p>
        </div>

        <p className="text-xs text-slate-400">
          Passwords are hashed with bcrypt before storage.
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

          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Create your account</h1>
          <p className="mt-1 text-sm text-slate-500">
            Register to start creating and managing groups.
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
              <label htmlFor="reg-name" className="block text-xs font-semibold text-slate-700">
                Full Name
              </label>
              <div className="relative mt-1.5">
                <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white focus:ring-2 focus:ring-mint-500/20"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-700">
                  Email Address
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alex@example.com"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white focus:ring-2 focus:ring-mint-500/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-currency"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Currency
                </label>
                <select
                  id="reg-currency"
                  value={defaultCurrency}
                  onChange={(e) => setDefaultCurrency(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white focus:ring-2 focus:ring-mint-500/20"
                >
                  {CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-xs font-semibold text-slate-700">
                Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  id="reg-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars with letters & numbers"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white focus:ring-2 focus:ring-mint-500/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="reg-confirm-password"
                className="block text-xs font-semibold text-slate-700"
              >
                Confirm Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  id="reg-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white focus:ring-2 focus:ring-mint-500/20"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-mint-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-mint-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>{submitting ? "Creating account..." : "Register"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-600">
            Already have an account?{" "}
            <Link to="/login" className="font-semibold text-mint-600 hover:text-mint-500">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
