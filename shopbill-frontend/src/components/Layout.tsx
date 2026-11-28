import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  FileText,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  Package,
  Receipt,
  Settings,
  Store,
  Users,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { cn } from "../lib/utils";

const sideLinks = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/billing", label: "New Bill", icon: Receipt },
  { to: "/products", label: "Products", icon: Package },
  { to: "/invoices", label: "Invoices", icon: FileText },
  { to: "/customers", label: "Customers", icon: Users },
  { to: "/settings", label: "Settings", icon: Settings },
];

const tabLinks = [
  { to: "/dashboard", label: "Home", icon: LayoutDashboard },
  { to: "/billing", label: "Billing", icon: Receipt },
  { to: "/products", label: "Products", icon: Package },
  { to: "/invoices", label: "Invoices", icon: FileText },
  { to: "/more", label: "More", icon: MoreHorizontal },
];

export default function Layout() {
  const { shop, user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <div className="min-h-screen md:flex">
      {/* Desktop sidebar */}
      <aside className="no-print hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
          <div className="rounded-lg bg-brand-700 p-1.5 text-white">
            <Store className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-base font-bold leading-tight text-slate-900">ShopBill</p>
            <p className="truncate text-xs text-slate-500">{shop?.name}</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {sideLinks.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100"
                )
              }
            >
              <Icon className="h-5 w-5" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-100 p-3">
          <p className="truncate px-3 pb-2 text-xs text-slate-500">{user?.email}</p>
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            <LogOut className="h-5 w-5" />
            Log out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="no-print sticky top-0 z-30 flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <div className="rounded-lg bg-brand-700 p-1.5 text-white">
            <Store className="h-4 w-4" />
          </div>
          <span className="font-bold">ShopBill</span>
          <span className="ml-auto max-w-[50%] truncate text-xs text-slate-500">{shop?.name}</span>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-5 md:px-8 md:pb-10 md:pt-8">
          <Outlet />
        </main>

        {/* Mobile bottom tab bar */}
        <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
          {tabLinks.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  "flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium",
                  isActive ? "text-brand-700" : "text-slate-500"
                )
              }
            >
              <Icon className="h-5 w-5" />
              {label}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
