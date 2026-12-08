"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, withMessage } from "@/lib/actions";
import { requireStaff } from "@/lib/auth/guards";
import { payFine, waiveFine } from "@/lib/services/circulation";

export async function payFineAction(formData: FormData) {
  const actor = await requireStaff();
  const input = z.object({ fineId: z.uuid(), amount: z.coerce.number().min(0) }).safeParse(Object.fromEntries(formData.entries()));
  if (!input.success) redirect(withMessage("/admin/fines", "error", "Enter a valid payment amount."));
  const result = await attempt(() => payFine(actor.id, input.data.fineId, input.data.amount));
  if (!result.ok) redirect(withMessage("/admin/fines", "error", result.error));
  revalidatePath("/admin", "layout");
  redirect(withMessage("/admin/fines", "paid", result.value.receiptNo));
}

export async function waiveFineAction(formData: FormData) {
  const actor = await requireStaff();
  const input = z.object({ fineId: z.uuid(), amount: z.coerce.number().positive(), reason: z.string().trim().min(5).max(500) }).safeParse(Object.fromEntries(formData.entries()));
  if (!input.success) redirect(withMessage("/admin/fines", "error", "A waiver reason of at least five characters is required."));
  const result = await attempt(() => waiveFine(actor.id, input.data.fineId, input.data.amount, input.data.reason));
  if (!result.ok) redirect(withMessage("/admin/fines", "error", result.error));
  revalidatePath("/admin", "layout");
  redirect(withMessage("/admin/fines", "waived"));
}
