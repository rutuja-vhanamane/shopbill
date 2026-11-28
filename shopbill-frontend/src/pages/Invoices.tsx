import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { api } from "../lib/api";
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Select, Spinner } from "../components/ui";
import { formatDate, formatINR } from "../lib/utils";
import type { PaymentStatus } from "../types";

export default function Invoices() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState<PaymentStatus | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["invoices", debounced, status, from, to],
    queryFn: () => api.getInvoices({ search: debounced, status, from, to }),
  });

  const total = (data ?? []).reduce((s, i) => s + i.total, 0);
  const filtered = !!(debounced || status || from || to);

  return (
    <>
      <PageHeader
        title="Invoices"
        subtitle="All bills you have created."
        action={
          <Link to="/billing">
            <Button>
              <Plus className="h-4 w-4" /> New bill
            </Button>
          </Link>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Invoice no. or customer" className="pl-9" />
        </div>
        <Select value={status} onChange={(e) => setStatus(e.target.value as PaymentStatus | "")} aria-label="Filter by status">
          <option value="">All statuses</option>
          <option value="paid">Paid</option>
          <option value="unpaid">Unpaid</option>
        </Select>
        <Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
        <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
      </div>

      <Card className="overflow-hidden">
        {isLoading ? (
          <Spinner />
        ) : error ? (
          <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
        ) : !data || data.length === 0 ? (
          <EmptyState
            title={filtered ? "No invoices match" : "No invoices yet"}
            message={filtered ? "Try changing or clearing the filters." : "Create your first bill to see it here."}
            action={
              !filtered ? (
                <Link to="/billing">
                  <Button>New bill</Button>
                </Link>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Invoice</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Customer</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.map((inv) => (
                    <tr
                      key={inv.id}
                      onClick={() => navigate(`/invoices/${inv.id}`)}
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td className="px-4 py-3 font-medium text-brand-700">
                        <Link to={`/invoices/${inv.id}`} onClick={(e) => e.stopPropagation()}>
                          {inv.invoiceNo}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{formatDate(inv.date)}</td>
                      <td className="px-4 py-3">{inv.customerName}</td>
                      <td className="px-4 py-3">
                        <Badge tone={inv.paymentStatus === "paid" ? "green" : "amber"}>
                          {inv.paymentStatus === "paid" ? "Paid" : "Unpaid"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right font-medium">{formatINR(inv.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm">
              <span className="text-slate-500">{data.length} invoice{data.length === 1 ? "" : "s"}</span>
              <span className="font-semibold">{formatINR(total)}</span>
            </div>
          </>
        )}
      </Card>
    </>
  );
}
