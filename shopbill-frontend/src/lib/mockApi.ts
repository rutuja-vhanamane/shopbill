import { calcBill } from "./gst";
import { toDateInput } from "./utils";
import { ApiError, type Api } from "./apiContract";
import type {
  Customer,
  GstRate,
  Invoice,
  InvoiceItem,
  Product,
  Shop,
  Unit,
  User,
} from "../types";

const KEY = "shopbill_mock_v1";
const DEMO_EMAIL = "demo@shopbill.in";
const DEMO_PASSWORD = "demo1234";

interface DB {
  user: User & { password: string };
  shop: Shop;
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  invoiceCounter: number;
}

const delay = <T>(v: T, ms = 250): Promise<T> =>
  new Promise((res) => setTimeout(() => res(v), ms));

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

// ---------- seed data ----------
function seedProducts(): Product[] {
  const p = (
    name: string,
    hsn: string,
    price: number,
    gstRate: GstRate,
    stock: number,
    unit: Unit,
    minStock: number
  ): Product => ({ id: uid(), name, hsn, price, gstRate, stock, unit, minStock });
  return [
    p("Tata Salt 1kg", "2501", 25, 0, 80, "packet", 20),
    p("Aashirvaad Atta 5kg", "1101", 245, 0, 14, "packet", 10),
    p("Parle-G Biscuit 250g", "1905", 24, 18, 120, "packet", 30),
    p("Amul Butter 500g", "0405", 285, 12, 6, "packet", 10),
    p("Maggi Noodles 70g", "1902", 14, 12, 150, "packet", 40),
    p("Fortune Sunflower Oil 1L", "1512", 138, 5, 9, "litre", 12),
    p("Tata Tea Gold 500g", "0902", 270, 5, 22, "packet", 10),
    p("Surf Excel 1kg", "3402", 128, 18, 18, "packet", 8),
    p("Colgate Toothpaste 150g", "3306", 95, 18, 0, "pcs", 10),
    p("Sugar (loose)", "1701", 44, 5, 35, "kg", 15),
    p("Toor Dal (loose)", "0713", 150, 0, 3, "kg", 10),
    p("Coca-Cola 750ml", "2202", 40, 28, 48, "pcs", 24),
  ];
}

function seedCustomers(): Customer[] {
  return [
    { id: uid(), name: "Ramesh Traders", phone: "9822012345", gstin: "27ABCDE1234F1Z5", state: "Maharashtra", totalBilled: 0, outstanding: 0 },
    { id: uid(), name: "Sunita Sharma", phone: "9890123456", state: "Maharashtra", totalBilled: 0, outstanding: 0 },
    { id: uid(), name: "Gujarat Foods Pvt Ltd", phone: "9879012345", gstin: "24AAACG1234H1ZP", state: "Gujarat", totalBilled: 0, outstanding: 0 },
  ];
}

function buildInvoice(
  db: Pick<DB, "shop" | "products" | "customers">,
  no: number,
  date: Date,
  customer: Customer | null,
  lines: { product: Product; qty: number }[],
  discount: number,
  paymentStatus: "paid" | "unpaid",
  paymentMethod: "cash" | "upi" | "credit"
): Invoice {
  const customerState = customer?.state ?? db.shop.state;
  const isInterState = customerState !== db.shop.state;
  const bill = calcBill(
    lines.map((l) => ({ quantity: l.qty, price: l.product.price, gstRate: l.product.gstRate })),
    discount,
    isInterState
  );
  const items: InvoiceItem[] = lines.map((l, i) => ({
    productId: l.product.id,
    name: l.product.name,
    hsn: l.product.hsn,
    quantity: l.qty,
    unit: l.product.unit,
    price: l.product.price,
    gstRate: l.product.gstRate,
    taxable: bill.lines[i].taxable,
    cgst: bill.lines[i].cgst,
    sgst: bill.lines[i].sgst,
    igst: bill.lines[i].igst,
    total: bill.lines[i].total,
  }));
  return {
    id: uid(),
    invoiceNo: `INV-${String(no).padStart(4, "0")}`,
    date: date.toISOString(),
    customerId: customer?.id ?? null,
    customerName: customer?.name ?? "Walk-in customer",
    customerPhone: customer?.phone ?? "",
    customerGstin: customer?.gstin ?? "",
    customerState,
    items,
    grossAmount: bill.grossAmount,
    discount: bill.discount,
    taxable: bill.taxable,
    cgst: bill.cgst,
    sgst: bill.sgst,
    igst: bill.igst,
    roundOff: bill.roundOff,
    total: bill.total,
    isInterState,
    paymentStatus,
    paymentMethod,
  };
}

