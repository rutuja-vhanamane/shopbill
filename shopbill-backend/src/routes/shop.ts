import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { ApiError, parse, wrap } from "../errors.js";
import { requireAuth } from "../middleware/auth.js";
import { GSTIN_REGEX, INDIAN_STATES, PHONE_REGEX, UPI_REGEX } from "../lib/constants.js";
import { toShop, type ShopRow } from "../lib/mappers.js";

export const shopRouter = Router();
shopRouter.use(requireAuth);

const shopSchema = z.object({
  name: z.string().trim().min(2, "Shop name is required").max(120),
  address: z.string().trim().min(5, "Enter the shop address").max(300),
  state: z.enum(INDIAN_STATES, { errorMap: () => ({ message: "Select a valid state" }) }),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === "" || GSTIN_REGEX.test(v), "Enter a valid 15-character GSTIN")
    .default(""),
  upiId: z.string().trim().regex(UPI_REGEX, "Enter a valid UPI ID, e.g. shop@upi"),
  phone: z.string().regex(PHONE_REGEX, "Enter a valid 10-digit mobile number"),
});

shopRouter.get(
  "/",
  wrap(async (req, res) => {
    const { rows } = await pool.query<ShopRow>(`SELECT * FROM shops WHERE id = $1`, [req.auth!.shopId]);
    if (!rows[0]) throw new ApiError(404, "Shop not found");
    res.json(toShop(rows[0]));
  })
);

shopRouter.put(
  "/",
  wrap(async (req, res) => {
    const b = parse(shopSchema, req.body);
    const { rows } = await pool.query<ShopRow>(
      `UPDATE shops
          SET name = $2, address = $3, state = $4, gstin = $5, upi_id = $6, phone = $7, onboarded = true
        WHERE id = $1
    RETURNING *`,
      [req.auth!.shopId, b.name, b.address, b.state, b.gstin, b.upiId, b.phone]
    );
    if (!rows[0]) throw new ApiError(404, "Shop not found");
    res.json(toShop(rows[0]));
  })
);
