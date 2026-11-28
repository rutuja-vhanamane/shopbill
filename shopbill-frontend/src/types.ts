export type GstRate = 0 | 5 | 12 | 18 | 28;
export type Unit = "pcs" | "kg" | "litre" | "packet";
export type PaymentStatus = "paid" | "unpaid";
export type PaymentMethod = "cash" | "upi" | "credit";

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Shop {
  name: string;
  address: string;
  state: string;
  gstin: string;
  upiId: string;
  phone: string;
  onboarded: boolean;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface Product {
  id: string;
  name: string;
  hsn: string;
  price: number; // selling price excluding GST
  gstRate: GstRate;
  stock: number;
  unit: Unit;
  minStock: number;
}

export type ProductInput = Omit<Product, "id">;

export interface Customer {
  id: string;
  name: string;
  phone: string;
  gstin?: string;
  state: string;
  totalBilled: number;
  outstanding: number;
}

export type CustomerInput = Pick<Customer, "name" | "phone" | "gstin" | "state">;

export interface InvoiceItem {
  productId: string;
  name: string;
  hsn: string;
  quantity: number;
  unit: Unit;
  price: number;
  gstRate: GstRate;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface Invoice {
  id: string;
  invoiceNo: string;
  date: string; // ISO string
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  customerGstin: string;
  customerState: string;
  items: InvoiceItem[];
  grossAmount: number;
  discount: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  isInterState: boolean;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
}

export interface InvoiceInput {
  customerId: string | null;
  items: { productId: string; quantity: number; price: number; gstRate: GstRate }[];
  discount: number;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
}

export interface InvoiceFilters {
  status?: PaymentStatus | "";
  from?: string;
  to?: string;
  search?: string;
}

export interface ProductFilters {
  search?: string;
  lowStock?: boolean;
}

export interface DashboardSummary {
  todaySales: number;
  monthSales: number;
  unpaidAmount: number;
  lowStockCount: number;
  salesLast7Days: { date: string; total: number }[];
  topItems: { name: string; qtySold: number }[];
  lowStockItems: Product[];
}
