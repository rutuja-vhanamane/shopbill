import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { LogOut } from "lucide-react";
import { api, USE_MOCK } from "../lib/api";
import { Button, Card, CardHeader, Field, Input, PageHeader } from "../components/ui";
import ShopForm, { type ShopFormValues } from "../components/ShopForm";
import { useToast } from "../components/Toast";
import { useAuth } from "../lib/auth";
import { resetMockData } from "../lib/mockApi";

const pwSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(8, "Use at least 8 characters"),
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Passwords do not match" });
type PwValues = z.infer<typeof pwSchema>;

export default function Settings() {
  const { shop, user, setShop, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PwValues>({ resolver: zodResolver(pwSchema) });

  const saveShop = async (v: ShopFormValues) => {
    setSaving(true);
    try {
      setShop(await api.updateShop(v));
      toast.success("Shop profile updated");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const changePw = async (v: PwValues) => {
    try {
      await api.changePassword({ currentPassword: v.currentPassword, newPassword: v.newPassword });
      toast.success("Password changed");
      reset();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <>
      <PageHeader title="Settings" subtitle={user?.email} />

      <div className="space-y-5">
        <Card>
          <CardHeader title="Shop profile" />
          <div className="p-4">
            <ShopForm defaults={shop} submitLabel="Save changes" loading={saving} onSubmit={saveShop} />
          </div>
        </Card>

        <Card>
          <CardHeader title="Change password" />
          <form onSubmit={handleSubmit(changePw)} className="grid gap-4 p-4 sm:grid-cols-3" noValidate>
            <Field label="Current password" error={errors.currentPassword?.message}>
              <Input type="password" autoComplete="current-password" {...register("currentPassword")} />
            </Field>
            <Field label="New password" error={errors.newPassword?.message}>
              <Input type="password" autoComplete="new-password" {...register("newPassword")} />
            </Field>
            <Field label="Confirm new password" error={errors.confirm?.message}>
              <Input type="password" autoComplete="new-password" {...register("confirm")} />
            </Field>
            <div className="sm:col-span-3">
              <Button type="submit" variant="secondary" loading={isSubmitting}>
                Update password
              </Button>
            </div>
          </form>
        </Card>

        {USE_MOCK && (
          <Card>
            <CardHeader title="Demo data" />
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-slate-600">
              <p>Running on built-in demo data stored in this browser.</p>
              <Button
                variant="secondary"
                onClick={() => {
                  resetMockData();
                  logout();
                  window.location.assign("/login");
                }}
              >
                Reset demo data
              </Button>
            </div>
          </Card>
        )}

        <Button variant="danger" onClick={handleLogout}>
          <LogOut className="h-4 w-4" /> Log out
        </Button>
      </div>
    </>
  );
}
