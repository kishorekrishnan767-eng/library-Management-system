"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession } from "@/lib/auth/session";
import { queryOne } from "@/lib/db";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { STAFF_ROLES, type Role } from "@/lib/types";

export type LoginState = { error?: string; email?: string };

const loginSchema = z.object({
  email: z.email().transform((value) => value.trim().toLowerCase()),
  password: z.string().min(1).max(256),
});

// Compared against when the email is unknown, so timing does not reveal which accounts exist.
const decoy = hashPassword("not-a-real-password");

export async function loginAction(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const parsed = loginSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: "Enter your email address and password.", email };
  try {
    const requestHeaders = await headers();
    const address = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ?? requestHeaders.get("x-real-ip") ?? "unknown";
    if (!(await consumeRateLimit("login", `${parsed.data.email}:${address}`, 8, 900))) return { error: "Too many sign-in attempts. Try again in 15 minutes.", email };
    const account = await queryOne<{ id: string; role: Role; status: string; password_hash: string | null }>("SELECT id, role, status, password_hash FROM profiles WHERE email = ?", [parsed.data.email]);
    const matches = verifyPassword(parsed.data.password, account?.password_hash ?? decoy);
    if (!account || !matches || account.status !== "active" || !STAFF_ROLES.includes(account.role)) return { error: "Incorrect email or password.", email };
    await createSession(account.id);
  } catch (error) {
    console.error(error);
    return { error: "Sign-in is unavailable. Check that the library database is running.", email };
  }
  redirect("/admin/dashboard");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}
