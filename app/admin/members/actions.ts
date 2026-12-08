"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, withMessage } from "@/lib/actions";
import { requireAdmin, requireStaff } from "@/lib/auth/guards";
import { promoteStudents, saveMember, setMemberStatus } from "@/lib/services/members";

const optionalText = (max: number) => z.string().trim().max(max).optional().transform((value) => value || null);
const optionalNumber = (max: number) => z.union([z.literal("").transform(() => null), z.coerce.number().pipe(z.number().int().min(1).max(max))]).optional().transform((value) => value ?? null);

const memberSchema = z.object({
  id: z.union([z.uuid(), z.literal("")]).optional(),
  register_no: optionalText(50),
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().pipe(z.email()),
  phone: optionalText(40),
  role: z.enum(["student", "faculty", "librarian", "admin", "super_admin"]),
  programme: optionalText(150),
  department: optionalText(150),
  year: optionalNumber(6),
  semester: optionalNumber(12),
  section: optionalText(80),
  batch: optionalText(80),
  advisor_id: z.union([z.uuid(), z.literal("")]).optional().transform((value) => value || null),
  password: z.string().max(256).optional().transform((value) => value || null),
});

export async function saveMemberAction(formData: FormData) {
  const actor = await requireStaff();
  const id = String(formData.get("id") ?? "");
  const back = z.uuid().safeParse(id).success ? `/admin/members/${id}` : "/admin/members/new";
  const parsed = memberSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) redirect(withMessage(back, "error", `Check the ${parsed.error.issues[0]?.path.join(" ").replaceAll("_", " ") || "member"} field.`));
  const { id: memberId, password, ...input } = parsed.data;
  const result = await attempt(() => saveMember(actor, memberId || null, input, password));
  if (!result.ok) redirect(withMessage(back, "error", result.error));
  revalidatePath("/admin/members");
  redirect(`/admin/members/${result.value}?saved=1`);
}

export async function changeMemberStatusAction(formData: FormData) {
  const actor = await requireStaff();
  const input = z.object({ id: z.uuid(), status: z.enum(["active", "blocked", "graduated"]) }).safeParse(Object.fromEntries(formData.entries()));
  if (!input.success) redirect(withMessage("/admin/members", "error", "Invalid status request."));
  const path = `/admin/members/${input.data.id}`;
  const result = await attempt(() => setMemberStatus(actor, input.data.id, input.data.status));
  if (!result.ok) redirect(withMessage(path, "error", result.error));
  revalidatePath("/admin/members");
  redirect(withMessage(path, "statusChanged"));
}

export async function promoteStudentsAction(formData: FormData) {
  const actor = await requireAdmin();
  const input = z.object({ programme: z.string().trim().min(1).max(150), fromYear: z.coerce.number().int().min(1).max(5) }).safeParse(Object.fromEntries(formData.entries()));
  if (!input.success) redirect(withMessage("/admin/members", "error", "Enter a programme and starting year."));
  const result = await attempt(() => promoteStudents(actor.id, input.data.programme, input.data.fromYear));
  if (!result.ok) redirect(withMessage("/admin/members", "error", result.error));
  revalidatePath("/admin/members");
  redirect(withMessage("/admin/members", "promoted", result.value));
}
