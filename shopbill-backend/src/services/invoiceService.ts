import { pool, withTransaction, type Queryable } from "../db.js";
import { config } from "../config.js";
import { ApiError } from "../errors.js";
import { calcBill } from "../lib/gst.js";
import { toInvoice, type InvoiceItemRow, type InvoiceRow } from "../lib/mappers.js";

export interface CreateInvoiceInput {
  customerId: string | null;
  /** Only productId + quantity are trusted. Price and GST rate always come from the database. */
  items: { productId: string; quantity: number }[];
  discount: number;
  paymentStatus: "paid" | "unpaid";
  paymentMethod: "cash" | "upi" | "credit";
}

interface LockedProduct {
  id: string;
  name: string;
  hsn: string;
  price: number;
  gst_rate: number;
  stock: number;
  unit: string;
}

const sameState = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Creates an invoice and deducts stock - all inside ONE transaction.
 *
 *  1. Lock the product rows (SELECT ... FOR UPDATE, in id order so two bills can never deadlock).
 *     A second bill for the same product waits here until the first commits, then sees the reduced
 *     stock - so the last packet of Maggi can never be sold twice.
 *  2. Validate stock, price every line from the DB (never from the client), compute GST.
 *  3. Take the next invoice number from the shop row (gap-free, unique per shop).
 *  4. Insert the invoice and its items, reduce stock.
 *
 * If anything throws, everything rolls back: no half-saved bill, no stock lost.
 */
