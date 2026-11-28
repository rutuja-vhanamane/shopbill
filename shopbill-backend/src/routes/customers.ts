import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { parse, wrap } from "../errors.js";
import { requireAuth } from "../middleware/auth.js";
import { GSTIN_REGEX, INDIAN_STATES, PHONE_REGEX } from "../lib/constants.js";
import { toCustomer, type CustomerRow } from "../lib/mappers.js";

export const customersRouter = Router();
customersRouter.use(requireAuth);

const customerSchema = z.object({
  name: z.string().trim().min(2, "Enter the customer name").max(120),
  phone: z
    .string()
    .trim()
    .refine((v) => v === "" || PHONE_REGEX.test(v), "Enter a valid 10-digit mobile number")
    .optional()
    .default(""),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === "" || GSTIN_REGEX.test(v), "Enter a valid 15-character GSTIN")
    .optional()
    .default(""),
  state: z.enum(INDIAN_STATES, { errorMap: () => ({ message: "Select a valid state" }) }),
});

customersRouter.get(
  "/",
  wrap(async (req, res) => {
    // totals are computed from invoices so they can never drift out of sync
    const { rows } = await pool.query<CustomerRow>(
      `SELECT c.id, c.name, c.phone, c.gstin, c.state,
              COALESCE(SUM(i.total), 0)                                           AS total_billed,
              COALESCE(SUM(i.total) FILTER (WHERE i.payment_status = 'unpaid'), 0) AS outstanding
         FROM customers c
    LEFT JOIN invoices i ON i.customer_id = c.id
        WHERE c.shop_id = $1
     GROUP BY c.id
     ORDER BY c.created_at DESC`,
      [req.auth!.shopId]
    );
    res.json(rows.map(toCustomer));
  })
);

customersRouter.post(
  "/",
  wrap(async (req, res) => {
    const b = parse(customerSchema, req.body);
    const { rows } = await pool.query<CustomerRow>(
      `INSERT INTO customers (shop_id, name, phone, gstin, state) VALUES ($1,$2,$3,$4,$5)
       RETURNING id, name, phone, gstin, state`,
      [req.auth!.shopId, b.name, b.phone, b.gstin, b.state]
    );
    res.status(201).json(toCustomer(rows[0]!));
  })
);
