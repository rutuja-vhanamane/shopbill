import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { Button, Field, Input, Modal, Select } from "./ui";
import { useToast } from "./Toast";
import { GSTIN_REGEX, INDIAN_STATES, PHONE_REGEX } from "../lib/utils";
import { useAuth } from "../lib/auth";
import type { Customer } from "../types";

const schema = z.object({
  name: z.string().trim().min(2, "Enter the customer name"),
  phone: z
    .string()
    .trim()
    .refine((v) => v === "" || PHONE_REGEX.test(v), "Enter a valid 10-digit mobile number"),
  gstin: z
    .string()
    .transform((v) => v.trim().toUpperCase())
    .refine((v) => v === "" || GSTIN_REGEX.test(v), "Enter a valid 15-character GSTIN"),
  state: z.string().min(1, "Select a state"),
});
type Values = z.infer<typeof schema>;

export default function CustomerModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (c: Customer) => void;
}) {
  const { shop } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    values: { name: "", phone: "", gstin: "", state: shop?.state ?? "" },
  });

  const create = useMutation({
    mutationFn: (v: Values) =>
      api.createCustomer({ name: v.name, phone: v.phone, gstin: v.gstin || undefined, state: v.state }),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ["customers"] });
      toast.success("Customer added");
      reset();
      onCreated?.(c);
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Modal open={open} onClose={onClose} title="Add customer">
      <form onSubmit={handleSubmit((v) => create.mutate(v))} className="grid gap-4" noValidate>
        <Field label="Name" error={errors.name?.message}>
          <Input {...register("name")} placeholder="Customer or business name" autoFocus />
        </Field>
        <Field label="Phone (optional)" error={errors.phone?.message}>
          <Input {...register("phone")} inputMode="numeric" maxLength={10} placeholder="9876543210" />
        </Field>
        <Field label="State" error={errors.state?.message} hint="Decides CGST + SGST (same state) or IGST (other state)">
          <Select {...register("state")}>
            <option value="">Select state</option>
            {INDIAN_STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
        <Field label="GSTIN (optional)" error={errors.gstin?.message}>
          <Input {...register("gstin")} maxLength={15} className="uppercase" placeholder="For B2B invoices" />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={create.isPending}>
            Add customer
          </Button>
        </div>
      </form>
    </Modal>
  );
}
