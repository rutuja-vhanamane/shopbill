import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./lib/auth";
import { getToken } from "./lib/api";
import Layout from "./components/Layout";
import { Spinner } from "./components/ui";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Onboarding from "./pages/Onboarding";
import Dashboard from "./pages/Dashboard";
import Products from "./pages/Products";
import Billing from "./pages/Billing";
import Invoices from "./pages/Invoices";
import InvoiceDetail from "./pages/InvoiceDetail";
import Customers from "./pages/Customers";
import Settings from "./pages/Settings";
import More from "./pages/More";

function Protected({ children }: { children: JSX.Element }) {
  const { user, shop, loading } = useAuth();
  if (!getToken()) return <Navigate to="/login" replace />;
  if (loading || !user || !shop) return <Spinner label="Loading your shop..." />;
  if (!shop.onboarded) return <Navigate to="/onboarding" replace />;
  return children;
}

function GuestOnly({ children }: { children: JSX.Element }) {
  const { loading } = useAuth();
  if (getToken()) {
    if (loading) return <Spinner />;
    return <Navigate to="/dashboard" replace />;
  }
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
      <Route path="/onboarding" element={<Onboarding />} />

      <Route
        element={
          <Protected>
            <Layout />
          </Protected>
        }
      >
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/products" element={<Products />} />
        <Route path="/billing" element={<Billing />} />
        <Route path="/invoices" element={<Invoices />} />
        <Route path="/invoices/:id" element={<InvoiceDetail />} />
        <Route path="/customers" element={<Customers />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/more" element={<More />} />
      </Route>

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
