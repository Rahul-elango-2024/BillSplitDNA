import { NavLink, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowLeftRight,
  GitBranch,
  History,
  LayoutDashboard,
  LogOut,
  Receipt,
  Scale,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import AvatarBadge from "../ui/AvatarBadge";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/groups", label: "Group Management", icon: Users },
  { to: "/expenses", label: "Expense Management", icon: Receipt },
  { to: "/split", label: "Expense Splitting", icon: GitBranch },
  { to: "/balances", label: "Balance Dashboard", icon: Scale },
  { to: "/settlements", label: "Settlements", icon: ArrowLeftRight },
  { to: "/history", label: "Transaction History", icon: History },
  { to: "/profile", label: "User Profile", icon: UserCircle },
];

export default function Sidebar({ open, onClose }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    onClose?.();
    navigate("/login", { replace: true });
  };

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-navy-950/60 backdrop-blur-sm lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-navy-900 text-slate-100 transition-transform duration-200 lg:static lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-navy-800 px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-500 text-navy-950 shadow-sm">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-white">BillSplitDNA</span>
              <p className="text-[11px] font-medium text-mint-400">Smart Settlement Engine</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-navy-800 hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-4 py-5">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end, phase }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onClose}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-mint-500/15 text-mint-400 ring-1 ring-mint-500/30"
                    : "text-slate-300 hover:bg-navy-800 hover:text-white"
                }`
              }
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </span>
              {phase && (
                <span className="rounded-md bg-navy-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  {phase}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        {user && (
          <div className="border-t border-navy-800 p-4">
            <div className="flex items-center gap-3 rounded-xl bg-navy-800/80 p-3">
              <AvatarBadge name={user.full_name} color={user.avatar_color} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">{user.full_name}</p>
                <p className="truncate text-xs text-slate-400">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-navy-700 hover:text-rose-400"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
