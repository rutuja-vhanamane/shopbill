import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { ApiError, parse, wrap } from "../errors.js";
import { requireAuth } from "../middleware/auth.js";
import { GST_RATES, UNITS } from "../lib/constants.js";
import { toProduct, type ProductRow } from "../lib/mappers.js";

export const productsRouter = Router();
productsRouter.use(requireAuth);

const COLUMNS = `id, name, hsn, price, gst_rate, stock, unit, min_stock`;

// numeric(12,3) allows at most 3 decimals; reject more instead of silently rounding
const threeDecimals = (v: number) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6;

const productSchema = z.object({
  name: z.string().trim().min(2, "Enter the product name").max(150),
  hsn: z.string().trim().regex(/^\d{4,8}$/, "HSN code is 4 to 8 digits"),
  price: z
    .number({ invalid_type_error: "Enter a price" })
    .positive("Price must be above 0")
    .max(10_000_000, "Price is too high")
    .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Price can have at most 2 decimals"),
  gstRate: z
    .number()
    .refine((v) => (GST_RATES as readonly number[]).includes(v), "GST rate must be 0, 5, 12, 18 or 28"),
  stock: z.number({ invalid_type_error: "Enter stock" }).min(0, "Stock cannot be negative").max(10_000_000).refine(threeDecimals, "At most 3 decimals"),
  unit: z.enum(UNITS),
  minStock: z.number({ invalid_type_error: "Enter a level" }).min(0, "Cannot be negative").max(10_000_000).refine(threeDecimals, "At most 3 decimals"),
});

const idSchema = z.string().uuid("Invalid id");

// Escape LIKE wildcards so a search for "100%" matches the text, not everything.
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

productsRouter.get(
  "/",
  wrap(async (req, res) => {
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : "";
    const lowStock = req.query.lowStock === "true";

    const params: unknown[] = [req.auth!.shopId];
    let where = `shop_id = $1 AND deleted_at IS NULL`;
    if (search) {
      params.push(`%${escapeLike(search)}%`);
      where += ` AND (name ILIKE $${params.length} OR hsn ILIKE $${params.length})`;
    }
    if (lowStock) where += ` AND stock <= min_stock`;

    const { rows } = await pool.query<ProductRow>(`SELECT ${COLUMNS} FROM products WHERE ${where} ORDER BY name ASC LIMIT 1000`, params);
    res.json(rows.map(toProduct));
  })
);

productsRouter.post(
  "/",
  wrap(async (req, res) => {
    const b = parse(productSchema, req.body);
    const { rows } = await pool.query<ProductRow>(
      `INSERT INTO products (shop_id, name, hsn, price, gst_rate, stock, unit, min_stock)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING ${COLUMNS}`,
      [req.auth!.shopId, b.name, b.hsn, b.price, b.gstRate, b.stock, b.unit, b.minStock]
    );
    res.status(201).json(toProduct(rows[0]!));
  })
);

productsRouter.put(
  "/:id",
  wrap(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const b = parse(productSchema, req.body);
    // shop_id in the WHERE clause is what stops one shop editing another shop's product
    const { rows } = await pool.query<ProductRow>(
      `UPDATE products
          SET name = $3, hsn = $4, price = $5, gst_rate = $6, stock = $7, unit = $8, min_stock = $9
        WHERE id = $1 AND shop_id = $2 AND deleted_at IS NULL
    RETURNING ${COLUMNS}`,
      [id, req.auth!.shopId, b.name, b.hsn, b.price, b.gstRate, b.stock, b.unit, b.minStock]
    );
    if (!rows[0]) throw new ApiError(404, "Product not found");
    res.json(toProduct(rows[0]));
  })
);

// Soft delete: old invoices keep their line items, and the product just disappears from inventory and billing.
productsRouter.delete(
  "/:id",
  wrap(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { rowCount } = await pool.query(
      `UPDATE products SET deleted_at = now() WHERE id = $1 AND shop_id = $2 AND deleted_at IS NULL`,
      [id, req.auth!.shopId]
    );
    if (!rowCount) throw new ApiError(404, "Product not found");
    res.status(204).end();
  })
);