function seed(): DB {
  const shop: Shop = {
    name: "Sai Kirana & General Store",
    address: "Shop 4, Market Road, Kothrud, Pune 411038",
    state: "Maharashtra",
    gstin: "27AABCS1234A1Z5",
    upiId: "saikirana@upi",
    phone: "9876543210",
    onboarded: true,
  };
  const products = seedProducts();
  const customers = seedCustomers();
  const invoices: Invoice[] = [];

  // deterministic pseudo-random so demo data looks the same each time
  let s = 7;
  const rnd = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };

  let no = 1;
  for (let day = 6; day >= 0; day--) {
    const count = day === 0 ? 4 : 2 + Math.floor(rnd() * 3);
    for (let k = 0; k < count; k++) {
      const d = new Date();
      d.setDate(d.getDate() - day);
      d.setHours(9 + Math.floor(rnd() * 11), Math.floor(rnd() * 60), 0, 0);
      if (d.getTime() > Date.now()) d.setTime(Date.now() - 60000 * (k + 1));
      const nItems = 1 + Math.floor(rnd() * 4);
      const picked = new Set<number>();
      while (picked.size < nItems) picked.add(Math.floor(rnd() * products.length));
      const lines = [...picked].map((i) => ({
        product: products[i],
        qty: 1 + Math.floor(rnd() * 4),
      }));
      const customer = rnd() < 0.45 ? customers[Math.floor(rnd() * customers.length)] : null;
      const unpaid = rnd() < 0.22;
      invoices.push(
        buildInvoice(
          { shop, products, customers },
          no++,
          d,
          customer,
          lines,
          0,
          unpaid ? "unpaid" : "paid",
          unpaid ? "credit" : rnd() < 0.5 ? "cash" : "upi"
        )
      );
    }
  }
  invoices.sort((a, b) => +new Date(b.date) - +new Date(a.date));
  const db: DB = {
    user: { id: uid(), name: "Demo Owner", email: DEMO_EMAIL, password: DEMO_PASSWORD },
    shop,
    products,
    customers,
    invoices,
    invoiceCounter: no,
  };
  recomputeCustomerTotals(db);
  return db;
}

function recomputeCustomerTotals(db: DB) {
  db.customers.forEach((c) => {
    const inv = db.invoices.filter((i) => i.customerId === c.id);
    c.totalBilled = inv.reduce((s, i) => s + i.total, 0);
    c.outstanding = inv.filter((i) => i.paymentStatus === "unpaid").reduce((s, i) => s + i.total, 0);
  });
}

// ---------- persistence ----------
function load(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as DB;
  } catch {
    /* ignore */
  }
  const db = seed();
  save(db);
  return db;
}
function save(db: DB) {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* ignore */
  }
}

const TOKEN = "mock-token";
const requireAuth = () => {
  if (localStorage.getItem("shopbill_token") !== TOKEN) throw new ApiError("Unauthorized", 401);
};
const publicUser = (u: DB["user"]): User => ({ id: u.id, name: u.name, email: u.email });

export const mockHint = { email: DEMO_EMAIL, password: DEMO_PASSWORD };

