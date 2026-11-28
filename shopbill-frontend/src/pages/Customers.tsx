import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api } from "../lib/api";
import { Button, Card, EmptyState, ErrorState, PageHeader, Spinner } from "../components/ui";
import CustomerModal from "../components/CustomerModal";
import { formatINR } from "../lib/utils";

export default function Customers() {
  const [open, setOpen] = useState(false);
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["customers"], queryFn: api.getCustomers });

  return (
    <>
      <PageHeader
        title="Customers"
        subtitle="Who you bill, and who still owes you."
        action={
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Add customer
          </Button>
        }
      />

      <Card className="overflow-hidden">
        {isLoading ? (
          <Spinner />
        ) : error ? (
          <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
        ) : !data || data.length === 0 ? (
          <EmptyState
            title="No customers yet"
            message="Walk-in sales do not need a customer. Add regulars to track what they owe."
            action={<Button onClick={() => setOpen(true)}>Add customer</Button>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Phone</th>
                  <th className="px-4 py-3 font-medium">State</th>
                  <th className="px-4 py-3 text-right font-medium">Total billed</th>
                  <th className="px-4 py-3 text-right font-medium">Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{c.name}</p>
                      {c.gstin && <p className="text-xs text-slate-500">{c.gstin}</p>}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{c.phone || "-"}</td>
                    <td className="px-4 py-3 text-slate-600">{c.state}</td>
                    <td className="px-4 py-3 text-right">{formatINR(c.totalBilled)}</td>
                    <td className={`px-4 py-3 text-right font-medium ${c.outstanding > 0 ? "text-amber-700" : "text-slate-400"}`}>
                      {formatINR(c.outstanding)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <CustomerModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
