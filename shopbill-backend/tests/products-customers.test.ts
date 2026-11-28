import { describe, expect, it } from "vitest";
import { http, makeCustomer, makeProduct, onboardedAccount, productBody } from "./helpers.js";

describe("products", () => {
  it("creates, lists, updates and soft-deletes", async () => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc, { name: "Tata Salt 1kg", hsn: "2501", price: 25, gstRate: 0, stock: 80 });
    expect(p).toMatchObject({ name: "Tata Salt 1kg", price: 25, gstRate: 0, stock: 80, unit: "packet", minStock: 5 });

    const list = await http().get("/api/products").set(acc.auth);
    expect(list.body).toHaveLength(1);

    const upd = await http().put(`/api/products/${p.id}`).set(acc.auth).send(productBody({ name: "Tata Salt 1kg", price: 27, stock: 70 }));
    expect(upd.status).toBe(200);
    expect(upd.body).toMatchObject({ price: 27, stock: 70 });

    const del = await http().delete(`/api/products/${p.id}`).set(acc.auth);
    expect(del.status).toBe(204);
    expect((await http().get("/api/products").set(acc.auth)).body).toHaveLength(0);
    expect((await http().delete(`/api/products/${p.id}`).set(acc.auth)).status).toBe(404); // already gone
  });

  it.each([
    ["zero price", { price: 0 }],
    ["negative stock", { stock: -1 }],
    ["GST rate 15", { gstRate: 15 }],
    ["unknown unit", { unit: "box" }],
    ["bad HSN", { hsn: "12" }],
    ["3-decimal price", { price: 10.999 }],
    ["string price", { price: "100" }],
    ["short name", { name: "x" }],
  ])("rejects %s with 400", async (_n, bad) => {
    const acc = await onboardedAccount();
    const res = await http().post("/api/products").set(acc.auth).send(productBody(bad));
    expect(res.status).toBe(400);
  });

  it("searches by name or HSN, treating % and _ literally", async () => {
    const acc = await onboardedAccount();
    await makeProduct(acc, { name: "Maggi Noodles", hsn: "1902" });
    await makeProduct(acc, { name: "100% Juice", hsn: "2009" });
    await makeProduct(acc, { name: "Parle-G", hsn: "1905" });

    const byName = await http().get("/api/products").query({ search: "maggi" }).set(acc.auth);
    expect(byName.body.map((p: { name: string }) => p.name)).toEqual(["Maggi Noodles"]);

    const byHsn = await http().get("/api/products").query({ search: "1905" }).set(acc.auth);
    expect(byHsn.body.map((p: { name: string }) => p.name)).toEqual(["Parle-G"]);

    // a bare "%" must not match everything
    const pct = await http().get("/api/products").query({ search: "%" }).set(acc.auth);
    expect(pct.body.map((p: { name: string }) => p.name)).toEqual(["100% Juice"]);
    const us = await http().get("/api/products").query({ search: "_" }).set(acc.auth);
    expect(us.body).toHaveLength(0);
  });

  it("filters low stock (stock <= minStock, including out of stock)", async () => {
    const acc = await onboardedAccount();
    await makeProduct(acc, { name: "Plenty", stock: 100, minStock: 10 });
    await makeProduct(acc, { name: "At minimum", stock: 10, minStock: 10 });
    await makeProduct(acc, { name: "Empty", stock: 0, minStock: 10 });

    const low = await http().get("/api/products").query({ lowStock: "true" }).set(acc.auth);
    expect(low.body.map((p: { name: string }) => p.name).sort()).toEqual(["At minimum", "Empty"]);
  });

  it("rejects a malformed id with 400 and an unknown id with 404", async () => {
    const acc = await onboardedAccount();
    expect((await http().put("/api/products/not-a-uuid").set(acc.auth).send(productBody())).status).toBe(400);
    expect((await http().put("/api/products/00000000-0000-4000-8000-000000000000").set(acc.auth).send(productBody())).status).toBe(404);
  });

  it("supports fractional stock for loose items (kg)", async () => {
    const acc = await onboardedAccount();
    const p = await makeProduct(acc, { name: "Sugar (loose)", unit: "kg", stock: 12.5, minStock: 2.5 });
    expect(p.stock).toBe(12.5);
  });
});

describe("customers", () => {
  it("creates and lists customers, with empty totals at first", async () => {
    const acc = await onboardedAccount();
    const c = await makeCustomer(acc, { name: "Ramesh Traders", state: "Maharashtra", gstin: "27ABCDE1234F1Z5" });
    expect(c).toMatchObject({ name: "Ramesh Traders", state: "Maharashtra" });

    const list = await http().get("/api/customers").set(acc.auth);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({ totalBilled: 0, outstanding: 0, gstin: "27ABCDE1234F1Z5" });
  });

  it.each([
    ["bad state", { state: "Atlantis" }],
    ["bad phone", { phone: "123" }],
    ["bad gstin", { gstin: "XYZ" }],
    ["short name", { name: "A" }],
  ])("rejects %s with 400", async (_n, bad) => {
    const acc = await onboardedAccount();
    const res = await http().post("/api/customers").set(acc.auth).send({ name: "Valid Name", phone: "9879012345", state: "Gujarat", ...bad });
    expect(res.status).toBe(400);
  });

  it("accepts a customer with only name and state", async () => {
    const acc = await onboardedAccount();
    const res = await http().post("/api/customers").set(acc.auth).send({ name: "Walk-in Regular", state: "Goa" });
    expect(res.status).toBe(201);
  });
});
