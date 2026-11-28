import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { ArrowLeft, CheckCircle2, Download, MessageCircle, Printer } from "lucide-react";
import { api, USE_MOCK } from "../lib/api";
import { Badge, Button, Card, CardHeader, ErrorState, Spinner } from "../components/ui";
import { useToast } from "../components/Toast";
import { useAuth } from "../lib/auth";
import { buildUpiLink, formatDateTime, formatINR } from "../lib/utils";

export default function InvoiceDetail() {
  const { id = "" } = useParams();
  const { shop } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [downloading, setDownloading] = useState(false);

  const { data: inv, isLoading, error, refetch } = useQuery({
    queryKey: ["invoice", id],
    queryFn: () => api.getInvoice(id),
  });

  const markPaid = useMutation({
    mutationFn: () => api.updateInvoiceStatus(id, "paid"),
    onSuccess: () => {
      ["invoice", "invoices", "dashboard", "customers"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast.success("Marked as paid");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Spinner />;
  if (error || !inv || !shop) return <ErrorState message={(error as Error)?.message} onRetry={() => refetch()} />;

  const unpaid = inv.paymentStatus === "unpaid";
  const upiLink = shop.upiId
    ? buildUpiLink({ upiId: shop.upiId, shopName: shop.name, amount: inv.total, invoiceNo: inv.invoiceNo })
    : "";

  const downloadPdf = async () => {
    setDownloading(true);
    try {
      const blob = await api.downloadInvoicePdf(inv.id);
      if (!blob) {
        // Demo mode has no server PDF: use the browser's "Save as PDF" print dialog
        window.print();
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${inv.invoiceNo}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDownloading(false);
    }
  };

  const shareWhatsApp = () => {
    const lines = [
      `*${shop.name}*`,
      `Invoice ${inv.invoiceNo} (${formatDateTime(inv.date)})`,
      ...inv.items.map((i) => `${i.name} x ${i.quantity} = ${formatINR(i.total)}`),
      `*Total: ${formatINR(inv.total)}*`,
      unpaid && upiLink ? `Pay via UPI: ${upiLink}` : "Paid. Thank you!",
    ];
    const phone = inv.customerPhone ? `91${inv.customerPhone}` : "";
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(lines.join("\n"))}`, "_blank", "noopener");
  };

  return (
    <>
      <div className="no-print mb-4">
        <Link to="/invoices" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
          <ArrowLeft className="h-4 w-4" /> All invoices
        </Link>
      </div>

      <div className="no-print mb-5 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-bold sm:text-2xl">{inv.invoiceNo}</h1>
        <Badge tone={unpaid ? "amber" : "green"}>{unpaid ? "Unpaid" : "Paid"}</Badge>
      </div>

      <div className="no-print mb-5 flex flex-wrap gap-2">
        <Button onClick={downloadPdf} loading={downloading}>
          {USE_MOCK ? <Printer className="h-4 w-4" /> : <Download className="h-4 w-4" />}
          Download PDF
        </Button>
        <Button variant="secondary" onClick={shareWhatsApp}>
          <MessageCircle className="h-4 w-4" /> Share on WhatsApp
        </Button>
        {unpaid && (
          <Button variant="secondary" loading={markPaid.isPending} onClick={() => markPaid.mutate()}>
            <CheckCircle2 className="h-4 w-4" /> Mark as paid
          </Button>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Invoice sheet */}
        <Card className="print-sheet p-5 sm:p-7 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <p className="text-lg font-bold text-slate-900">{shop.name}</p>
              <p className="max-w-xs text-sm text-slate-600">{shop.address}</p>
              <p className="text-sm text-slate-600">Phone: {shop.phone}</p>
              {shop.gstin && <p className="text-sm font-medium text-slate-800">GSTIN: {shop.gstin}</p>}
            </div>
            <div className="text-right text-sm">
              <p className="text-base font-bold uppercase tracking-wide text-brand-700">Tax Invoice</p>
              <p className="font-medium">{inv.invoiceNo}</p>
              <p className="text-slate-600">{formatDateTime(inv.date)}</p>
            </div>
          </div>

          <div className="border-b border-slate-200 py-4 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bill to</p>
            <p className="font-medium text-slate-900">{inv.customerName}</p>
            {inv.customerPhone && <p className="text-slate-600">Phone: {inv.customerPhone}</p>}
            {inv.customerGstin && <p className="text-slate-600">GSTIN: {inv.customerGstin}</p>}
            <p className="text-slate-600">
              Place of supply: {inv.customerState}{" "}
              <span className="text-slate-400">({inv.isInterState ? "IGST - inter-state" : "CGST + SGST - intra-state"})</span>
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-3 pr-2 font-medium">Item</th>
                  <th className="px-2 py-3 font-medium">HSN</th>
                  <th className="px-2 py-3 text-right font-medium">Qty</th>
                  <th className="px-2 py-3 text-right font-medium">Rate</th>
                  <th className="px-2 py-3 text-right font-medium">Taxable</th>
                  <th className="px-2 py-3 text-right font-medium">{inv.isInterState ? "IGST" : "CGST + SGST"}</th>
                  <th className="py-3 pl-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inv.items.map((it) => (
                  <tr key={it.productId + it.name}>
                    <td className="py-3 pr-2 font-medium">{it.name}</td>
                    <td className="px-2 py-3 text-slate-500">{it.hsn}</td>
                    <td className="px-2 py-3 text-right">
                      {it.quantity} {it.unit}
                    </td>
                    <td className="px-2 py-3 text-right">{formatINR(it.price)}</td>
                    <td className="px-2 py-3 text-right">{formatINR(it.taxable)}</td>
                    <td className="px-2 py-3 text-right text-slate-600">
                      {formatINR(it.igst || it.cgst + it.sgst)}
                      <span className="block text-xs text-slate-400">@ {it.gstRate}%</span>
                    </td>
                    <td className="py-3 pl-2 text-right font-medium">{formatINR(it.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 ml-auto w-full max-w-xs space-y-1.5 text-sm">
            <Line label="Subtotal" value={formatINR(inv.grossAmount)} />
            {inv.discount > 0 && <Line label="Discount" value={`- ${formatINR(inv.discount)}`} />}
            <Line label="Taxable value" value={formatINR(inv.taxable)} />
            {inv.isInterState ? (
              <Line label="IGST" value={formatINR(inv.igst)} />
            ) : (
              <>
                <Line label="CGST" value={formatINR(inv.cgst)} />
                <Line label="SGST" value={formatINR(inv.sgst)} />
              </>
            )}
            <Line label="Round-off" value={formatINR(inv.roundOff)} />
            <div className="flex justify-between border-t border-slate-300 pt-2 text-base font-bold">
              <span>Grand total</span>
              <span>{formatINR(inv.total)}</span>
            </div>
          </div>

          <p className="mt-6 border-t border-slate-100 pt-3 text-center text-xs text-slate-400">
            This is a computer generated invoice. Thank you for shopping with us!
          </p>
        </Card>

        {/* Payment panel */}
        <div className="no-print space-y-5">
          <Card>
            <CardHeader title="Payment" />
            <div className="p-4 text-center">
              {unpaid ? (
                shop.upiId ? (
                  <>
                    <div className="mx-auto inline-block rounded-xl border border-slate-200 bg-white p-3">
                      <QRCodeSVG value={upiLink} size={176} level="M" />
                    </div>
                    <p className="mt-3 text-2xl font-bold">{formatINR(inv.total)}</p>
                    <p className="text-sm text-slate-500">Scan with any UPI app to pay {shop.upiId}</p>
                    <a
                      href={upiLink}
                      className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline md:hidden"
                    >
                      Open in UPI app
                    </a>
                    <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-left text-xs text-amber-800">
                      The QR does not confirm payment automatically. Once the money arrives, tap "Mark as paid".
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-slate-500">
                    Add your UPI ID in <Link to="/settings" className="font-medium text-brand-700 hover:underline">Settings</Link> to show a payment QR.
                  </p>
                )
              ) : (
                <div className="py-6">
                  <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                  <p className="mt-2 font-semibold">Payment received</p>
                  <p className="text-sm capitalize text-slate-500">via {inv.paymentMethod ?? "cash"}</p>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-slate-600">
      <span>{label}</span>
      <span className="text-slate-800">{value}</span>
    </div>
  );
}
