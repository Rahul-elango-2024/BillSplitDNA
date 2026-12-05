import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, LogOut, Mail, ShieldCheck, User } from "lucide-react";
import AvatarBadge from "../components/ui/AvatarBadge";
import { useAuth } from "../context/AuthContext";
import { extractApiError } from "../utils/errors";

const CURRENCIES = ["USD", "INR", "EUR", "GBP", "CAD", "AUD"];
const AVATAR_COLORS = ["#10B981", "#0EA5E9", "#6366F1", "#F59E0B", "#EC4899", "#14B8A6"];

export default function ProfilePage() {
  const { user, logout, updateProfile } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.full_name || "");
  const [defaultCurrency, setDefaultCurrency] = useState(user?.default_currency || "USD");
  const [avatarColor, setAvatarColor] = useState(user?.avatar_color || "#10B981");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");
    setSavedMsg("");
    if (fullName.trim().length < 2) {
      setError("Full name must be at least 2 characters.");
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        full_name: fullName.trim(),
        default_currency: defaultCurrency,
        avatar_color: avatarColor,
      });
      setSavedMsg("Profile preferences updated.");
    } catch (err) {
      setError(extractApiError(err, "Failed to update profile."));
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          <AvatarBadge name={user?.full_name} color={avatarColor} size="lg" />
          <div>
            <h2 className="text-xl font-bold text-slate-900">{user?.full_name}</h2>
            <p className="flex items-center gap-1.5 text-sm text-slate-500">
              <Mail className="h-3.5 w-3.5" />
              {user?.email}
            </p>
            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-mint-50 px-2.5 py-0.5 text-[11px] font-semibold text-mint-600">
              <ShieldCheck className="h-3 w-3" /> Active Account
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-100"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-base font-bold text-slate-900">Account Preferences</h3>
        <p className="mt-1 text-xs text-slate-500">
          Update your display name, preferred currency, and avatar accent.
        </p>

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {savedMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-mint-500/30 bg-mint-50 px-3.5 py-2.5 text-xs font-medium text-mint-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {savedMsg}
            </div>
          )}

          <div>
            <label htmlFor="profile-name" className="block text-xs font-semibold text-slate-700">
              Full Name
            </label>
            <div className="relative mt-1.5">
              <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                id="profile-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="profile-currency"
                className="block text-xs font-semibold text-slate-700"
              >
                Default Currency
              </label>
              <select
                id="profile-currency"
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-mint-500 focus:bg-white"
              >
                {CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700">Avatar Color</span>
              <div className="mt-2 flex items-center gap-2.5">
                {AVATAR_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setAvatarColor(color)}
                    className={`h-8 w-8 rounded-full transition ${
                      avatarColor === color
                        ? "ring-2 ring-navy-900 ring-offset-2"
                        : "opacity-80 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: color }}
                    aria-label={`Select color ${color}`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-mint-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-mint-600 disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save Profile"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
