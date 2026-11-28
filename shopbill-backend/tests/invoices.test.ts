import { describe, expect, it } from "vitest";
import { pool } from "../src/db.js";
import { createInvoice } from "../src/services/invoiceService.js";
import { billBody, http, makeCustomer, makeProduct, onboardedAccount, signup, type Account } from "./helpers.js";

const shopIdOf = async (acc: Account) =>
  (await pool.query<{ shop_id: string }>(`SELECT shop_id FROM users WHERE lower(email) = $1`, [acc.email.toLowerCase()])).rows[0]!.shop_id;

const stockOf = async (acc: Account, id: string) =>
  (await http().get("/api/products").set(acc.auth)).body.find((p: { id: string }) => p.id === id).stock as number;

const post = (acc: Account, body: unknown) => http().post("/api/invoices").set(acc.auth).send(body as object);

const binary = (res: import("superagent").Response, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on("data", (c: Buffer) => chunks.push(c));
  res.on("end", () => cb(null, Buffer.concat(chunks)));
};

describe("creating invoices", () => {
  it("computes GST on the server, reduces stock and numbers the invoice", async () => {
    const acc = await onboardedAccount("Maharashtra");
    const p = await makeProduct(acc, { price: 100, gstRate: 18, stock: 50 });

    const res = await post(acc, billBody([{ productId: p.id, quantity: 2 }]));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      invoiceNo: "INV-0001",
      customerName: "Walk-in customer",
      grossAmount: 200,
      taxable: 200,
      cgst: 18,
      sgst: 18,
      igst: 0,
      roundOff: 0,
      total: 236,
      isInterState: false,
      paymentStatus: "paid",
      paymentMethod: "cash",
    });
    expect(res.body.items[0]).toMatchObject({ name: "Test Biscuit", quantity: 2, price: 100, gstRate: 18, taxable: 200, total: 236 });
    expect(await stockOf(acc, p.id)).toBe(48);

    const second = await post(acc, billBody([{ productId: p.id, quantity: 1 }]));
    expect(second.body.invoiceNo).toBe("INV-0002");
  });

  it("IGNORES prices and GST rates sent by the client (tamper-proof)", async () => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc, { price: 100, gstRate: 18, stock: 10 });

    const res = await post(acc, {
      ...billBody([]),
      items: [{ productId: p.id, quantity: 1, price: 1, gstRate: 0 }], // attacker claims it costs Rs 1, tax free
    });
    expect(res.status).toBe(201);
    expect(res.body.items[0]).toMatchObject({ price: 100, gstRate: 18 });
    expect(res.body.total).toBe(118);
  });

  it("charges IGST for a customer in another state and CGST+SGST for the same state", async () => {
    const acc = await onboardedAccount("Maharashtra");
    const p = await makeProduct(acc, { price: 100, gstRate: 18 });
    const gujarat = await makeCustomer(acc, { name: "Gujarat Foods", state: "Gujarat" });
    const local = await makeCustomer(acc, { name: "Pune Local", state: "Maharashtra" });

    const inter = await post(acc, billBody([{ productId: p.id, quantity: 1 }], { customerId: gujarat.id }));
    expect(inter.body).toMatchObject({ isInterState: true, igst: 18, cgst: 0, sgst: 0, customerName: "Gujarat Foods", customerState: "Gujarat" });

    const intra = await post(acc, billBody([{ productId: p.id, quantity: 1 }], { customerId: local.id }));
    expect(intra.body).toMatchObject({ isInterState: false, igst: 0, cgst: 9, sgst: 9 });
  });

  it("applies a discount before tax and rounds the total", async () => {
    const acc = await onboardedAccount();
    const a = await makeProduct(acc, { name: "Item A", price: 100, gstRate: 5 });
    const b = await makeProduct(acc, { name: "Item B", price: 300, gstRate: 18 });
    const res = await post(acc, billBody([{ productId: a.id, quantity: 1 }, { productId: b.id, quantity: 1 }], { discount: 40 }));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ grossAmount: 400, discount: 40, taxable: 360, total: 413, roundOff: -0.1 });
  });

  it("merges repeated lines for the same product and checks the combined quantity against stock", async () => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc, { stock: 5 });
    const merged = await post(acc, billBody([{ productId: p.id, quantity: 2 }, { productId: p.id, quantity: 2 }]));
    expect(merged.status).toBe(201);
    expect(merged.body.items).toHaveLength(1);
    expect(merged.body.items[0].quantity).toBe(4);

    // 1 unit left. Two lines of 1 each look fine individually, but together they ask for 2.
    const tooMuch = await post(acc, billBody([{ productId: p.id, quantity: 1 }, { productId: p.id, quantity: 1 }]));
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.message).toBe("Only 1 packet of Test Biscuit in stock");
    expect(await stockOf(acc, p.id)).toBe(1);
  });

  it("rejects selling more than the stock, with a clear message", async () => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc, { name: "Maggi", stock: 3 });
    const res = await post(acc, billBody([{ productId: p.id, quantity: 4 }]));
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Only 3 packet of Maggi in stock");
    expect(await stockOf(acc, p.id)).toBe(3);
  });

  it("rolls EVERYTHING back if one line fails: no stock lost, no invoice number consumed", async () => {
    const acc = await onboardedAccount();
    const ok = await makeProduct(acc, { name: "Fine item", stock: 10 });
    const scarce = await makeProduct(acc, { name: "Scarce item", stock: 1 });

    const failed = await post(acc, billBody([{ productId: ok.id, quantity: 5 }, { productId: scarce.id, quantity: 2 }]));
    expect(failed.status).toBe(400);
    expect(await stockOf(acc, ok.id)).toBe(10); // first line was NOT deducted
    expect((await http().get("/api/invoices").set(acc.auth)).body).toHaveLength(0);

    const next = await post(acc, billBody([{ productId: ok.id, quantity: 1 }]));
    expect(next.body.invoiceNo).toBe("INV-0001"); // numbering has no gap
  });

  it("requires whole numbers for pcs/packet but allows decimals for kg/litre", async () => {
    const acc = await onboardedAccount();
    const packet = await makeProduct(acc, { unit: "packet", stock: 10 });
    const kg = await makeProduct(acc, { name: "Sugar", unit: "kg", stock: 10, price: 44, gstRate: 5 });

    const bad = await post(acc, billBody([{ productId: packet.id, quantity: 1.5 }]));
    expect(bad.status).toBe(400);
    expect(bad.body.message).toMatch(/whole number/i);

    const good = await post(acc, billBody([{ productId: kg.id, quantity: 1.5 }]));
    expect(good.status).toBe(201);
    expect(await stockOf(acc, kg.id)).toBe(8.5);
  });

  it.each([
    ["empty items", { items: [] }],
    ["zero quantity", { items: [{ productId: "00000000-0000-4000-8000-000000000000", quantity: 0 }] }],
    ["negative quantity", { items: [{ productId: "00000000-0000-4000-8000-000000000000", quantity: -2 }] }],
    ["invalid product id", { items: [{ productId: "abc", quantity: 1 }] }],
    ["negative discount", { discount: -5 }],
    ["paid on credit", { paymentStatus: "paid", paymentMethod: "credit" }],
    ["unknown payment method", { paymentMethod: "bitcoin" }],
    ["4-decimal quantity", { items: [{ productId: "00000000-0000-4000-8000-000000000000", quantity: 1.0001 }] }],
  ])("validates the request: %s -> 400", async (_n, bad) => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc);
    const res = await post(acc, { ...billBody([{ productId: p.id, quantity: 1 }]), ...bad });
    expect(res.status).toBe(400);
  });

  it("rejects a discount larger than the bill", async () => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc, { price: 100 });
    const res = await post(acc, billBody([{ productId: p.id, quantity: 1 }], { discount: 500 }));
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/discount/i);
  });

  it("refuses to bill before the shop profile (state) is completed", async () => {
    const acc = await signup(); // not onboarded: no state
    const p = await makeProduct(acc);
    const res = await post(acc, billBody([{ productId: p.id, quantity: 1 }]));
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/shop profile/i);
    expect(await stockOf(acc, p.id)).toBe(50);
  });

  it("cannot bill a deleted product, but old invoices that used it still load", async () => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc, { name: "Soon gone" });
    const inv = await post(acc, billBody([{ productId: p.id, quantity: 1 }]));
    await http().delete(`/api/products/${p.id}`).set(acc.auth);

    const again = await post(acc, billBody([{ productId: p.id, quantity: 1 }]));
    expect(again.status).toBe(400);

    const old = await http().get(`/api/invoices/${inv.body.id}`).set(acc.auth);
    expect(old.status).toBe(200);
    expect(old.body.items[0].name).toBe("Soon gone");
  });

  it("keeps old invoices unchanged when a product's price or name is edited later", async () => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc, { name: "Old name", price: 100, gstRate: 18 });
    const inv = await post(acc, billBody([{ productId: p.id, quantity: 1 }]));
    await http().put(`/api/products/${p.id}`).set(acc.auth).send({ name: "New name", hsn: "1905", price: 500, gstRate: 28, stock: 40, unit: "packet", minStock: 5 });

    const after = await http().get(`/api/invoices/${inv.body.id}`).set(acc.auth);
    expect(after.body.items[0]).toMatchObject({ name: "Old name", price: 100, gstRate: 18 });
    expect(after.body.total).toBe(118);
  });
});

