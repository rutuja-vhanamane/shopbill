import type { Product } from "../types";

export const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
];

export const GST_RATES = [0, 5, 12, 18, 28] as const;
export const UNITS = ["pcs", "kg", "litre", "packet"] as const;

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Formats as Indian Rupees with lakh/crore grouping, e.g. ₹1,23,456.00 */
export const formatINR = (n: number) => inr.format(n || 0);

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export const cn = (...classes: (string | false | null | undefined)[]) =>
  classes.filter(Boolean).join(" ");

export type StockStatus = "in" | "low" | "out";
export const stockStatus = (p: Pick<Product, "stock" | "minStock">): StockStatus =>
  p.stock <= 0 ? "out" : p.stock <= p.minStock ? "low" : "in";

export const GSTIN_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const UPI_REGEX = /^[\w.\-]{2,}@[a-zA-Z]{2,}$/;
export const PHONE_REGEX = /^[6-9]\d{9}$/;

export const buildUpiLink = (opts: {
  upiId: string;
  shopName: string;
  amount: number;
  invoiceNo: string;
}) =>
  `upi://pay?pa=${encodeURIComponent(opts.upiId)}&pn=${encodeURIComponent(
    opts.shopName
  )}&am=${opts.amount.toFixed(2)}&tn=${encodeURIComponent(
    "Invoice " + opts.invoiceNo
  )}&cu=INR`;

export const toDateInput = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};
