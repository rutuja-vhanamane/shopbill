import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import ShopForm, { type ShopFormValues } from "../components/ShopForm";
import { Spinner } from "../components/ui";
import { useToast } from "../components/Toast";
import { useAuth } from "../lib/auth";
import { api, getToken } from "../lib/api";

export default function Onboarding() {
  const { shop, loading, setShop } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  if (!getToken()) return <Navigate to="/login" replace />;
  if (loading || !shop) return <Spinner />;
  if (shop.onboarded) return <Navigate to="/dashboard" replace />;

  const save = async (v: ShopFormValues) => {
    setSaving(true);
    try {
      const updated = await api.updateShop(v);
      setShop(updated);
      toast.success("Shop profile saved");
      navigate("/dashboard", { replace: true });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell title="Set up your shop" subtitle="These details appear on every GST invoice and UPI payment QR.">
      <ShopForm defaults={shop} submitLabel="Save and continue" loading={saving} onSubmit={save} />
    </AuthShell>
  );
}