describe("concurrency", () => {
  it("never oversells: 12 simultaneous bills for 5 units -> exactly 5 succeed, stock ends at 0", async () => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc, { name: "Last packets", stock: 5, price: 10, gstRate: 0 });

    const results = await Promise.all(Array.from({ length: 12 }, () => post(acc, billBody([{ productId: p.id, quantity: 1 }]))));
    const ok = results.filter((r) => r.status === 201);
    const failed = results.filter((r) => r.status === 400);

    expect(ok).toHaveLength(5);
    expect(failed).toHaveLength(7);
    expect(failed[0]!.body.message).toMatch(/Only 0 packet of Last packets in stock/);
    expect(await stockOf(acc, p.id)).toBe(0);

    // invoice numbers are unique and gap-free even under contention
    const numbers = ok.map((r) => r.body.invoiceNo).sort();
    expect(numbers).toEqual(["INV-0001", "INV-0002", "INV-0003", "INV-0004", "INV-0005"]);
  });

  it("does not deadlock when bills list the same products in opposite order", async () => {
    const acc = await onboardedAccount();
    const a = await makeProduct(acc, { name: "Product A", stock: 100 });
    const b = await makeProduct(acc, { name: "Product B", stock: 100 });

    const reqs = Array.from({ length: 16 }, (_, i) =>
      post(acc, billBody(i % 2 ? [{ productId: a.id, quantity: 1 }, { productId: b.id, quantity: 1 }] : [{ productId: b.id, quantity: 1 }, { productId: a.id, quantity: 1 }]))
    );
    const results = await Promise.all(reqs);
    expect(results.map((r) => r.status)).toEqual(Array(16).fill(201));
    expect(await stockOf(acc, a.id)).toBe(84);
    expect(await stockOf(acc, b.id)).toBe(84);
    expect(new Set(results.map((r) => r.body.invoiceNo)).size).toBe(16);
  });
});

