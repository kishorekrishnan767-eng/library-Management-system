"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, withMessage } from "@/lib/actions";
import { audit } from "@/lib/audit";
import { requireStaff } from "@/lib/auth/guards";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { endOtherSessions } from "@/lib/auth/session";
import { db, execute, isDuplicate, queryOne } from "@/lib/db";
import { LibraryError } from "@/lib/errors";
import { getSettings, resetSettingsGroup, saveSettingsGroup, type SettingGroup } from "@/lib/services/settings";
import { isAdminRole } from "@/lib/types";

const valueListSchema = z.array(z.object({ key: z.string().min(1).max(100), value: z.string().max(10000) })).max(100);
const tabPath = (tab: string) => `/admin/settings?tab=${tab}`;

function finish(tab: string, result: { ok: true } | { ok: false; error: string }, key = "saved"): never {
  if (!result.ok) redirect(withMessage(tabPath(tab), "error", result.error));
  revalidatePath("/admin", "layout");
  redirect(withMessage(tabPath(tab), key));
}

/** Converts the form's text back into the setting's stored type. */
function parseValue(key: string, raw: string, sample: unknown): unknown {
  if (["semester_start", "semester_end", "semester_return_deadline"].includes(key) || sample === null) return raw === "" ? null : raw;
  if (typeof sample === "boolean") return raw === "true";
  if (typeof sample === "number") {
    const value = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(value) || value < 0) throw new LibraryError(`${key.replaceAll("_", " ")} must be a non-negative number.`);
    return value;
  }
  if (typeof sample === "object") {
    let value: unknown;
    try { value = JSON.parse(raw); } catch { throw new LibraryError(`${key.replaceAll("_", " ")} must contain valid JSON.`); }
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new LibraryError(`${key.replaceAll("_", " ")} must be a JSON object.`);
    return value;
  }
  if (key === "allowed_email_domain" && raw && !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(raw)) throw new LibraryError("Enter a domain such as srmist.edu.in, without the @ sign.");
  return raw;
}

export async function saveSettingsGroupAction(formData: FormData) {
  const actor = await requireStaff();
  const group = z.enum(["borrowing", "reminders", "academic", "library", "system"]).safeParse(formData.get("group"));
  let rawValues: unknown;
  try { rawValues = JSON.parse(String(formData.get("values") ?? "null")); } catch { rawValues = null; }
  const values = valueListSchema.safeParse(rawValues);
  if (!group.success || !values.success) redirect(withMessage("/admin/settings", "error", "Invalid settings."));
  finish(group.data, await attempt(async () => {
    if (group.data === "system" && !isAdminRole(actor.role)) throw new LibraryError("Only an administrator can change system settings.");
    const current = await getSettings();
    return saveSettingsGroup(actor.id, group.data, values.data.map(({ key, value }) => ({ key, value: parseValue(key, value, current.get(key)) })));
  }));
}

export async function resetSettingsGroupAction(formData: FormData) {
  const actor = await requireStaff();
  const parsed = z.enum(["borrowing", "fines", "reminders", "academic", "library", "system"]).safeParse(formData.get("group"));
  if (!parsed.success) redirect(withMessage("/admin/settings", "error", "Invalid settings group."));
  const group: SettingGroup = parsed.data;
  finish(group, await attempt(async () => {
    if ((group === "system" || group === "fines") && !isAdminRole(actor.role)) throw new LibraryError("Only an administrator can reset these settings.");
    await resetSettingsGroup(actor.id, group);
  }), "reset");
}

export async function saveMessageTemplateAction(formData: FormData) {
  const actor = await requireStaff();
  const input = z.object({ id: z.uuid(), subject: z.string().trim().min(1).max(300), body: z.string().trim().min(1).max(10000), active: z.enum(["true", "false"]) }).safeParse(Object.fromEntries(formData.entries()));
  if (!input.success) redirect(withMessage(tabPath("templates"), "error", "Check the template fields."));
  finish("templates", await attempt(async () => {
    await execute("UPDATE message_templates SET subject = ?, body = ?, active = ? WHERE id = ?", [input.data.subject, input.data.body, input.data.active === "true", input.data.id]);
    await audit(db(), actor.id, "UPDATE", "message_templates", input.data.id, null, { subject: input.data.subject });
  }));
}

export async function addHolidayAction(formData: FormData) {
  const actor = await requireStaff();
  const input = z.object({ date: z.iso.date(), reason: z.string().trim().min(2).max(300) }).safeParse(Object.fromEntries(formData.entries()));
  if (!input.success) redirect(withMessage(tabPath("library"), "error", "Enter a valid date and reason."));
  finish("library", await attempt(async () => {
    const id = randomUUID();
    try {
      await execute("INSERT INTO holidays (id, holiday_date, reason) VALUES (?, ?, ?)", [id, input.data.date, input.data.reason]);
    } catch (error) {
      if (isDuplicate(error)) throw new LibraryError("That date is already a holiday.");
      throw error;
    }
    await audit(db(), actor.id, "CREATE", "holidays", id, null, input.data);
  }));
}

export async function deleteHolidayAction(formData: FormData) {
  const actor = await requireStaff();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) redirect(withMessage(tabPath("library"), "error", "Invalid holiday."));
  finish("library", await attempt(async () => {
    await execute("DELETE FROM holidays WHERE id = ?", [id.data]);
    await audit(db(), actor.id, "DELETE", "holidays", id.data);
  }));
}

export async function changePasswordAction(formData: FormData) {
  const actor = await requireStaff();
  const input = z.object({ current: z.string().min(1).max(256), next: z.string().min(8).max(256), confirm: z.string() }).safeParse(Object.fromEntries(formData.entries()));
  if (!input.success) redirect(withMessage(tabPath("account"), "error", "The new password needs at least 8 characters."));
  finish("account", await attempt(async () => {
    if (input.data.next !== input.data.confirm) throw new LibraryError("The new passwords do not match.");
    const row = await queryOne<{ password_hash: string | null }>("SELECT password_hash FROM profiles WHERE id = ?", [actor.id]);
    if (!verifyPassword(input.data.current, row?.password_hash)) throw new LibraryError("The current password is incorrect.");
    await execute("UPDATE profiles SET password_hash = ? WHERE id = ?", [hashPassword(input.data.next), actor.id]);
    await endOtherSessions(actor.id);
    await audit(db(), actor.id, "PASSWORD_CHANGE", "profiles", actor.id);
  }));
}
