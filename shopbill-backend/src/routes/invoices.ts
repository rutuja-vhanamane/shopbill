import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { ApiError, parse, wrap } from "../errors.js";
import { requireAuth } from "../middleware/auth.js";
import type { ShopRow } from "../lib/mappers.js";
import { createInvoice, listInvoices, loadInvoice, setInvoiceStatus } from "../services/invoiceService.js";
import { renderInvoicePdf } from "../services/invoicePdf.js";

export const invoicesRouter = Router();
invoicesRouter.use(requireAuth);

const threeDecimals = (v: number) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6;
const twoDecimals = (v: number) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;

const isRealDate = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
};
const dateParam = z.string().refine(isRealDate, "Use a valid date in YYYY-MM-DD format");

const createSchema = z
  .object({
    customerId: z.string().uuid("Invalid customer").nullable().optional(),
    // The client also sends price and gstRate, but they are deliberately ignored (stripped by zod):
    // the server prices every line from the database so a tampered request cannot change the amount.
    items: z
      .array(
        z.object({
          productId: z.string().uuid("Invalid product"),
          quantity: z.number({ invalid_type_error: "Enter a quantity" }).positive("Quantity must be above 0").max(1_000_000).refine(threeDecimals, "Quantity can have at most 3 decimals"),
        })
      )
      .min(1, "Add at least one item")
      .max(200, "Too many items on one bill"),
    discount: z.number().min(0, "Discount cannot be negative").max(100_000_000).refine(twoDecimals, "Discount can have at most 2 decimals").default(0),
    paymentStatus: z.enum(["paid", "unpaid"]),
    paymentMethod: z.enum(["cash", "upi", "credit"]),
  })
  .refine((v) => !(v.paymentStatus === "paid" && v.paymentMethod === "credit"), {
    message: "A paid bill cannot use the credit method",
    path: ["paymentMethod"],
  });

const listSchema = z.object({
  status: z.enum(["paid", "unpaid"]).optional(),
  from: dateParam.optional(),
  to: dateParam.optional(),
  search: z.string().trim().max(100).optional(),
});

const statusSchema = z.object({
  status: z.enum(["paid", "unpaid"]),
  paymentMethod: z.enum(["cash", "upi"]).optional(),
});

const idSchema = z.string().uuid("Invalid invoice id");

invoicesRouter.get(
  "/",
  wrap(async (req, res) => {
    const q = parse(listSchema, req.query);
    res.json(await listInvoices(req.auth!.shopId, q));
  })
);

invoicesRouter.post(
  "/",
  wrap(async (req, res) => {
    const b = parse(createSchema, req.body);
    const invoice = await createInvoice(req.auth!.shopId, {
      customerId: b.customerId ?? null,
      items: b.items,
      discount: b.discount,
      paymentStatus: b.paymentStatus,
      paymentMethod: b.paymentMethod,
    });
    res.status(201).json(invoice);
  })
);

invoicesRouter.get(
  "/:id",
  wrap(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const inv = await loadInvoice(pool, req.auth!.shopId, id);
    if (!inv) throw new ApiError(404, "Invoice not found");
    res.json(inv);
  })
);

invoicesRouter.patch(
  "/:id/status",
  wrap(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const b = parse(statusSchema, req.body);
    res.json(await setInvoiceStatus(req.auth!.shopId, id, b.status, b.paymentMethod));
  })
);

invoicesRouter.get(
  "/:id/pdf",
  wrap(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const shopId = req.auth!.shopId;
    const inv = await loadInvoice(pool, shopId, id);
    if (!inv) throw new ApiError(404, "Invoice not found");
    const shop = (await pool.query<ShopRow>(`SELECT * FROM shops WHERE id = $1`, [shopId])).rows[0];
    if (!shop) throw new ApiError(404, "Shop not found");

    // rendered fully in memory first, so a failure returns a clean JSON error instead of a corrupted half-PDF
    const pdf = await renderInvoicePdf(inv, shop);
    res.set({
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.length),
      "Content-Disposition": `attachment; filename="${inv.invoiceNo}.pdf"`,
      "Cache-Control": "private, no-store",
    });
    res.end(pdf);
  })
);
