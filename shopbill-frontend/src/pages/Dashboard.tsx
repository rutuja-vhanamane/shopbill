import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, CalendarDays, IndianRupee, Plus, Wallet } from "lucide-react";
import { api } from "../lib/api";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, PageHeader, Spinner } from "../components/ui";
import { formatINR, stockStatus } from "../lib/utils";
import { useAuth } from "../lib/auth";

function Stat({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  icon: typeof Wallet;
  tone: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">{label}</p>
        <div className={`rounded-lg p-2 ${tone}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="mt-2 text-xl font-bold text-slate-900 sm:text-2xl">{value}</p>
    </Card>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["dashboard"],
    queryFn: api.getDashboardSummary,
  });

  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorState message={(error as Error)?.message} onRetry={() => refetch()} />;

  const chartData = data.salesLast7Days.map((d) => ({
    day: new Date(d.date).toLocaleDateString("en-IN", { weekday: "short" }),
    total: d.total,
  }));

  return (
    <>
      <PageHeader
        title={`Hello, ${user?.name?.split(" ")[0] ?? "there"}`}
        subtitle="Here is how your shop is doing."
        action={
          <Link to="/billing">
            <Button>
              <Plus className="h-4 w-4" /> New bill
            </Button>
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Today's sales" value={formatINR(data.todaySales)} icon={IndianRupee} tone="bg-emerald-50 text-emerald-700" />
        <Stat label="This month" value={formatINR(data.monthSales)} icon={CalendarDays} tone="bg-sky-50 text-sky-700" />
        <Stat label="Unpaid bills" value={formatINR(data.unpaidAmount)} icon={Wallet} tone="bg-amber-50 text-amber-700" />
        <Stat label="Low stock items" value={String(data.lowStockCount)} icon={AlertTriangle} tone="bg-red-50 text-red-700" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Sales - last 7 days" />
          <div className="h-64 p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                  width={48}
                  tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                />
                <Tooltip
                  formatter={(v: number) => [formatINR(v), "Sales"]}
                  cursor={{ fill: "#f0fdfa" }}
                  contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 13 }}
                />
                <Bar dataKey="total" fill="#0f766e" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Top selling items" />
          {data.topItems.length === 0 ? (
            <EmptyState title="No sales yet" message="Items appear here after your first bill." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.topItems.map((it, i) => (
                <li key={it.name} className="flex items-center gap-3 px-4 py-3 text-sm">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">
                    {i + 1}
                  </span>
                  <span className="flex-1 truncate">{it.name}</span>
                  <span className="font-medium text-slate-600">{it.qtySold} sold</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader
          title="Low stock alerts"
          action={
            <Link to="/products" className="text-sm font-medium text-brand-700 hover:underline">
              All products
            </Link>
          }
        />
        {data.lowStockItems.length === 0 ? (
          <EmptyState title="All stocked up" message="No item is below its minimum level." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.lowStockItems.map((p) => {
              const status = stockStatus(p);
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{p.name}</p>
                    <p className="text-xs text-slate-500">
                      {p.stock} {p.unit} left (minimum {p.minStock})
                    </p>
                  </div>
                  <Badge tone={status === "out" ? "red" : "amber"}>{status === "out" ? "Out of stock" : "Low stock"}</Badge>
                  <Link to={`/products?restock=${p.id}`} className="font-medium text-brand-700 hover:underline">
                    Restock
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
