import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import AuthShell from "../components/AuthShell";
import { Button, Field, Input } from "../components/ui";
import { useAuth } from "../lib/auth";
import { PHONE_REGEX } from "../lib/utils";

const schema = z.object({
  name: z.string().trim().min(2, "Enter your name"),
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(8, "Use at least 8 characters"),
  shopName: z.string().trim().min(2, "Enter your shop name"),
  phone: z.string().regex(PHONE_REGEX, "Enter a valid 10-digit mobile number"),
});
type Values = z.infer<typeof schema>;

export default function Register() {
  const { register: signUp } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = async (v: Values) => {
    setError("");
    try {
      await signUp(v);
      navigate("/onboarding", { replace: true });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <AuthShell title="Create your account" subtitle="Set up your shop in under two minutes.">
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        <Field label="Your name" error={errors.name?.message}>
          <Input autoComplete="name" {...register("name")} placeholder="Owner name" />
        </Field>
        <Field label="Shop name" error={errors.shopName?.message}>
          <Input {...register("shopName")} placeholder="Sai Kirana & General Store" />
        </Field>
        <Field label="Phone" error={errors.phone?.message}>
          <Input inputMode="numeric" maxLength={10} autoComplete="tel" {...register("phone")} placeholder="9876543210" />
        </Field>
        <Field label="Email" error={errors.email?.message}>
          <Input type="email" autoComplete="email" {...register("email")} placeholder="you@example.com" />
        </Field>
        <Field label="Password" error={errors.password?.message}>
          <Input type="password" autoComplete="new-password" {...register("password")} />
        </Field>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <Button type="submit" size="lg" loading={isSubmitting}>
          Create account
        </Button>
      </form>
      <p className="mt-5 text-center text-sm text-slate-500">
        Already have an account?{" "}
        <Link to="/login" className="font-medium text-brand-700 hover:underline">
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}