export const mockApi: Api = {
  async register(body) {
    const db = load();
    db.user = { id: uid(), name: body.name, email: body.email, password: body.password };
    db.shop = { ...db.shop, name: body.shopName, phone: body.phone, onboarded: false, address: "", gstin: "", upiId: "" };
    save(db);
    return delay({ token: TOKEN, user: publicUser(db.user) });
  },

  async login({ email, password }) {
    const db = load();
    if (email.toLowerCase() !== db.user.email.toLowerCase() || password !== db.user.password) {
      throw new ApiError("Invalid email or password", 401);
    }
    return delay({ token: TOKEN, user: publicUser(db.user) });
  },

  async me() {
    requireAuth();
    return delay(publicUser(load().user), 100);
  },

  async changePassword({ currentPassword, newPassword }) {
    requireAuth();
    const db = load();
    if (currentPassword !== db.user.password) throw new ApiError("Current password is incorrect", 400);
    db.user.password = newPassword;
    save(db);
    await delay(null);
  },

  async getShop() {
    requireAuth();
    return delay(load().shop, 100);
  },

  async updateShop(body) {
    requireAuth();
    const db = load();
    db.shop = { ...body, onboarded: true };
    save(db);
    return delay(db.shop);
  },

  async getProducts(filters = {}) {
    requireAuth();
    const db = load();
    let list = db.products;
    if (filters.search) {
      const q = filters.search.toLowerCase();
      list = list.filter((p) => p.name.toLowerCase().includes(q) || p.hsn.includes(q));
    }
    if (filters.lowStock) list = list.filter((p) => p.stock <= p.minStock);
    return delay(list);
  },

  async createProduct(body) {
    requireAuth();
    const db = load();
    const p: Product = { ...body, id: uid() };
    db.products.unshift(p);
    save(db);
    return delay(p);
  },

  async updateProduct(id, body) {
    requireAuth();
    const db = load();
    const i = db.products.findIndex((p) => p.id === id);
    if (i < 0) throw new ApiError("Product not found", 404);
    db.products[i] = { ...body, id };
    save(db);
    return delay(db.products[i]);
  },

  async deleteProduct(id) {
    requireAuth();
    const db = load();
    db.products = db.products.filter((p) => p.id !== id);
    save(db);
    await delay(null);
  },

  async getCustomers() {
    requireAuth();
    return delay(load().customers);
  },

  async createCustomer(body) {
    requireAuth();
    const db = load();
    const c: Customer = { ...body, id: uid(), totalBilled: 0, outstanding: 0 };
    db.customers.unshift(c);
    save(db);
    return delay(c);
  },

  async getInvoices(filters = {}) {
    requireAuth();
    const db = load();
    let list = db.invoices;
    if (filters.status) list = list.filter((i) => i.paymentStatus === filters.status);
    if (filters.from) list = list.filter((i) => toDateInput(new Date(i.date)) >= filters.from!);
    if (filters.to) list = list.filter((i) => toDateInput(new Date(i.date)) <= filters.to!);
    if (filters.search) {
      const q = filters.search.toLowerCase();
      list = list.filter(
        (i) => i.invoiceNo.toLowerCase().includes(q) || i.customerName.toLowerCase().includes(q)
      );
    }
    return delay(list);
  },

  async getInvoice(id) {
    requireAuth();
    const inv = load().invoices.find((i) => i.id === id);
    if (!inv) throw new ApiError("Invoice not found", 404);
    return delay(inv, 150);
  },

  async createInvoice(body) {
    requireAuth();
    const db = load();
    const customer = body.customerId ? db.customers.find((c) => c.id === body.customerId) ?? null : null;
    if (body.items.length === 0) throw new ApiError("Add at least one item", 400);

    const lines = body.items.map((it) => {
      const product = db.products.find((p) => p.id === it.productId);
      if (!product) throw new ApiError("Product not found", 404);
      if (it.quantity > product.stock) {
        throw new ApiError(`Only ${product.stock} ${product.unit} of ${product.name} in stock`, 400);
      }
      return { product, qty: it.quantity };
    });

    const inv = buildInvoice(
      db,
      db.invoiceCounter++,
      new Date(),
      customer,
      lines,
      body.discount,
      body.paymentStatus,
      body.paymentMethod
    );
    // stock reduces together with the bill being saved
    lines.forEach((l) => {
      l.product.stock = Math.round((l.product.stock - l.qty) * 1000) / 1000;
    });
    db.invoices.unshift(inv);
    recomputeCustomerTotals(db);
    save(db);
    return delay(inv, 400);
  },

  async updateInvoiceStatus(id, status) {
    requireAuth();
    const db = load();
    const inv = db.invoices.find((i) => i.id === id);
    if (!inv) throw new ApiError("Invoice not found", 404);
    inv.paymentStatus = status;
    if (status === "paid" && (inv.paymentMethod === "credit" || !inv.paymentMethod)) inv.paymentMethod = "upi";
    recomputeCustomerTotals(db);
    save(db);
    return delay(inv);
  },

  // In demo mode there is no server PDF, so the UI falls back to the browser print dialog.
  async downloadInvoicePdf() {
    return null;
  },

  async getDashboardSummary() {
    requireAuth();
    const db = load();
    const today = toDateInput(new Date());
    const month = today.slice(0, 7);

    const todaySales = db.invoices.filter((i) => toDateInput(new Date(i.date)) === today).reduce((s, i) => s + i.total, 0);
    const monthSales = db.invoices.filter((i) => toDateInput(new Date(i.date)).startsWith(month)).reduce((s, i) => s + i.total, 0);
    const unpaidAmount = db.invoices.filter((i) => i.paymentStatus === "unpaid").reduce((s, i) => s + i.total, 0);

    const salesLast7Days: { date: string; total: number }[] = [];
    for (let d = 6; d >= 0; d--) {
      const dt = new Date();
      dt.setDate(dt.getDate() - d);
      const key = toDateInput(dt);
      salesLast7Days.push({
        date: key,
        total: db.invoices.filter((i) => toDateInput(new Date(i.date)) === key).reduce((s, i) => s + i.total, 0),
      });
    }

    const qty = new Map<string, number>();
    db.invoices.forEach((inv) => inv.items.forEach((it) => qty.set(it.name, (qty.get(it.name) ?? 0) + it.quantity)));
    const topItems = [...qty.entries()]
      .map(([name, qtySold]) => ({ name, qtySold }))
      .sort((a, b) => b.qtySold - a.qtySold)
      .slice(0, 5);

    const lowStockItems = db.products.filter((p) => p.stock <= p.minStock).sort((a, b) => a.stock - b.stock);

    return delay({ todaySales, monthSales, unpaidAmount, lowStockCount: lowStockItems.length, salesLast7Days, topItems, lowStockItems });
  },
};

export const resetMockData = () => {
  localStorage.removeItem(KEY);
};