export async function createInvoice(shopId: string, input: CreateInvoiceInput, opts: { issuedAt?: Date } = {}) {
  return withTransaction(async (c) => {
    // merge repeated lines for the same product so stock is checked against the total quantity
    const qtyById = new Map<string, number>();
    for (const it of input.items) {
      qtyById.set(it.productId, Math.round(((qtyById.get(it.productId) ?? 0) + it.quantity) * 1000) / 1000);
    }
    const ids = [...qtyById.keys()].sort();

    const locked = await c.query<LockedProduct>(
      `SELECT id, name, hsn, price, gst_rate, stock, unit
         FROM products
        WHERE shop_id = $1 AND id = ANY($2::uuid[]) AND deleted_at IS NULL
        ORDER BY id
          FOR UPDATE`,
      [shopId, ids]
    );
    if (locked.rows.length !== ids.length) {
      throw new ApiError(400, "One or more products no longer exist. Refresh and try again.");
    }
    const byId = new Map(locked.rows.map((p) => [p.id, p]));

    const lines = [...qtyById.entries()].map(([productId, quantity]) => {
      const product = byId.get(productId)!;
      if ((product.unit === "pcs" || product.unit === "packet") && !Number.isInteger(quantity)) {
        throw new ApiError(400, `Quantity of ${product.name} must be a whole number`);
      }
      if (quantity > product.stock) {
        throw new ApiError(400, `Only ${product.stock} ${product.unit} of ${product.name} in stock`);
      }
      return { product, quantity };
    });

    let customer: { id: string; name: string; phone: string; gstin: string; state: string } | null = null;
    if (input.customerId) {
      const r = await c.query(`SELECT id, name, phone, gstin, state FROM customers WHERE id = $1 AND shop_id = $2`, [
        input.customerId,
        shopId,
      ]);
      if (!r.rows[0]) throw new ApiError(404, "Customer not found");
      customer = r.rows[0];
    }

    // Row lock on the shop serialises invoice numbering for this shop only.
    const shopRes = await c.query<{ state: string; invoice_counter: number }>(
      `UPDATE shops SET invoice_counter = invoice_counter + 1 WHERE id = $1 RETURNING state, invoice_counter`,
      [shopId]
    );
    const shop = shopRes.rows[0];
    if (!shop) throw new ApiError(404, "Shop not found");
    if (!shop.state) throw new ApiError(400, "Complete your shop profile (state) before creating bills");

    const customerState = customer?.state ?? shop.state;
    const isInterState = !sameState(customerState, shop.state);

    const bill = calcBill(
      lines.map((l) => ({ quantity: l.quantity, price: l.product.price, gstRate: l.product.gst_rate })),
      input.discount,
      isInterState
    );
    if (input.discount > bill.grossAmount + 0.005) throw new ApiError(400, "Discount cannot exceed the bill amount");
    if (bill.total <= 0) throw new ApiError(400, "Bill total must be above zero");

    const invoiceNo = `INV-${String(shop.invoice_counter).padStart(4, "0")}`;
    const issuedAt = opts.issuedAt ?? new Date();

    const inv = await c.query<{ id: string }>(
      `INSERT INTO invoices
         (shop_id, invoice_no, issued_at, customer_id, customer_name, customer_phone, customer_gstin, customer_state,
          gross_amount, discount, taxable, cgst, sgst, igst, round_off, total, is_inter_state,
          payment_status, payment_method, paid_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
       RETURNING id`,
      [
        shopId, invoiceNo, issuedAt, customer?.id ?? null,
        customer?.name ?? "Walk-in customer", customer?.phone ?? "", customer?.gstin ?? "", customerState,
        bill.grossAmount, bill.discount, bill.taxable, bill.cgst, bill.sgst, bill.igst, bill.roundOff, bill.total, isInterState,
        input.paymentStatus, input.paymentMethod, input.paymentStatus === "paid" ? issuedAt : null,
      ]
    );
    const invoiceId = inv.rows[0]!.id;

    for (const [i, l] of lines.entries()) {
      const r = bill.lines[i]!;
      await c.query(
        `INSERT INTO invoice_items
           (invoice_id, product_id, position, name, hsn, quantity, unit, price, gst_rate, taxable, cgst, sgst, igst, total)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [invoiceId, l.product.id, i, l.product.name, l.product.hsn, l.quantity, l.product.unit, l.product.price,
         l.product.gst_rate, r.taxable, r.cgst, r.sgst, r.igst, r.total]
      );
      // the CHECK (stock >= 0) constraint is a second safety net behind the explicit check above
      await c.query(`UPDATE products SET stock = stock - $2 WHERE id = $1`, [l.product.id, l.quantity]);
    }

    return (await loadInvoice(c, shopId, invoiceId))!;
  });
}

export async function loadInvoice(db: Queryable, shopId: string, id: string) {
  const inv = await db.query<InvoiceRow>(`SELECT * FROM invoices WHERE id = $1 AND shop_id = $2`, [id, shopId]);
  if (!inv.rows[0]) return null;
  const items = await db.query<InvoiceItemRow>(`SELECT * FROM invoice_items WHERE invoice_id = $1 ORDER BY position`, [id]);
  return toInvoice(inv.rows[0], items.rows);
}

export interface InvoiceFilters {
  status?: "paid" | "unpaid";
  from?: string; // YYYY-MM-DD in the shop's timezone
  to?: string;
  search?: string;
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function listInvoices(shopId: string, f: InvoiceFilters) {
  const params: unknown[] = [shopId];
  let where = `shop_id = $1`;
  if (f.status) {
    params.push(f.status);
    where += ` AND payment_status = $${params.length}`;
  }
  // compare calendar dates in the shop's timezone, so a 11:30 pm bill on the 26th stays on the 26th
  if (f.from) {
    params.push(config.timezone, f.from);
    where += ` AND (issued_at AT TIME ZONE $${params.length - 1})::date >= $${params.length}::date`;
  }
  if (f.to) {
    params.push(config.timezone, f.to);
    where += ` AND (issued_at AT TIME ZONE $${params.length - 1})::date <= $${params.length}::date`;
  }
  if (f.search) {
    params.push(`%${escapeLike(f.search)}%`);
    where += ` AND (invoice_no ILIKE $${params.length} OR customer_name ILIKE $${params.length})`;
  }

  const invoices = await pool.query<InvoiceRow>(
    `SELECT * FROM invoices WHERE ${where} ORDER BY issued_at DESC, invoice_no DESC LIMIT 500`,
    params
  );
  if (invoices.rows.length === 0) return [];

  const items = await pool.query<InvoiceItemRow>(
    `SELECT * FROM invoice_items WHERE invoice_id = ANY($1::uuid[]) ORDER BY invoice_id, position`,
    [invoices.rows.map((i) => i.id)]
  );
  const grouped = new Map<string, InvoiceItemRow[]>();
  for (const it of items.rows) {
    const list = grouped.get(it.invoice_id);
    if (list) list.push(it);
    else grouped.set(it.invoice_id, [it]);
  }
  return invoices.rows.map((r) => toInvoice(r, grouped.get(r.id) ?? []));
}

export async function setInvoiceStatus(
  shopId: string,
  id: string,
  status: "paid" | "unpaid",
  method?: "cash" | "upi"
) {
  const { rowCount } = await pool.query(
    `UPDATE invoices
        SET payment_status = $3::text,
            paid_at = CASE WHEN $3::text = 'paid' THEN COALESCE(paid_at, now()) ELSE NULL END,
            payment_method = COALESCE(
              $4::text,
              CASE WHEN $3::text = 'paid' AND (payment_method IS NULL OR payment_method = 'credit') THEN 'upi'
                   ELSE payment_method END)
      WHERE id = $1 AND shop_id = $2`,
    [id, shopId, status, method ?? null]
  );
  if (!rowCount) throw new ApiError(404, "Invoice not found");
  return (await loadInvoice(pool, shopId, id))!;
}
