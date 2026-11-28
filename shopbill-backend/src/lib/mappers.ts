// Convert database rows (snake_case) to the JSON shapes the frontend expects (camelCase).
// The shapes match src/types.ts in the frontend exactly.
export interface ProductRow {
  id: string;
  name: string;
  hsn: string;
  price: number;
  gst_rate: number;
  stock: number;
  unit: string;
  min_stock: number;
}

export const toProduct = (r: ProductRow) => ({
  id: r.id,
  name: r.name,
  hsn: r.hsn,
  price: r.price,
  gstRate: r.gst_rate,
  stock: r.stock,
  unit: r.unit,
  minStock: r.min_stock,
});

export interface ShopRow {
  name: string;
  address: string;
  state: string;
  gstin: string;
  upi_id: string;
  phone: string;
  onboarded: boolean;
}

export const toShop = (r: ShopRow) => ({
  name: r.name,
  address: r.address,
  state: r.state,
  gstin: r.gstin,
  upiId: r.upi_id,
  phone: r.phone,
  onboarded: r.onboarded,
});

export interface CustomerRow {
  id: string;
  name: string;
  phone: string;
  gstin: string;
  state: string;
  total_billed?: number;
  outstanding?: number;
}

export const toCustomer = (r: CustomerRow) => ({
  id: r.id,
  name: r.name,
  phone: r.phone,
  gstin: r.gstin || undefined,
  state: r.state,
  totalBilled: r.total_billed ?? 0,
  outstanding: r.outstanding ?? 0,
});

export interface InvoiceRow {
  id: string;
  invoice_no: string;
  issued_at: Date;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string;
  customer_gstin: string;
  customer_state: string;
  gross_amount: number;
  discount: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  round_off: number;
  total: number;
  is_inter_state: boolean;
  payment_status: "paid" | "unpaid";
  payment_method: "cash" | "upi" | "credit" | null;
}

export interface InvoiceItemRow {
  invoice_id: string;
  product_id: string | null;
  name: string;
  hsn: string;
  quantity: number;
  unit: string;
  price: number;
  gst_rate: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export const toInvoiceItem = (r: InvoiceItemRow) => ({
  productId: r.product_id ?? "",
  name: r.name,
  hsn: r.hsn,
  quantity: r.quantity,
  unit: r.unit,
  price: r.price,
  gstRate: r.gst_rate,
  taxable: r.taxable,
  cgst: r.cgst,
  sgst: r.sgst,
  igst: r.igst,
  total: r.total,
});

export const toInvoice = (r: InvoiceRow, items: InvoiceItemRow[]) => ({
  id: r.id,
  invoiceNo: r.invoice_no,
  date: r.issued_at.toISOString(),
  customerId: r.customer_id,
  customerName: r.customer_name,
  customerPhone: r.customer_phone,
  customerGstin: r.customer_gstin,
  customerState: r.customer_state,
  items: items.map(toInvoiceItem),
  grossAmount: r.gross_amount,
  discount: r.discount,
  taxable: r.taxable,
  cgst: r.cgst,
  sgst: r.sgst,
  igst: r.igst,
  roundOff: r.round_off,
  total: r.total,
  isInterState: r.is_inter_state,
  paymentStatus: r.payment_status,
  paymentMethod: r.payment_method,
});
