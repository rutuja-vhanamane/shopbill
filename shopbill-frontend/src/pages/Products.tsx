import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowDown, ArrowUp, ArrowUpDown, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
} from "../components/ui";
import { useToast } from "../components/Toast";
import { GST_RATES, UNITS, cn, formatINR, stockStatus } from "../lib/utils";
import type { GstRate, Product, ProductInput, Unit } from "../types";

const schema = z.object({
  name: z.string().trim().min(2, "Enter the product name"),
  hsn: z.string().trim().regex(/^\d{4,8}$/, "HSN code is 4 to 8 digits"),
  price: z.number({ invalid_type_error: "Enter a price" }).positive("Price must be above 0"),
  gstRate: z.number().refine((v) => (GST_RATES as readonly number[]).includes(v), "Select a GST rate"),
  stock: z.number({ invalid_type_error: "Enter stock" }).min(0, "Stock cannot be negative"),
  unit: z.enum(UNITS),
  minStock: z.number({ invalid_type_error: "Enter a level" }).min(0, "Cannot be negative"),
});
type Values = z.infer<typeof schema>;

const emptyValues: Values = { name: "", hsn: "", price: 0, gstRate: 5, stock: 0, unit: "pcs", minStock: 5 };

function ProductModal({ product, open, onClose }: { product: Product | null; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    values: product
      ? {
          name: product.name,
          hsn: product.hsn,
          price: product.price,
          gstRate: product.gstRate,
          stock: product.stock,
          unit: product.unit,
          minStock: product.minStock,
        }
      : emptyValues,
  });

  const save = useMutation({
    mutationFn: (v: Values) => {
      const body: ProductInput = { ...v, gstRate: v.gstRate as GstRate, unit: v.unit as Unit };
      return product ? api.updateProduct(product.id, body) : api.createProduct(body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success(product ? "Product updated" : "Product added");
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Modal open={open} onClose={onClose} title={product ? "Edit product" : "Add product"}>
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Product name" error={errors.name?.message} className="sm:col-span-2">
          <Input {...register("name")} placeholder="e.g. Tata Salt 1kg" autoFocus />
        </Field>
        <Field label="HSN code" error={errors.hsn?.message}>
          <Input {...register("hsn")} inputMode="numeric" placeholder="2501" />
        </Field>
        <Field label="Selling price (excl. GST)" error={errors.price?.message}>
          <Input type="number" step="0.01" inputMode="decimal" {...register("price", { valueAsNumber: true })} />
        </Field>
        <Field label="GST rate" error={errors.gstRate?.message}>
          <Select {...register("gstRate", { valueAsNumber: true })}>
            {GST_RATES.map((r) => (
              <option key={r} value={r}>
                {r}%
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Unit" error={errors.unit?.message}>
          <Select {...register("unit")}>
            {UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </Select>
        </Field>
        <Field label="Stock quantity" error={errors.stock?.message}>
          <Input type="number" step="any" inputMode="decimal" {...register("stock", { valueAsNumber: true })} />
        </Field>
        <Field label="Minimum stock level" error={errors.minStock?.message} hint="You get a low-stock alert at or below this">
          <Input type="number" step="any" inputMode="decimal" {...register("minStock", { valueAsNumber: true })} />
        </Field>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending}>
            {product ? "Save changes" : "Add product"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

type SortKey = "name" | "price" | "stock";

export default function Products() {
  const qc = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "name", dir: "asc" });
  const [editing, setEditing] = useState<Product | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleting, setDeleting] = useState<Product | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["products", debounced, lowOnly],
    queryFn: () => api.getProducts({ search: debounced, lowStock: lowOnly }),
  });

  // "Restock" link from the dashboard opens that product for editing
  const restockId = params.get("restock");
  useEffect(() => {
    if (!restockId || !data) return;
    const p = data.find((x) => x.id === restockId);
    if (p) {
      setEditing(p);
      setModalOpen(true);
    }
    params.delete("restock");
    setParams(params, { replace: true });
  }, [restockId, data, params, setParams]);

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteProduct(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Product deleted");
      setDeleting(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const sorted = useMemo(() => {
    const list = [...(data ?? [])];
    list.sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      const cmp = typeof av === "string" ? av.localeCompare(bv as string) : (av as number) - (bv as number);
      return sort.dir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [data, sort]);

  const toggleSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));

  const SortHead = ({ k, children, right }: { k: SortKey; children: string; right?: boolean }) => {
    const Icon = sort.key === k ? (sort.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
    return (
      <th className={cn("px-4 py-3 font-medium", right && "text-right")}>
        <button onClick={() => toggleSort(k)} className="inline-flex items-center gap-1 hover:text-slate-900">
          {children}
          <Icon className="h-3.5 w-3.5" />
        </button>
      </th>
    );
  };

  return (
    <>
      <PageHeader
        title="Products"
        subtitle="Your inventory, prices and GST rates."
        action={
          <Button
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add product
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[200px] flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or HSN" className="pl-9" />
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={lowOnly}
            onChange={(e) => setLowOnly(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-600"
          />
          Low stock only
        </label>
      </div>

      <Card className="overflow-hidden">
        {isLoading ? (
          <Spinner />
        ) : error ? (
          <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
        ) : sorted.length === 0 ? (
          <EmptyState
            title={debounced || lowOnly ? "No matching products" : "No products yet"}
            message={debounced || lowOnly ? "Try a different search or filter." : "Add your first product to start billing."}
            action={
              !debounced && !lowOnly ? (
                <Button
                  onClick={() => {
                    setEditing(null);
                    setModalOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" /> Add product
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <SortHead k="name">Name</SortHead>
                  <th className="px-4 py-3 font-medium">HSN</th>
                  <SortHead k="price" right>
                    Price
                  </SortHead>
                  <th className="px-4 py-3 text-right font-medium">GST</th>
                  <SortHead k="stock" right>
                    Stock
                  </SortHead>
                  <th className="px-4 py-3 text-right font-medium">Min</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sorted.map((p) => {
                  const st = stockStatus(p);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">{p.name}</td>
                      <td className="px-4 py-3 text-slate-500">{p.hsn}</td>
                      <td className="px-4 py-3 text-right">{formatINR(p.price)}</td>
                      <td className="px-4 py-3 text-right">{p.gstRate}%</td>
                      <td className="px-4 py-3 text-right">
                        {p.stock} <span className="text-slate-400">{p.unit}</span>
                      </td>
                      <td className="px-4 py-3 text-right text-slate-500">{p.minStock}</td>
                      <td className="px-4 py-3">
                        <Badge tone={st === "in" ? "green" : st === "low" ? "amber" : "red"}>
                          {st === "in" ? "In stock" : st === "low" ? "Low stock" : "Out of stock"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <button
                            onClick={() => {
                              setEditing(p);
                              setModalOpen(true);
                            }}
                            className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                            aria-label={`Edit ${p.name}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => setDeleting(p)}
                            className="rounded-md p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                            aria-label={`Delete ${p.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ProductModal product={editing} open={modalOpen} onClose={() => setModalOpen(false)} />
      <ConfirmDialog
        open={!!deleting}
        title="Delete product?"
        message={`"${deleting?.name}" will be removed from your inventory. Past invoices are not affected.`}
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
