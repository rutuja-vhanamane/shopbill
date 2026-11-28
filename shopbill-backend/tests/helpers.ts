import request from "supertest";
import { createApp } from "../src/app.js";

export const app = createApp();
export const http = () => request(app);

let counter = 0;
const uniq = () => `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export interface Account {
  token: string;
  email: string;
  auth: { Authorization: string };
}

/** Registers a brand-new shop + owner (each test gets an isolated tenant). */
export async function signup(overrides: Record<string, unknown> = {}): Promise<Account> {
  const email = `owner-${uniq()}@test.in`;
  const res = await http()
    .post("/api/auth/register")
    .send({ name: "Test Owner", email, password: "password123", shopName: "Test Store", phone: "9876543210", ...overrides });
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.token, email, auth: { Authorization: `Bearer ${res.body.token}` } };
}

export const shopBody = (over: Record<string, unknown> = {}) => ({
  name: "Test Store",
  address: "12 Market Road, Pune 411001",
  state: "Maharashtra",
  gstin: "27AABCS1234A1Z5",
  upiId: "teststore@upi",
  phone: "9876543210",
  ...over,
});

/** Signs up and completes the shop profile (state is required before billing). */
export async function onboardedAccount(state = "Maharashtra"): Promise<Account> {
  const acc = await signup();
  const res = await http().put("/api/shop").set(acc.auth).send(shopBody({ state }));
  if (res.status !== 200) throw new Error(`onboard failed: ${JSON.stringify(res.body)}`);
  return acc;
}

export const productBody = (over: Record<string, unknown> = {}) => ({
  name: "Test Biscuit",
  hsn: "1905",
  price: 100,
  gstRate: 18,
  stock: 50,
  unit: "packet",
  minStock: 5,
  ...over,
});

export async function makeProduct(acc: Account, over: Record<string, unknown> = {}) {
  const res = await http().post("/api/products").set(acc.auth).send(productBody(over));
  if (res.status !== 201) throw new Error(`product failed: ${JSON.stringify(res.body)}`);
  return res.body as { id: string; name: string; price: number; gstRate: number; stock: number; unit: string; minStock: number };
}

export async function makeCustomer(acc: Account, over: Record<string, unknown> = {}) {
  const res = await http()
    .post("/api/customers")
    .set(acc.auth)
    .send({ name: "Gujarat Foods", phone: "9879012345", gstin: "", state: "Gujarat", ...over });
  if (res.status !== 201) throw new Error(`customer failed: ${JSON.stringify(res.body)}`);
  return res.body as { id: string; name: string; state: string };
}

export const billBody = (items: { productId: string; quantity: number }[], over: Record<string, unknown> = {}) => ({
  customerId: null,
  items,
  discount: 0,
  paymentStatus: "paid",
  paymentMethod: "cash",
  ...over,
});
