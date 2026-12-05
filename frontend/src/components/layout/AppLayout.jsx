import { useState } from "react";
import { Link } from "react-router-dom";
import { Menu } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import AvatarBadge from "../ui/AvatarBadge";
import Sidebar from "./Sidebar";

export default function AppLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user } = useAuth();

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-sm font-semibold text-slate-900 sm:text-base">
                BillSplitDNA Workspace
              </h1>
              <p className="hidden text-xs text-slate-500 sm:block">
                Smart Group Expense Management &amp; Settlement Platform
              </p>
            </div>
          </div>

          {user && (
            <Link
              to="/profile"
              className="flex items-center gap-2.5 rounded-full border border-slate-200 bg-slate-50 py-1 pl-1.5 pr-3 transition hover:border-mint-500/40 hover:bg-mint-50/40"
            >
              <AvatarBadge name={user.full_name} color={user.avatar_color} size="sm" />
              <div className="hidden text-left sm:block">
                <p className="text-xs font-semibold text-slate-900">{user.full_name}</p>
                <p className="text-[11px] text-slate-500">{user.default_currency}</p>
              </div>
            </Link>
          )}
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