describe("payment status and customers", () => {
  it("tracks outstanding balance per customer and clears it when marked paid", async () => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc, { price: 100, gstRate: 18 });
    const c = await makeCustomer(acc, { name: "Ramesh", state: "Maharashtra" });

    const unpaid = await post(acc, billBody([{ productId: p.id, quantity: 1 }], { customerId: c.id, paymentStatus: "unpaid", paymentMethod: "credit" }));
    await post(acc, billBody([{ productId: p.id, quantity: 2 }], { customerId: c.id }));

    let row = (await http().get("/api/customers").set(acc.auth)).body[0];
    expect(row).toMatchObject({ totalBilled: 118 + 236, outstanding: 118 });

    const paid = await http().patch(`/api/invoices/${unpaid.body.id}/status`).set(acc.auth).send({ status: "paid" });
    expect(paid.status).toBe(200);
    expect(paid.body).toMatchObject({ paymentStatus: "paid", paymentMethod: "upi" }); // credit -> upi by default

    row = (await http().get("/api/customers").set(acc.auth)).body[0];
    expect(row).toMatchObject({ totalBilled: 354, outstanding: 0 });
  });

  it("lets the owner record cash when marking paid, and revert to unpaid", async () => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc);
    const inv = await post(acc, billBody([{ productId: p.id, quantity: 1 }], { paymentStatus: "unpaid", paymentMethod: "upi" }));
    const paid = await http().patch(`/api/invoices/${inv.body.id}/status`).set(acc.auth).send({ status: "paid", paymentMethod: "cash" });
    expect(paid.body).toMatchObject({ paymentStatus: "paid", paymentMethod: "cash" });
    const back = await http().patch(`/api/invoices/${inv.body.id}/status`).set(acc.auth).send({ status: "unpaid" });
    expect(back.body.paymentStatus).toBe("unpaid");
  });

  it("rejects an invalid status", async () => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc);
    const inv = await post(acc, billBody([{ productId: p.id, quantity: 1 }]));
    expect((await http().patch(`/api/invoices/${inv.body.id}/status`).set(acc.auth).send({ status: "refunded" })).status).toBe(400);
  });
});

