# ShopBill - Inventory & GST Billing for Small Shops

A React frontend for kirana and small-shop owners in India: manage stock, create GST invoices,
collect payments through UPI QR codes, and get low-stock alerts.

**Stack:** React 18, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query,
react-hook-form + zod, Recharts, qrcode.react.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
```

It starts in **demo mode** (`VITE_USE_MOCK=true`) with built-in sample data, so it works with no backend.
Log in with `demo@shopbill.in` / `demo1234`.

## Connect to the ShopBill API (Node + PostgreSQL)

The matching backend is in the `shopbill-backend` project (see its README).

1. Start the backend (`npm run dev` there, it listens on port 5000).
2. In this project's `.env` set `VITE_USE_MOCK=false` and `VITE_API_URL=http://localhost:5000/api`, then restart `npm run dev`.
3. Log in with `demo@shopbill.in` / `demo1234` after running `npm run seed` in the backend.

The backend already implements every endpoint listed below, so no changes are needed. The full TypeScript contract is in `src/lib/apiContract.ts`
   and the HTTP client is `src/lib/api.ts`.

| Method | Endpoint | Notes |
|---|---|---|
| POST | `/auth/register`, `/auth/login` | returns `{ token, user }` |
| GET | `/auth/me` | |
| POST | `/auth/change-password` | `{ currentPassword, newPassword }` |
| GET / PUT | `/shop` | `{ name, address, state, gstin, upiId, phone, onboarded }` |
| GET | `/products?search=&lowStock=true` | |
| POST / PUT / DELETE | `/products`, `/products/:id` | |
| GET / POST | `/customers` | include `totalBilled` and `outstanding` |
| GET | `/invoices?status=&from=&to=&search=` | `from`/`to` as `YYYY-MM-DD` |
| POST | `/invoices` | body below |
| GET | `/invoices/:id` | |
| PATCH | `/invoices/:id/status` | `{ status: "paid" \| "unpaid" }` |
| GET | `/invoices/:id/pdf` | returns `application/pdf` |
| GET | `/dashboard/summary` | see `DashboardSummary` in `src/types.ts` |

`POST /invoices` body:

```json
{
  "customerId": "id or null for walk-in",
  "items": [{ "productId": "...", "quantity": 2, "price": 24, "gstRate": 18 }],
  "discount": 0,
  "paymentStatus": "paid",
  "paymentMethod": "cash"
}
```

**Important for the backend:** never trust prices, tax or totals sent by the client. Re-read each product
from the database, recompute GST on the server (same rules as `src/lib/gst.ts`), and save the invoice and the
stock deduction in a **single database transaction** so stock can never go out of sync. Use
`SELECT ... FOR UPDATE` on the product rows to avoid two bills selling the same last item.

## GST logic (`src/lib/gst.ts`)

- Prices are entered excluding GST.
- A bill-level discount is spread across items in proportion to their value, and tax is charged on the discounted value.
- Customer in the **same state** as the shop: tax is split equally into **CGST + SGST**.
- Customer in **another state**: the full tax is **IGST**.
- The grand total is rounded to the nearest rupee and the difference is shown as **round-off**.

## UPI QR

The QR encodes `upi://pay?pa=<upiId>&pn=<shop>&am=<amount>&tn=Invoice <no>&cu=INR`.
A QR cannot confirm payment, so the shopkeeper taps **Mark as paid** once the money arrives.

## Project structure

```
src/
  lib/        api client, mock API, GST maths, auth, helpers
  components/ UI kit, layout, forms, toasts
  pages/      Login, Register, Onboarding, Dashboard, Products, Billing,
              Invoices, InvoiceDetail, Customers, Settings, More
  types.ts    shared types
```

## Demo-mode notes

- Data is stored in your browser (`localStorage`). Settings has a **Reset demo data** button.
- "Download PDF" opens the browser print dialog (choose "Save as PDF"). With a real backend it downloads the server-generated PDF.
