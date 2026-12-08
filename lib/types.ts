export type Role = "student" | "faculty" | "librarian" | "admin" | "super_admin";
export const STAFF_ROLES: Role[] = ["librarian", "admin", "super_admin"];

export type Profile = {
  id: string;
  register_no: string | null;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  programme: string | null;
  department: string | null;
  year: number | null;
  semester: number | null;
  section: string | null;
  batch: string | null;
  advisor_id: string | null;
  status: "active" | "graduated" | "blocked";
};

export type ReturnCondition = "ok" | "damaged" | "lost";
export type RowError = { row: number; field: string; reason: string };
export const isAdminRole = (role: Role) => role === "admin" || role === "super_admin";
