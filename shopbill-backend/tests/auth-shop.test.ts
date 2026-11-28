import { describe, expect, it } from "vitest";
import { http, shopBody, signup } from "./helpers.js";

describe("auth", () => {
  it("registers, then logs in with the same credentials", async () => {
    const acc = await signup({ password: "secret-pass-1" });
    const login = await http().post("/api/auth/login").send({ email: acc.email, password: "secret-pass-1" });
    expect(login.status).toBe(200);
    expect(login.body.token).toEqual(expect.any(String));
    expect(login.body.user).toMatchObject({ email: acc.email, name: "Test Owner" });
    expect(login.body.user.password_hash).toBeUndefined();
  });

  it("is case-insensitive on email and rejects duplicates with 409", async () => {
    const acc = await signup();
    const dup = await http()
      .post("/api/auth/register")
      .send({ name: "Other", email: acc.email.toUpperCase(), password: "password123", shopName: "Dup Shop", phone: "9876543210" });
    expect(dup.status).toBe(409);
    expect(dup.body.message).toMatch(/already exists/i);
  });

  it("rejects wrong password and unknown email with the same 401 message", async () => {
    const acc = await signup();
    const wrong = await http().post("/api/auth/login").send({ email: acc.email, password: "nope-nope-1" });
    const unknown = await http().post("/api/auth/login").send({ email: "nobody@test.in", password: "nope-nope-1" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.message).toBe(unknown.body.message);
  });

  it.each([
    ["short password", { password: "short" }],
    ["bad email", { email: "not-an-email" }],
    ["bad phone", { phone: "12345" }],
    ["missing shop name", { shopName: "" }],
    ["password over 72 chars", { password: "x".repeat(73) }],
  ])("validates registration: %s -> 400", async (_name, bad) => {
    const res = await http()
      .post("/api/auth/register")
      .send({ name: "Owner", email: `v-${Math.random()}@test.in`, password: "password123", shopName: "Shop", phone: "9876543210", ...bad });
    expect(res.status).toBe(400);
    expect(res.body.message).toEqual(expect.any(String));
  });

  it("protects routes: no token, garbage token and wrong-secret token all get 401", async () => {
    expect((await http().get("/api/auth/me")).status).toBe(401);
    expect((await http().get("/api/products").set("Authorization", "Bearer garbage")).status).toBe(401);
    const forged =
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIiwic2hvcElkIjoiMSJ9.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    expect((await http().get("/api/products").set("Authorization", `Bearer ${forged}`)).status).toBe(401);
  });

  it("returns the current user from /me", async () => {
    const acc = await signup();
    const me = await http().get("/api/auth/me").set(acc.auth);
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ email: acc.email, name: "Test Owner" });
  });

  it("changes password: old one stops working, new one works, wrong current is rejected", async () => {
    const acc = await signup({ password: "old-password-1" });
    const bad = await http().post("/api/auth/change-password").set(acc.auth).send({ currentPassword: "WRONG-one", newPassword: "new-password-1" });
    expect(bad.status).toBe(400);

    const ok = await http().post("/api/auth/change-password").set(acc.auth).send({ currentPassword: "old-password-1", newPassword: "new-password-1" });
    expect(ok.status).toBe(204);

    expect((await http().post("/api/auth/login").send({ email: acc.email, password: "old-password-1" })).status).toBe(401);
    expect((await http().post("/api/auth/login").send({ email: acc.email, password: "new-password-1" })).status).toBe(200);
  });
});

describe("shop profile", () => {
  it("starts not onboarded, and PUT /shop completes onboarding", async () => {
    const acc = await signup({ shopName: "Fresh Shop", phone: "9123456780" });
    const before = await http().get("/api/shop").set(acc.auth);
    expect(before.body).toMatchObject({ name: "Fresh Shop", phone: "9123456780", onboarded: false, state: "" });

    const put = await http().put("/api/shop").set(acc.auth).send(shopBody({ gstin: "27aabcs1234a1z5" }));
    expect(put.status).toBe(200);
    expect(put.body).toMatchObject({ onboarded: true, state: "Maharashtra", gstin: "27AABCS1234A1Z5", upiId: "teststore@upi" });
  });

  it.each([
    ["invalid GSTIN", { gstin: "NOT-A-GSTIN" }],
    ["invalid UPI id", { upiId: "no-at-sign" }],
    ["unknown state", { state: "Narnia" }],
    ["bad phone", { phone: "0000000000" }],
    ["short address", { address: "abc" }],
  ])("rejects %s with 400", async (_n, bad) => {
    const acc = await signup();
    const res = await http().put("/api/shop").set(acc.auth).send(shopBody(bad));
    expect(res.status).toBe(400);
  });

  it("allows an empty GSTIN (unregistered shop)", async () => {
    const acc = await signup();
    const res = await http().put("/api/shop").set(acc.auth).send(shopBody({ gstin: "" }));
    expect(res.status).toBe(200);
    expect(res.body.gstin).toBe("");
  });
});

describe("request hygiene", () => {
  it("returns 400 JSON for malformed JSON bodies", async () => {
    const res = await http().post("/api/auth/login").set("Content-Type", "application/json").send("{bad json");
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/invalid json/i);
  });

  it("returns 404 JSON for unknown routes", async () => {
    const res = await http().get("/api/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body.message).toEqual(expect.any(String));
  });

  it("health check reports ok when the database is reachable", async () => {
    const res = await http().get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });
});