describe("listing and filtering invoices", () => {
  it("filters by status and by invoice number / customer name", async () => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc, { stock: 100 });
    const c = await makeCustomer(acc, { name: "Sunita Sharma", state: "Maharashtra" });
    await post(acc, billBody([{ productId: p.id, quantity: 1 }]));
    await post(acc, billBody([{ productId: p.id, quantity: 1 }], { customerId: c.id, paymentStatus: "unpaid", paymentMethod: "credit" }));

    const all = await http().get("/api/invoices").set(acc.auth);
    expect(all.body).toHaveLength(2);
    expect(all.body[0].invoiceNo).toBe("INV-0002"); // newest first
    expect(all.body[0].items).toHaveLength(1); // list includes line items (same shape as detail)

    expect((await http().get("/api/invoices").query({ status: "unpaid" }).set(acc.auth)).body).toHaveLength(1);
    expect((await http().get("/api/invoices").query({ status: "paid" }).set(acc.auth)).body).toHaveLength(1);
    expect((await http().get("/api/invoices").query({ search: "sunita" }).set(acc.auth)).body).toHaveLength(1);
    expect((await http().get("/api/invoices").query({ search: "INV-0001" }).set(acc.auth)).body).toHaveLength(1);
    expect((await http().get("/api/invoices").query({ search: "zzz" }).set(acc.auth)).body).toHaveLength(0);
  });

  it("date filters use the shop's timezone (IST), not UTC", async () => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc, { stock: 100 });
    const shopId = await shopIdOf(acc);
    // 19:00 UTC on 26 Nov = 00:30 IST on 27 Nov
    await createInvoice(shopId, { customerId: null, items: [{ productId: p.id, quantity: 1 }], discount: 0, paymentStatus: "paid", paymentMethod: "cash" }, { issuedAt: new Date("2026-11-26T19:00:00Z") });

    const on27 = await http().get("/api/invoices").query({ from: "2026-11-27", to: "2026-11-27" }).set(acc.auth);
    expect(on27.body).toHaveLength(1);
    const on26 = await http().get("/api/invoices").query({ from: "2026-11-26", to: "2026-11-26" }).set(acc.auth);
    expect(on26.body).toHaveLength(0);
  });

  it.each([
    ["impossible date", { from: "2026-02-31" }],
    ["wrong format", { from: "26/11/2026" }],
    ["bad status", { status: "maybe" }],
  ])("rejects %s with 400 (not a 500)", async (_n, q) => {
    const acc = await onboardedAccount();
    expect((await http().get("/api/invoices").query(q).set(acc.auth)).status).toBe(400);
  });
});

describe("tenant isolation (one shop must never see or touch another's data)", () => {
  it("blocks every cross-shop read and write", async () => {
    const a = await onboardedAccount();
    const b = await onboardedAccount();
    const product = await makeProduct(a, { name: "A's secret product" });
    const customer = await makeCustomer(a, { name: "A's customer" });
    const inv = await post(a, billBody([{ productId: product.id, quantity: 1 }], { customerId: customer.id }));
    expect(inv.status).toBe(201);

    // reads
    expect((await http().get(`/api/invoices/${inv.body.id}`).set(b.auth)).status).toBe(404);
    expect((await http().get(`/api/invoices/${inv.body.id}/pdf`).set(b.auth)).status).toBe(404);
    expect((await http().get("/api/invoices").set(b.auth)).body).toEqual([]);
    expect((await http().get("/api/products").set(b.auth)).body).toEqual([]);
    expect((await http().get("/api/customers").set(b.auth)).body).toEqual([]);

    // writes
    const edit = { name: "Hacked", hsn: "1905", price: 1, gstRate: 0, stock: 0, unit: "pcs", minStock: 0 };
    expect((await http().put(`/api/products/${product.id}`).set(b.auth).send(edit)).status).toBe(404);
    expect((await http().delete(`/api/products/${product.id}`).set(b.auth)).status).toBe(404);
    expect((await http().patch(`/api/invoices/${inv.body.id}/status`).set(b.auth).send({ status: "unpaid" })).status).toBe(404);

    // B cannot bill A's product or attach A's customer
    expect((await post(b, billBody([{ productId: product.id, quantity: 1 }]))).status).toBe(400);
    const ownProduct = await makeProduct(b);
    expect((await post(b, billBody([{ productId: ownProduct.id, quantity: 1 }], { customerId: customer.id }))).status).toBe(404);

    // A's data is untouched
    expect(await stockOf(a, product.id)).toBe(49);
    expect((await http().get(`/api/invoices/${inv.body.id}`).set(a.auth)).body.paymentStatus).toBe("paid");

    // invoice numbering is per shop: B's first invoice is INV-0001 too
    const bInv = await post(b, billBody([{ productId: ownProduct.id, quantity: 1 }]));
    expect(bInv.body.invoiceNo).toBe("INV-0001");
  });
});

