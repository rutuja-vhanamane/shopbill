import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, clearToken, getToken, setToken } from "./api";
import type { Shop, User } from "../types";

interface AuthState {
  user: User | null;
  shop: Shop | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (b: { name: string; email: string; password: string; shopName: string; phone: string }) => Promise<void>;
  logout: () => void;
  setShop: (s: Shop) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState<boolean>(!!getToken());

  const loadSession = useCallback(async () => {
    const [u, s] = await Promise.all([api.me(), api.getShop()]);
    setUser(u);
    setShop(s);
  }, []);

  useEffect(() => {
    if (!getToken()) return;
    loadSession()
      .catch(() => clearToken())
      .finally(() => setLoading(false));
  }, [loadSession]);

  const login = async (email: string, password: string) => {
    const res = await api.login({ email, password });
    setToken(res.token);
    qc.clear();
    await loadSession();
  };

  const register: AuthState["register"] = async (body) => {
    const res = await api.register(body);
    setToken(res.token);
    qc.clear();
    await loadSession();
  };

  const logout = () => {
    clearToken();
    qc.clear();
    setUser(null);
    setShop(null);
  };

  return (
    <AuthContext.Provider value={{ user, shop, loading, login, register, logout, setShop }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
