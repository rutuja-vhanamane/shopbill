import { ApiError, type Api } from "./apiContract";
import { mockApi } from "./mockApi";
import type { InvoiceFilters, ProductFilters } from "../types";

export { ApiError };

export const API_URL: string = import.meta.env.VITE_API_URL ?? "http://localhost:5000/api";
export const USE_MOCK: boolean = String(import.meta.env.VITE_USE_MOCK) === "true";

export const TOKEN_KEY = "shopbill_token";
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string) => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

function qs(params: Record<string, string | boolean | undefined>) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== "" && v !== false) sp.set(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : "";
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Cannot reach the server. Check your connection.", 0);
  }

  if (res.status === 401 && !path.startsWith("/auth/login") && !path.startsWith("/auth/register")) {
    clearToken();
    if (window.location.pathname !== "/login") window.location.assign("/login");
    throw new ApiError("Session expired. Please log in again.", 401);
  }

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      msg = data.message || data.error || msg;
    } catch {
      /* ignore */
    }
    throw new ApiError(msg, res.status);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const httpApi: Api = {
  register: (b) => request("POST", "/auth/register", b),
  login: (b) => request("POST", "/auth/login", b),
  me: () => request("GET", "/auth/me"),
  changePassword: (b) => request("POST", "/auth/change-password", b),

  getShop: () => request("GET", "/shop"),
  updateShop: (b) => request("PUT", "/shop", b),

  getProducts: (f: ProductFilters = {}) =>
    request("GET", `/products${qs({ search: f.search, lowStock: f.lowStock })}`),
  createProduct: (b) => request("POST", "/products", b),
  updateProduct: (id, b) => request("PUT", `/products/${id}`, b),
  deleteProduct: (id) => request("DELETE", `/products/${id}`),

  getCustomers: () => request("GET", "/customers"),
  createCustomer: (b) => request("POST", "/customers", b),

  getInvoices: (f: InvoiceFilters = {}) =>
    request("GET", `/invoices${qs({ status: f.status, from: f.from, to: f.to, search: f.search })}`),
  getInvoice: (id) => request("GET", `/invoices/${id}`),
  createInvoice: (b) => request("POST", "/invoices", b),
  updateInvoiceStatus: (id, status) => request("PATCH", `/invoices/${id}/status`, { status }),

  async downloadInvoicePdf(id) {
    const token = getToken();
    const res = await fetch(`${API_URL}/invoices/${id}/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (res.status === 401) {
      clearToken();
      window.location.assign("/login");
      throw new ApiError("Session expired. Please log in again.", 401);
    }
    if (!res.ok) throw new ApiError("Could not generate the PDF", res.status);
    return res.blob();
  },

  getDashboardSummary: () => request("GET", "/dashboard/summary"),
};

export const api: Api = USE_MOCK ? mockApi : httpApi;
