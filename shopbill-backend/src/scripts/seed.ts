import bcrypt from "bcryptjs";
import { pool, withTransaction } from "../db.js";
import { config } from "../config.js";
import { migrate } from "./migrate.js";
import { createInvoice } from "../services/invoiceService.js";

/**
 * Creates a demo shop with products, customers and a week of invoices so the dashboard has data.
 * Login: demo@shopbill.in / demo1234.   Safe to run twice (skips if the demo user exists).
 */
const EMAIL = "demo@shopbill.in";

// name, hsn, price, gst, final stock, unit, min stock
const PRODUCTS: [string, string, number, number, number, string, number][] = [
  ["Tata Salt 1kg", "2501", 25, 0, 80, "packet", 20],
  ["Aashirvaad Atta 5kg", "1101", 245, 0, 14, "packet", 10],
  ["Parle-G Biscuit 250g", "1905", 24, 18, 120, "packet", 30],
  ["Amul Butter 500g", "0405", 285, 12, 6, "packet", 10],
  ["Maggi Noodles 70g", "1902", 14, 12, 150, "packet", 40],
  ["Fortune Sunflower Oil 1L", "1512", 138, 5, 9, "litre", 12],
  ["Tata Tea Gold 500g", "0902", 270, 5, 22, "packet", 10],
  ["Surf Excel 1kg", "3402", 128, 18, 18, "packet", 8],
  ["Colgate Toothpaste 150g", "3306", 95, 18, 0, "pcs", 10],
  ["Sugar (loose)", "1701", 44, 5, 35, "kg", 15],
  ["Toor Dal (loose)", "0713", 150, 0, 3, "kg", 10],
  ["Coca-Cola 750ml", "2202", 40, 28, 48, "pcs", 24],
];

async function main() {
  await migrate(false);
  const existing = await pool.query(`SELECT 1 FROM users WHERE lower(email) = $1`, [EMAIL]);
  if (existing.rows.length) {
    console.log("Demo data already exists - nothing to do.");
    return;
  }

  const hash = await bcrypt.hash("demo1234", config.bcryptRounds);
  const { shopId, productIds, customerIds } = await withTransaction(async (c) => {
    const shop = await c.query<{ id: string }>(
      `INSERT INTO shops (name, address, state, gstin, upi_id, phone, onboarded)
       VALUES ('Sai Kirana & General Store', 'Shop 4, Market Road, Kothrud, Pune 411038', 'Maharashtra',
               '27AABCS1234A1Z5', 'saikirana@upi', '9876543210', true) RETURNING id`
    );
    const shopId = shop.rows[0]!.id;
    await c.query(`INSERT INTO users (shop_id, name, email, password_hash) VALUES ($1, 'Demo Owner', $2, $3)`, [shopId, EMAIL, hash]);

    const productIds: string[] = [];
    for (const [name, hsn, price, gst, , unit, min] of PRODUCTS) {
      // start with plenty of stock so the sample invoices go through; real stock levels are set afterwards
      const r = await c.query<{ id: string }>(
        `INSERT INTO products (shop_id, name, hsn, price, gst_rate, stock, unit, min_stock)
         VALUES ($1,$2,$3,$4,$5,1000,$6,$7) RETURNING id`,
        [shopId, name, hsn, price, gst, unit, min]
      );
      productIds.push(r.rows[0]!.id);
    }

    const customerIds: string[] = [];
    for (const [name, phone, gstin, state] of [
      ["Ramesh Traders", "9822012345", "27ABCDE1234F1Z5", "Maharashtra"],
      ["Sunita Sharma", "9890123456", "", "Maharashtra"],
      ["Gujarat Foods Pvt Ltd", "9879012345", "24AAACG1234H1ZP", "Gujarat"],
    ] as const) {
      const r = await c.query<{ id: string }>(
        `INSERT INTO customers (shop_id, name, phone, gstin, state) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [shopId, name, phone, gstin, state]
      );
      customerIds.push(r.rows[0]!.id);
    }
    return { shopId, productIds, customerIds };
  });

  // deterministic pseudo-random so the demo looks the same every time
  let s = 7;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);

  let made = 0;
  for (let day = 6; day >= 0; day--) {
    const count = day === 0 ? 4 : 2 + Math.floor(rnd() * 3);
    for (let k = 0; k < count; k++) {
      const when = new Date(Date.now() - day * 86_400_000);
      when.setHours(9 + Math.floor(rnd() * 11), Math.floor(rnd() * 60), 0, 0);
      if (when.getTime() > Date.now()) when.setTime(Date.now() - 60_000 * (k + 1));

      const picked = new Set<number>();
      const n = 1 + Math.floor(rnd() * 4);
      while (picked.size < n) picked.add(Math.floor(rnd() * productIds.length));
      const items = [...picked].map((i) => ({ productId: productIds[i]!, quantity: 1 + Math.floor(rnd() * 4) }));
      const customerId = rnd() < 0.45 ? customerIds[Math.floor(rnd() * customerIds.length)]! : null;
      const unpaid = rnd() < 0.22;

      await createInvoice(
        shopId,
        {
          customerId,
          items,
          discount: 0,
          paymentStatus: unpaid ? "unpaid" : "paid",
          paymentMethod: unpaid ? "credit" : rnd() < 0.5 ? "cash" : "upi",
        },
        { issuedAt: when }
      );
      made++;
    }
  }

  // set the real stock levels (some deliberately low so the low-stock alerts have something to show)
  for (const [i, p] of PRODUCTS.entries()) {
    await pool.query(`UPDATE products SET stock = $2 WHERE id = $1`, [productIds[i], p[4]]);
  }

  console.log(`Seeded demo shop with ${PRODUCTS.length} products, 3 customers and ${made} invoices.`);
  console.log(`Login: ${EMAIL} / demo1234`);
}

main()
  .then(() => pool.end())
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