describe("invoice PDF", () => {
  it("returns a real PDF for paid and unpaid invoices (unpaid carries a UPI QR)", async () => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc, { name: "Parle-G Biscuit 250g", price: 24, gstRate: 18, stock: 100 });
    const paid = await post(acc, billBody([{ productId: p.id, quantity: 3 }]));
    const unpaid = await post(acc, billBody([{ productId: p.id, quantity: 3 }], { paymentStatus: "unpaid", paymentMethod: "upi" }));

    const getPdf = (id: string) => http().get(`/api/invoices/${id}/pdf`).set(acc.auth).buffer(true).parse(binary);

    const r1 = await getPdf(paid.body.id);
    expect(r1.status).toBe(200);
    expect(r1.headers["content-type"]).toBe("application/pdf");
    expect(r1.headers["content-disposition"]).toContain("INV-0001.pdf");
    expect(Buffer.from(r1.body).subarray(0, 5).toString()).toBe("%PDF-");
    expect(Buffer.from(r1.body).length).toBeGreaterThan(5_000);

    const r2 = await getPdf(unpaid.body.id);
    expect(r2.status).toBe(200);
    expect(Buffer.from(r2.body).length).toBeGreaterThan(Buffer.from(r1.body).length); // QR image makes it larger
  });

  it("requires authentication and returns 404 for unknown invoices", async () => {
    const acc = await onboardedAccount();
    expect((await http().get("/api/invoices/00000000-0000-4000-8000-000000000000/pdf")).status).toBe(401);
    expect((await http().get("/api/invoices/00000000-0000-4000-8000-000000000000/pdf").set(acc.auth)).status).toBe(404);
  });
});

describe("dashboard", () => {
  it("is all zeros with a full 7-day series for a brand-new shop", async () => {
    const acc = await onboardedAccount();
    const res = await http().get("/api/dashboard/summary").set(acc.auth);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ todaySales: 0, monthSales: 0, unpaidAmount: 0, lowStockCount: 0, topItems: [], lowStockItems: [] });
    expect(res.body.salesLast7Days).toHaveLength(7);
    expect(res.body.salesLast7Days.every((d: { total: number }) => d.total === 0)).toBe(true);
  });

  it("summarises sales, unpaid amount, top items and low stock", async () => {
    const acc = await onboardedAccount();
    const a = await makeProduct(acc, { name: "Fast mover", price: 100, gstRate: 18, stock: 30, minStock: 5 });
    const b = await makeProduct(acc, { name: "Almost out", price: 50, gstRate: 0, stock: 6, minStock: 5 });
    await post(acc, billBody([{ productId: a.id, quantity: 5 }, { productId: b.id, quantity: 2 }])); // 590 + 100 = 690
    await post(acc, billBody([{ productId: a.id, quantity: 1 }], { paymentStatus: "unpaid", paymentMethod: "credit" })); // 118 unpaid

    const d = (await http().get("/api/dashboard/summary").set(acc.auth)).body;
    expect(d.todaySales).toBe(690 + 118);
    expect(d.monthSales).toBe(690 + 118);
    expect(d.unpaidAmount).toBe(118);
    expect(d.salesLast7Days).toHaveLength(7);
    expect(d.salesLast7Days[6].total).toBe(808);
    expect(d.topItems[0]).toEqual({ name: "Fast mover", qtySold: 6 });
    expect(d.lowStockCount).toBe(1);
    expect(d.lowStockItems[0]).toMatchObject({ name: "Almost out", stock: 4, minStock: 5 });
  });
});
