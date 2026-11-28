# ShopBill API

REST API for ShopBill, an inventory and GST billing app for Indian kirana and small shops.
Built with **Node.js, Express, TypeScript and PostgreSQL**. Pairs with the ShopBill React frontend.

## Features

- Sign up / log in (bcrypt + JWT), one owner per shop, strict per-shop data isolation
- Products with HSN code, GST rate, stock, unit and minimum-stock level
- GST billing computed **on the server**: CGST + SGST for same-state sales, IGST for other states, proportional discount, rupee round-off
- Atomic stock deduction and gap-free invoice numbers (INV-0001, INV-0002, ...) per shop
- GST invoice **PDF** with amount in words and a scannable **UPI QR** on unpaid bills
- Customers with outstanding balance, dashboard (sales, top items, low-stock alerts)

## Quick start

You need Node 20+ and PostgreSQL 14+.

```bash
# 1. create a database
createdb shopbill            # or: psql -c "CREATE DATABASE shopbill;"

# 2. configure
cp .env.example .env         # edit DATABASE_URL and JWT_SECRET

# 3. install, create tables, add demo data, run
npm install
npm run migrate
npm run seed                 # optional: demo shop, login demo@shopbill.in / demo1234
npm run dev                  # http://localhost:5000/api
```

Then, in the frontend, set `VITE_USE_MOCK=false` and `VITE_API_URL=http://localhost:5000/api`.

| Command | What it does |
|---|---|
| `npm run dev` | Start with auto-reload |
| `npm run build && npm start` | Compile to `dist/` and run (this is what you deploy) |
| `npm run migrate` | Apply pending SQL files from `migrations/` (also runs on server start) |
| `npm run seed` | Create the demo shop and a week of invoices |
| `npm test` | Run the test suite against the **separate** `shopbill_test` database |

### Running the tests

Tests use their own database so they can never touch your real data (they refuse to run unless the
database name ends in `_test`):

```bash
createdb shopbill_test
npm test
```

Override with `TEST_DATABASE_URL` if your Postgres is elsewhere.

## API

All routes are under `/api`. Everything except `/auth/register`, `/auth/login` and `/health` needs
`Authorization: Bearer <token>`. Errors are JSON: `{ "message": "..." }`.

| Method | Endpoint | Notes |
|---|---|---|
| POST | `/auth/register` | `{ name, email, password, shopName, phone }` -> `{ token, user }` |
| POST | `/auth/login` | `{ email, password }` -> `{ token, user }` |
| GET | `/auth/me` | |
| POST | `/auth/change-password` | `{ currentPassword, newPassword }` |
| GET / PUT | `/shop` | PUT completes onboarding (state is required to bill) |
| GET | `/products?search=&lowStock=true` | |
| POST / PUT / DELETE | `/products`, `/products/:id` | DELETE is a soft delete |
| GET / POST | `/customers` | GET includes `totalBilled` and `outstanding` |
| GET | `/invoices?status=&from=&to=&search=` | dates are `YYYY-MM-DD` in the shop timezone |
| POST | `/invoices` | `{ customerId, items: [{ productId, quantity }], discount, paymentStatus, paymentMethod }` |
| GET | `/invoices/:id` | |
| PATCH | `/invoices/:id/status` | `{ status: "paid" \| "unpaid", paymentMethod? }` |
| GET | `/invoices/:id/pdf` | `application/pdf` |
| GET | `/dashboard/summary` | |
| GET | `/health` | database connectivity check |

## Design decisions (good interview talking points)

**The server never trusts the client's money.** `POST /invoices` only reads `productId` and `quantity`.
Prices and GST rates are re-read from the database, and all tax maths is recomputed in `src/lib/gst.ts`.
A tampered request that claims an item costs Rs 1 is ignored (there is a test for exactly this).

**One transaction per bill** (`src/services/invoiceService.ts`). Saving the invoice, its items, the new
invoice number and the stock deduction either all happen or none do. If the third item is out of stock,
the first two are not deducted and no invoice number is burned.

**No overselling under load.** The transaction locks the product rows with `SELECT ... FOR UPDATE`
(in a fixed id order so two bills can never deadlock). When 12 people bill the last 5 packets at the same
time, exactly 5 succeed. A database `CHECK (stock >= 0)` is a second safety net behind it.
I verified the lock matters: removing it makes the concurrency test fail.

**Gap-free numbering per shop.** The invoice counter lives on the shop row and is incremented inside
the bill transaction, so numbers are unique and sequential even with simultaneous bills, and each shop starts at 1.

**Multi-tenancy.** Every query filters on the `shop_id` from the verified token, so one shop can never read
or change another's products, customers or invoices. A dedicated test attacks every endpoint across two shops.

**Invoices are immutable records.** Customer details and each line's name, HSN, price and GST rate are
copied onto the invoice. Editing or deleting a product later never changes an old bill. Products are soft-deleted.

**Money is `numeric(12,2)`, never float columns.** Dates are compared in the shop's timezone
(`APP_TIMEZONE`, default `Asia/Kolkata`), so a bill at 12:30 am IST on the 27th shows up on the 27th.

**Security basics:** bcrypt password hashing, JWT with algorithm pinned to HS256, rate-limited login and
register, `helmet` headers, CORS allow-list, request size limit, zod validation on every input,
parameterised SQL only (LIKE wildcards escaped), no internal error details leaked, and login does not reveal
whether an email exists.

## GST rules implemented

- Prices are entered excluding GST.
- A bill-level discount is spread across items in proportion to value, and tax is charged on the discounted value.
- Customer in the **same state** as the shop: tax is split equally into **CGST + SGST**.
- Customer in **another state**: the full tax is **IGST**.
- The grand total is rounded to the nearest rupee; the difference is shown as **round-off**.

## Database

Schema is in `migrations/001_init.sql`: `shops`, `users`, `products`, `customers`, `invoices`, `invoice_items`.
Add future changes as new numbered files (`002_...sql`); they are applied once, in order, under an advisory
lock so two server instances starting together cannot collide.

## Deploying

Works on Render, Railway, Fly.io or any Node host with a managed PostgreSQL (Neon, Supabase, Render Postgres).

- Build command: `npm install && npm run build`
- Start command: `npm start` (runs pending migrations, then listens on `PORT`)
- Environment variables: `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET` (32+ random characters, the server
  refuses to start without it), `CORS_ORIGIN` (your frontend URL, e.g. `https://shopbill.vercel.app`)
- Some hosts need `?sslmode=require` on `DATABASE_URL`.
- Keep `assets/fonts/` in the deployed folder: the invoice PDF needs it for the rupee sign.

Generate a secret with: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

## Known limits and next steps

- A UPI QR cannot confirm payment, so the owner taps "Mark as paid". Razorpay or a UPI gateway webhook would automate it.
- No invoice cancellation or credit notes yet (cancelling should restore stock inside a transaction).
- No stock-movement history (restocks are edits to the stock number).
- Lists return up to 500 invoices / 1000 products without pagination.
- Tokens last 7 days with no refresh or revocation.

## Licences

Invoice PDFs embed Noto Sans, licensed under the SIL Open Font License (`assets/fonts/OFL.txt`).
