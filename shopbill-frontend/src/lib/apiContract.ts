import type {
  AuthResponse,
  Customer,
  CustomerInput,
  DashboardSummary,
  Invoice,
  InvoiceFilters,
  InvoiceInput,
  PaymentStatus,
  Product,
  ProductFilters,
  ProductInput,
  Shop,
  User,
} from "../types";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

/**
 * The exact REST contract the Node + PostgreSQL backend must implement.
 *
 * POST   /auth/register          -> { token, user }
 * POST   /auth/login             -> { token, user }
 * GET    /auth/me                -> user
 * POST   /auth/change-password
 * GET    /shop        PUT /shop
 * GET    /products?search=&lowStock=true
 * POST   /products    PUT /products/:id    DELETE /products/:id
 * GET    /customers   POST /customers
 * GET    /invoices?status=&from=&to=&search=
 * POST   /invoices    GET /invoices/:id
 * PATCH  /invoices/:id/status
 * GET    /invoices/:id/pdf       -> application/pdf
 * GET    /dashboard/summary
 */
export interface Api {
  register(body: {
    name: string;
    email: string;
    password: string;
    shopName: string;
    phone: string;
  }): Promise<AuthResponse>;
  login(body: { email: string; password: string }): Promise<AuthResponse>;
  me(): Promise<User>;
  changePassword(body: { currentPassword: string; newPassword: string }): Promise<void>;

  getShop(): Promise<Shop>;
  updateShop(body: Omit<Shop, "onboarded">): Promise<Shop>;

  getProducts(filters?: ProductFilters): Promise<Product[]>;
  createProduct(body: ProductInput): Promise<Product>;
  updateProduct(id: string, body: ProductInput): Promise<Product>;
  deleteProduct(id: string): Promise<void>;

  getCustomers(): Promise<Customer[]>;
  createCustomer(body: CustomerInput): Promise<Customer>;

  getInvoices(filters?: InvoiceFilters): Promise<Invoice[]>;
  getInvoice(id: string): Promise<Invoice>;
  createInvoice(body: InvoiceInput): Promise<Invoice>;
  updateInvoiceStatus(id: string, status: PaymentStatus): Promise<Invoice>;
  downloadInvoicePdf(id: string): Promise<Blob | null>;

  getDashboardSummary(): Promise<DashboardSummary>;
}
