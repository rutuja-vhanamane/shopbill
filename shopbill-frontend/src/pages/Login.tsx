import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import AuthShell from "../components/AuthShell";
import { Button, Field, Input } from "../components/ui";
import { useAuth } from "../lib/auth";
import { USE_MOCK } from "../lib/api";
import { mockHint } from "../lib/mockApi";

const schema = z.object({
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(1, "Enter your password"),
});
type Values = z.infer<typeof schema>;

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = async (v: Values) => {
    setError("");
    try {
      await login(v.email, v.password);
      navigate("/dashboard", { replace: true });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <AuthShell title="Welcome back" subtitle="Log in to manage your stock and bills.">
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        <Field label="Email" error={errors.email?.message}>
          <Input type="email" autoComplete="email" {...register("email")} placeholder="you@example.com" />
        </Field>
        <Field label="Password" error={errors.password?.message}>
          <Input type="password" autoComplete="current-password" {...register("password")} />
        </Field>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <Button type="submit" size="lg" loading={isSubmitting}>
          Log in
        </Button>
      </form>

      {USE_MOCK && (
        <button
          type="button"
          onClick={() => {
            setValue("email", mockHint.email);
            setValue("password", mockHint.password);
          }}
          className="mt-4 w-full rounded-lg border border-dashed border-brand-200 bg-brand-50 px-3 py-2 text-left text-xs text-brand-800"
        >
          <strong>Demo mode:</strong> tap to fill demo login ({mockHint.email} / {mockHint.password})
        </button>
      )}

      <p className="mt-5 text-center text-sm text-slate-500">
        New to ShopBill?{" "}
        <Link to="/register" className="font-medium text-brand-700 hover:underline">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}
