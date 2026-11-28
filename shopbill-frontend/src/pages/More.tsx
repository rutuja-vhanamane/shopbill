import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, LogOut, Settings, Users } from "lucide-react";
import { Card, PageHeader } from "../components/ui";
import { useAuth } from "../lib/auth";

export default function More() {
  const { shop, user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <>
      <PageHeader title="More" subtitle={`${shop?.name} - ${user?.email}`} />
      <Card className="divide-y divide-slate-100">
        <Link to="/customers" className="flex items-center gap-3 px-4 py-4 text-sm font-medium hover:bg-slate-50">
          <Users className="h-5 w-5 text-slate-500" />
          <span className="flex-1">Customers</span>
          <ChevronRight className="h-4 w-4 text-slate-400" />
        </Link>
        <Link to="/settings" className="flex items-center gap-3 px-4 py-4 text-sm font-medium hover:bg-slate-50">
          <Settings className="h-5 w-5 text-slate-500" />
          <span className="flex-1">Settings</span>
          <ChevronRight className="h-4 w-4 text-slate-400" />
        </Link>
        <button
          onClick={() => {
            logout();
            navigate("/login");
          }}
          className="flex w-full items-center gap-3 px-4 py-4 text-left text-sm font-medium text-red-600 hover:bg-red-50"
        >
          <LogOut className="h-5 w-5" />
          <span className="flex-1">Log out</span>
        </button>
      </Card>
    </>
  );
}
