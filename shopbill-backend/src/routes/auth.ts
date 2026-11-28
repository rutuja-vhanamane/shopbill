import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { pool, withTransaction } from "../db.js";
import { config } from "../config.js";
import { ApiError, parse, wrap } from "../errors.js";
import { requireAuth, signToken } from "../middleware/auth.js";
import { PHONE_REGEX } from "../lib/constants.js";

export const authRouter = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
  // bcrypt only uses the first 72 bytes, so longer passwords are rejected instead of silently truncated
  password: z.string().min(8, "Use at least 8 characters").max(72, "Password is too long"),
  shopName: z.string().trim().min(2, "Enter your shop name").max(120),
  phone: z.string().regex(PHONE_REGEX, "Enter a valid 10-digit mobile number"),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(1, "Enter your password").max(72),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password").max(72),
  newPassword: z.string().min(8, "Use at least 8 characters").max(72, "Password is too long"),
});

// Compared against when the email does not exist, so response time does not reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", config.bcryptRounds);

authRouter.post(
  "/register",
  wrap(async (req, res) => {
    const body = parse(registerSchema, req.body);
    const hash = await bcrypt.hash(body.password, config.bcryptRounds);

    try {
      const { user, shopId } = await withTransaction(async (c) => {
        const shop = await c.query<{ id: string }>(
          `INSERT INTO shops (name, phone) VALUES ($1, $2) RETURNING id`,
          [body.shopName, body.phone]
        );
        const shopId = shop.rows[0]!.id;
        const u = await c.query<{ id: string; name: string; email: string }>(
          `INSERT INTO users (shop_id, name, email, password_hash) VALUES ($1, $2, $3, $4) RETURNING id, name, email`,
          [shopId, body.name, body.email, hash]
        );
        return { user: u.rows[0]!, shopId };
      });
      res.status(201).json({ token: signToken(user.id, shopId), user });
    } catch (e) {
      if ((e as { code?: string }).code === "23505") throw new ApiError(409, "An account with this email already exists");
      throw e;
    }
  })
);

authRouter.post(
  "/login",
  wrap(async (req, res) => {
    const body = parse(loginSchema, req.body);
    const { rows } = await pool.query<{ id: string; name: string; email: string; password_hash: string; shop_id: string }>(
      `SELECT id, name, email, password_hash, shop_id FROM users WHERE lower(email) = $1`,
      [body.email]
    );
    const u = rows[0];
    const ok = await bcrypt.compare(body.password, u?.password_hash ?? DUMMY_HASH);
    if (!u || !ok) throw new ApiError(401, "Invalid email or password");
    res.json({ token: signToken(u.id, u.shop_id), user: { id: u.id, name: u.name, email: u.email } });
  })
);

authRouter.get(
  "/me",
  requireAuth,
  wrap(async (req, res) => {
    const { rows } = await pool.query(`SELECT id, name, email FROM users WHERE id = $1`, [req.auth!.userId]);
    if (!rows[0]) throw new ApiError(401, "Unauthorized");
    res.json(rows[0]);
  })
);

authRouter.post(
  "/change-password",
  requireAuth,
  wrap(async (req, res) => {
    const body = parse(changePasswordSchema, req.body);
    const { rows } = await pool.query<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id = $1`, [
      req.auth!.userId,
    ]);
    if (!rows[0]) throw new ApiError(401, "Unauthorized");
    if (!(await bcrypt.compare(body.currentPassword, rows[0].password_hash))) {
      throw new ApiError(400, "Current password is incorrect");
    }
    const hash = await bcrypt.hash(body.newPassword, config.bcryptRounds);
    await pool.query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [hash, req.auth!.userId]);
    res.status(204).end();
  })
);
