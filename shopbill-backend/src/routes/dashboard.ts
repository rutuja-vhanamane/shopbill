import { Router } from "express";
import { pool } from "../db.js";
import { config } from "../config.js";
import { wrap } from "../errors.js";
import { requireAuth } from "../middleware/auth.js";
import { toProduct, type ProductRow } from "../lib/mappers.js";

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

dashboardRouter.get(
  "/summary",
  wrap(async (req, res) => {
    const shopId = req.auth!.shopId;
    const tz = config.timezone;

    const [totals, days, top, low] = await Promise.all([
      pool.query<{ today_sales: number; month_sales: number; unpaid: number }>(
        `SELECT
           COALESCE(SUM(total) FILTER (WHERE (issued_at AT TIME ZONE $2::text)::date = (now() AT TIME ZONE $2::text)::date), 0) AS today_sales,
           COALESCE(SUM(total) FILTER (WHERE date_trunc('month', issued_at AT TIME ZONE $2::text) = date_trunc('month', now() AT TIME ZONE $2::text)), 0) AS month_sales,
           COALESCE(SUM(total) FILTER (WHERE payment_status = 'unpaid'), 0) AS unpaid
         FROM invoices WHERE shop_id = $1`,
        [shopId, tz]
      ),
      // generate_series guarantees all 7 days appear, with 0 for days that had no sales
      pool.query<{ date: string; total: number }>(
        `WITH days AS (
           SELECT d::date AS day
             FROM generate_series((now() AT TIME ZONE $2::text)::date - 6, (now() AT TIME ZONE $2::text)::date, interval '1 day') AS d
         )
         SELECT to_char(days.day, 'YYYY-MM-DD') AS date, COALESCE(SUM(i.total), 0) AS total
           FROM days
      LEFT JOIN invoices i ON i.shop_id = $1 AND (i.issued_at AT TIME ZONE $2::text)::date = days.day
       GROUP BY days.day
       ORDER BY days.day`,
        [shopId, tz]
      ),
      pool.query<{ name: string; qty_sold: number }>(
        `SELECT ii.name, SUM(ii.quantity) AS qty_sold
           FROM invoice_items ii
           JOIN invoices i ON i.id = ii.invoice_id
          WHERE i.shop_id = $1 AND i.issued_at >= now() - interval '30 days'
       GROUP BY ii.name
       ORDER BY qty_sold DESC, ii.name
          LIMIT 5`,
        [shopId]
      ),
      pool.query<ProductRow & { total_low: number }>(
        `SELECT id, name, hsn, price, gst_rate, stock, unit, min_stock, COUNT(*) OVER () AS total_low
           FROM products
          WHERE shop_id = $1 AND deleted_at IS NULL AND stock <= min_stock
       ORDER BY stock ASC, name ASC
          LIMIT 50`,
        [shopId]
      ),
    ]);

    const t = totals.rows[0]!;
    res.json({
      todaySales: t.today_sales,
      monthSales: t.month_sales,
      unpaidAmount: t.unpaid,
      lowStockCount: low.rows[0]?.total_low ?? 0,
      salesLast7Days: days.rows,
      topItems: top.rows.map((r) => ({ name: r.name, qtySold: r.qty_sold })),
      lowStockItems: low.rows.map(toProduct),
    });
  })
);
