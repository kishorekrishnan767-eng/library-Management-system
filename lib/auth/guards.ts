import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { sessionUserId } from "@/lib/auth/session";
import { queryOne } from "@/lib/db";
import { STAFF_ROLES, type Profile, type Role } from "@/lib/types";

export const PROFILE_COLUMNS = "id,register_no,name,email,phone,role,programme,department,year,semester,section,batch,advisor_id,status";

export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  const userId = await sessionUserId();
  if (!userId) return null;
  const profile = await queryOne<Profile>(`SELECT ${PROFILE_COLUMNS} FROM profiles WHERE id = ?`, [userId]);
  // Only active library staff may use the application.
  return profile && profile.status === "active" && STAFF_ROLES.includes(profile.role) ? profile : null;
});

export async function requireStaff() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  return profile;
}

export async function requireRoles(roles: Role[]) {
  const profile = await requireStaff();
  if (!roles.includes(profile.role)) redirect("/admin/dashboard");
  return profile;
}

export const requireAdmin = () => requireRoles(["admin", "super_admin"]);
