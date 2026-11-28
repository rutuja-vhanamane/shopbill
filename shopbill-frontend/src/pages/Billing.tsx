import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Banknote, Minus, Plus, QrCode, Search, Trash2, UserPlus, Clock } from "lucide-react";
import { api } from "../lib/api";
import { Badge, Button, Card, CardHeader, EmptyState, Input, PageHeader, Select, Spinner } from "../components/ui";
import CustomerModal from "../components/CustomerModal";
import { useToast } from "../components/Toast";
import { useAuth } from "../lib/auth";
import { calcBill } from "../lib/gst";
import { formatINR, stockStatus } from "../lib/utils";
import type { InvoiceInput, PaymentMethod, PaymentStatus, Product } from "../types";

interface CartLine {
  product: Product;
  quantity: number;
}

export default function Billing() {
  const { shop } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();

  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [discount, setDiscount] = useState(0);
  const [customerModal, setCustomerModal] = useState(false);

  const products = useQuery({ queryKey: ["products", "", false], queryFn: () => api.getProducts() });
  const customers = useQuery({ queryKey: ["customers"], queryFn: api.getCustomers });

  const customer = customers.data?.find((c) => c.id === customerId) ?? null;
  const customerState = customer?.state ?? shop?.state ?? "";
  const isInterState = customerState !== (shop?.state ?? "");

  const bill = useMemo(
    () =>
      calcBill(
        cart.map((l) => ({ quantity: l.quantity, price: l.product.price, gstRate: l.product.gstRate })),
        discount,
        isInterState
      ),
    [cart, discount, isInterState]
  );

  const results = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.data ?? [];
    if (!q) return list.slice(0, 12);
    return list.filter((p) => p.name.toLowerCase().includes(q) || p.hsn.includes(q)).slice(0, 20);
  }, [products.data, search]);

  const inCart = (id: string) => cart.find((l) => l.product.id === id)?.quantity ?? 0;

  const addToCart = (p: Product) => {
    if (p.stock <= 0) return toast.error(`${p.name} is out of stock`);
    const current = inCart(p.id);
    if (current + 1 > p.stock) return toast.error(`Only ${p.stock} ${p.unit} of ${p.name} available`);
    setCart((c) =>
      current > 0
        ? c.map((l) => (l.product.id === p.id ? { ...l, quantity: l.quantity + 1 } : l))
        : [...c, { product: p, quantity: 1 }]
    );
  };

  const setQty = (id: string, qty: number) => {
    // Side effects (the toast) must happen here, not inside the setCart updater: updaters have to be
    // pure, and React StrictMode runs them twice, which would show the warning twice.
    const line = cart.find((l) => l.product.id === id);
    if (!line) return;
    if (qty > line.product.stock) {
      toast.error(`Only ${line.product.stock} ${line.product.unit} of ${line.product.name} available`);
    }
    const clamped = Math.min(Math.max(qty, 0), line.product.stock);
    setCart((c) => c.map((l) => (l.product.id === id ? { ...l, quantity: clamped } : l)));
  };

  const removeLine = (id: string) => setCart((c) => c.filter((l) => l.product.id !== id));

  const overStock = cart.some((l) => l.quantity > l.product.stock);
  const hasInvalidQty = cart.some((l) => !(l.quantity > 0));
  const discountTooHigh = discount > bill.grossAmount && bill.grossAmount > 0;
  const canSave = cart.length > 0 && !overStock && !hasInvalidQty && !discountTooHigh && bill.total > 0;

  const save = useMutation({
    mutationFn: (v: { status: PaymentStatus; method: PaymentMethod }) => {
      const body: InvoiceInput = {
        customerId: customerId || null,
        items: cart.map((l) => ({
          productId: l.product.id,
          quantity: l.quantity,
          price: l.product.price,
          gstRate: l.product.gstRate,
        })),
        discount: bill.discount,
        paymentStatus: v.status,
        paymentMethod: v.method,
      };
      return api.createInvoice(body);
    },
    onSuccess: (inv) => {
      ["products", "invoices", "dashboard", "customers"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast.success(`Invoice ${inv.invoiceNo} saved`);
      navigate(`/invoices/${inv.id}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <>
      <PageHeader title="New bill" subtitle="Add items, pick a customer and save the invoice." />

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Product picker */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader title="Add items" />
            <div className="p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search item name or HSN"
                  className="pl-9"
                />
              </div>
            </div>
            {products.isLoading ? (
              <Spinner />
            ) : results.length === 0 ? (
              <EmptyState title="No items found" message="Add products first from the Products page." />
            ) : (
              <ul className="max-h-[28rem] divide-y divide-slate-100 overflow-y-auto border-t border-slate-100">
                {results.map((p) => {
                  const st = stockStatus(p);
                  const qty = inCart(p.id);
                  const disabled = p.stock <= 0 || qty >= p.stock;
                  return (
                    <li key={p.id}>
                      <button
                        onClick={() => addToCart(p)}
                        disabled={disabled}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-900">{p.name}</p>
                          <p className="text-xs text-slate-500">
                            {formatINR(p.price)} + {p.gstRate}% GST
                          </p>
                        </div>
                        <div className="text-right">
                          <Badge tone={st === "in" ? "green" : st === "low" ? "amber" : "red"}>
                            {st === "out" ? "Out" : `${p.stock} ${p.unit}`}
                          </Badge>
                          {qty > 0 && <p className="mt-1 text-xs text-brand-700">{qty} in bill</p>}
                        </div>
                        <Plus className="h-4 w-4 shrink-0 text-brand-700" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        {/* Current bill */}
        <div className="lg:col-span-3">
          <Card>
            <CardHeader title="Current bill" />
            <div className="space-y-4 p-4">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <span className="mb-1 block text-sm font-medium text-slate-700">Customer</span>
                  <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                    <option value="">Walk-in customer</option>
                    {customers.data?.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.state})
                      </option>
                    ))}
                  </Select>
                </div>
                <Button variant="secondary" onClick={() => setCustomerModal(true)}>
                  <UserPlus className="h-4 w-4" />
                  <span className="hidden sm:inline">New</span>
                </Button>
              </div>

              {customer && (
                <p className="text-xs text-slate-500">
                  {customer.gstin ? `GSTIN ${customer.gstin} - ` : ""}
                  {isInterState ? (
                    <span className="font-medium text-amber-700">Other state sale: IGST will apply</span>
                  ) : (
                    "Same state sale: CGST + SGST will apply"
                  )}
                </p>
              )}

              {cart.length === 0 ? (
                <EmptyState title="Bill is empty" message="Tap an item on the left to add it." />
              ) : (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {cart.map((l, idx) => {
                    const line = bill.lines[idx];
                    const warn = l.quantity >= l.product.stock;
                    return (
                      <li key={l.product.id} className="p-3">
                        <div className="flex items-start gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-slate-900">{l.product.name}</p>
                            <p className="text-xs text-slate-500">
                              {formatINR(l.product.price)} x {l.quantity} + {l.product.gstRate}% GST
                            </p>
                          </div>
                          <p className="text-sm font-semibold">{formatINR(line?.total ?? 0)}</p>
                          <button
                            onClick={() => removeLine(l.product.id)}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            aria-label={`Remove ${l.product.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                          <button
                            onClick={() => setQty(l.product.id, Math.max(l.quantity - 1, 1))}
                            disabled={l.quantity <= 1}
                            className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 hover:bg-slate-50 disabled:opacity-40"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <Input
                            type="number"
                            step="any"
                            min={0}
                            value={Number.isNaN(l.quantity) ? "" : l.quantity}
                            onChange={(e) => setQty(l.product.id, e.target.value === "" ? NaN : parseFloat(e.target.value))}
                            className="h-8 w-20 text-center"
                            aria-label={`Quantity of ${l.product.name}`}
                          />
                          <button
                            onClick={() => setQty(l.product.id, l.quantity + 1)}
                            disabled={l.quantity >= l.product.stock}
                            className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 hover:bg-slate-50 disabled:opacity-40"
                            aria-label="Increase quantity"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                          <span className="text-xs text-slate-500">{l.product.unit}</span>
                          {warn && (
                            <span className="ml-auto flex items-center gap-1 text-xs text-amber-700">
                              <AlertTriangle className="h-3.5 w-3.5" /> Max stock ({l.product.stock})
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* Summary */}
              <div className="space-y-2 rounded-lg bg-slate-50 p-4 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="discount" className="whitespace-nowrap text-slate-600">
                    Discount (₹)
                  </label>
                  <Input
                    id="discount"
                    type="number"
                    min={0}
                    step="0.01"
                    value={discount || ""}
                    placeholder="0"
                    onChange={(e) => setDiscount(Math.max(parseFloat(e.target.value) || 0, 0))}
                    className="h-8 w-28 text-right"
                  />
                </div>
                {discountTooHigh && <p className="text-xs text-red-600">Discount cannot exceed the bill amount.</p>}
                <Row label="Subtotal" value={formatINR(bill.grossAmount)} />
                {bill.discount > 0 && <Row label="Discount" value={`- ${formatINR(bill.discount)}`} />}
                <Row label="Taxable value" value={formatINR(bill.taxable)} />
                {isInterState ? (
                  <Row label="IGST" value={formatINR(bill.igst)} />
                ) : (
                  <>
                    <Row label="CGST" value={formatINR(bill.cgst)} />
                    <Row label="SGST" value={formatINR(bill.sgst)} />
                  </>
                )}
                <Row label="Round-off" value={formatINR(bill.roundOff)} />
                <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                  <span>Grand total</span>
                  <span>{formatINR(bill.total)}</span>
                </div>
              </div>

              {overStock && (
                <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  <AlertTriangle className="h-4 w-4" /> Some quantities are above available stock.
                </p>
              )}

              <div className="grid gap-2 sm:grid-cols-3">
                <Button
                  size="lg"
                  disabled={!canSave}
                  loading={save.isPending && save.variables?.method === "cash"}
                  onClick={() => save.mutate({ status: "paid", method: "cash" })}
                >
                  <Banknote className="h-5 w-5" /> Paid (Cash)
                </Button>
                <Button
                  size="lg"
                  variant="secondary"
                  disabled={!canSave}
                  loading={save.isPending && save.variables?.method === "upi"}
                  onClick={() => save.mutate({ status: "unpaid", method: "upi" })}
                  title="Saves the bill and opens the UPI QR for the customer to scan"
                >
                  <QrCode className="h-5 w-5" /> Save & UPI QR
                </Button>
                <Button
                  size="lg"
                  variant="secondary"
                  disabled={!canSave}
                  loading={save.isPending && save.variables?.method === "credit"}
                  onClick={() => save.mutate({ status: "unpaid", method: "credit" })}
                >
                  <Clock className="h-5 w-5" /> Save as unpaid
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <CustomerModal
        open={customerModal}
        onClose={() => setCustomerModal(false)}
        onCreated={(c) => setCustomerId(c.id)}
      />
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-slate-600">
      <span>{label}</span>
      <span className="text-slate-800">{value}</span>
    </div>
  );
}
