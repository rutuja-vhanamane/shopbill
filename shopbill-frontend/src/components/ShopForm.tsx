import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button, Field, Input, Select } from "./ui";
import { GSTIN_REGEX, INDIAN_STATES, PHONE_REGEX, UPI_REGEX } from "../lib/utils";
import type { Shop } from "../types";

const schema = z.object({
  name: z.string().min(2, "Shop name is required"),
  address: z.string().min(5, "Enter the shop address"),
  state: z.string().min(1, "Select a state"),
  gstin: z
    .string()
    .transform((v) => v.trim().toUpperCase())
    .refine((v) => v === "" || GSTIN_REGEX.test(v), "Enter a valid 15-character GSTIN"),
  upiId: z
    .string()
    .trim()
    .min(1, "UPI ID is required to generate payment QR codes")
    .regex(UPI_REGEX, "Enter a valid UPI ID, e.g. shop@upi"),
  phone: z.string().regex(PHONE_REGEX, "Enter a valid 10-digit mobile number"),
});

export type ShopFormValues = z.infer<typeof schema>;

export default function ShopForm({
  defaults,
  submitLabel,
  loading,
  onSubmit,
}: {
  defaults: Shop | null;
  submitLabel: string;
  loading?: boolean;
  onSubmit: (v: ShopFormValues) => void;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ShopFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: defaults?.name ?? "",
      address: defaults?.address ?? "",
      state: defaults?.state ?? "",
      gstin: defaults?.gstin ?? "",
      upiId: defaults?.upiId ?? "",
      phone: defaults?.phone ?? "",
    },
  });

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field label="Shop name" error={errors.name?.message} className="sm:col-span-2">
        <Input {...register("name")} placeholder="Sai Kirana & General Store" />
      </Field>
      <Field label="Address" error={errors.address?.message} className="sm:col-span-2">
        <Input {...register("address")} placeholder="Shop no, street, city, pincode" />
      </Field>
      <Field label="State" error={errors.state?.message}>
        <Select {...register("state")}>
          <option value="">Select state</option>
          {INDIAN_STATES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
      </Field>
      <Field label="Phone" error={errors.phone?.message}>
        <Input {...register("phone")} inputMode="numeric" maxLength={10} placeholder="9876543210" />
      </Field>
      <Field label="GSTIN (optional)" error={errors.gstin?.message} hint="15 characters, e.g. 27AABCS1234A1Z5">
        <Input {...register("gstin")} maxLength={15} className="uppercase" placeholder="27AABCS1234A1Z5" />
      </Field>
      <Field label="UPI ID" error={errors.upiId?.message} hint="Customers pay to this ID via the QR code">
        <Input {...register("upiId")} placeholder="yourshop@upi" autoCapitalize="none" />
      </Field>
      <div className="sm:col-span-2">
        <Button type="submit" loading={loading}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
