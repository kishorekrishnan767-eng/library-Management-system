import "server-only";
import { randomUUID } from "node:crypto";
import { audit } from "@/lib/audit";
import { hashPassword } from "@/lib/auth/password";
import { PROFILE_COLUMNS } from "@/lib/auth/guards";
import { execute, isDuplicate, like, query, queryOne, transaction, type Connection } from "@/lib/db";
import { LibraryError } from "@/lib/errors";
import { emailMatchesDomain } from "@/lib/security/email-domain";
import { getSettings, settingNumber, settingText, type Settings } from "@/lib/services/settings";
import { isAdminRole, STAFF_ROLES, type Profile, type RowError } from "@/lib/types";

export type MemberInput = Omit<Profile, "id" | "status">;

export async function listMembers(filters: { q?: string; year?: number; section?: string; status?: string }, limit = 500): Promise<Profile[]> {
  const where: string[] = [];
  const values: unknown[] = [];
  if (filters.q) { where.push("(register_no LIKE ? OR name LIKE ? OR email LIKE ?)"); values.push(like(filters.q), like(filters.q), like(filters.q)); }
  if (filters.year) { where.push("year = ?"); values.push(filters.year); }
  if (filters.section) { where.push("section LIKE ?"); values.push(like(filters.section)); }
  if (filters.status) { where.push("status = ?"); values.push(filters.status); }
  return query<Profile>(`SELECT ${PROFILE_COLUMNS} FROM profiles ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY name LIMIT ?`, [...values, limit]);
}

export const getMember = (id: string) => queryOne<Profile>(`SELECT ${PROFILE_COLUMNS} FROM profiles WHERE id = ?`, [id]);
export const findMemberByRegister = (registerNo: string) => queryOne<Profile>(`SELECT ${PROFILE_COLUMNS} FROM profiles WHERE register_no = ?`, [registerNo.trim().toUpperCase()]);
export const listAdvisors = () => query<{ id: string; name: string }>("SELECT id, name FROM profiles WHERE role IN ('faculty','librarian','admin','super_admin') AND status = 'active' ORDER BY name");

function checkIdentity(settings: Settings, role: string, registerNo: string | null, email: string) {
  if (role === "student") {
    const pattern = settingText(settings, "register_no_regex", "^[A-Za-z0-9-]{4,30}$");
    let matches = false;
    try { matches = !!registerNo && new RegExp(pattern).test(registerNo); } catch { throw new LibraryError("The configured register number pattern is invalid."); }
    if (!matches) throw new LibraryError("Register number does not match the configured pattern.");
  }
  const domain = settingText(settings, "allowed_email_domain").toLowerCase();
  if (domain && !emailMatchesDomain(email, domain)) throw new LibraryError(`Email must use the ${domain} domain.`);
}

export async function saveMember(actor: Profile, id: string | null, input: MemberInput, password: string | null): Promise<string> {
  const admin = isAdminRole(actor.role);
  const record = { ...input, email: input.email.trim().toLowerCase(), register_no: input.register_no?.trim().toUpperCase() || null };
  if (password && password.length < 8) throw new LibraryError("A password needs at least 8 characters.");
  try {
    return await transaction(async (connection) => {
      const before = id ? await queryOne<Profile>(`SELECT ${PROFILE_COLUMNS} FROM profiles WHERE id = ? FOR UPDATE`, [id], connection) : null;
      if (id && !before) throw new LibraryError("That member does not exist.");
      const staff = STAFF_ROLES.includes(record.role);
      if (!admin) {
        if (staff || (before && STAFF_ROLES.includes(before.role))) throw new LibraryError("Only an administrator can manage staff accounts.");
        if (password) throw new LibraryError("Only an administrator can set passwords.");
      }
      if (before?.id === actor.id && !isAdminRole(record.role)) throw new LibraryError("You cannot remove your own administrator access.");
      checkIdentity(await getSettings(connection), record.role, record.register_no, record.email);
      const columns = ["register_no", "name", "email", "phone", "role", "programme", "department", "year", "semester", "section", "batch", "advisor_id"] as const;
      const values = columns.map((column) => record[column]);
      const memberId = id ?? randomUUID();
      if (id) await execute(`UPDATE profiles SET ${columns.map((column) => `${column} = ?`).join(", ")} WHERE id = ?`, [...values, id], connection);
      else await execute(`INSERT INTO profiles (id, ${columns.join(", ")}) VALUES (?, ${columns.map(() => "?").join(", ")})`, [memberId, ...values], connection);
      if (!staff) {
        // Borrowers never sign in.
        await execute("UPDATE profiles SET password_hash = NULL WHERE id = ?", [memberId], connection);
        await execute("DELETE FROM sessions WHERE user_id = ?", [memberId], connection);
      } else if (password) {
        await execute("UPDATE profiles SET password_hash = ? WHERE id = ?", [hashPassword(password), memberId], connection);
        if (memberId !== actor.id) await execute("DELETE FROM sessions WHERE user_id = ?", [memberId], connection);
      }
      await audit(connection, actor.id, id ? "UPDATE" : "CREATE", "profiles", memberId, before, { ...record, password_changed: !!password && staff });
      return memberId;
    });
  } catch (error) {
    if (isDuplicate(error)) throw new LibraryError("That email or register number already belongs to another member.");
    throw error;
  }
}

export async function noDues(userId: string, connection?: Connection) {
  const loans = await queryOne<{ total: number }>("SELECT COUNT(*) AS total FROM loans WHERE user_id = ? AND status = 'active'", [userId], connection);
  const fines = await queryOne<{ total: number }>("SELECT COALESCE(SUM(GREATEST(amount - waived_amount, 0)), 0) AS total FROM fines WHERE user_id = ? AND status = 'unpaid'", [userId], connection);
  const activeLoans = Number(loans?.total ?? 0);
  const unpaidFines = Number(fines?.total ?? 0);
  return { eligible: activeLoans === 0 && unpaidFines === 0, activeLoans, unpaidFines };
}

export async function setMemberStatus(actor: Profile, userId: string, status: Profile["status"]) {
  if (userId === actor.id) throw new LibraryError("You cannot change your own account status.");
  await transaction(async (connection) => {
    const member = await queryOne<Profile>(`SELECT ${PROFILE_COLUMNS} FROM profiles WHERE id = ? FOR UPDATE`, [userId], connection);
    if (!member) throw new LibraryError("That member does not exist.");
    if (STAFF_ROLES.includes(member.role) && !isAdminRole(actor.role)) throw new LibraryError("Only an administrator can manage staff accounts.");
    if (status === "graduated") {
      if (!isAdminRole(actor.role)) throw new LibraryError("Only an administrator can graduate students.");
      if (member.role !== "student") throw new LibraryError("Only students can graduate.");
      if (!(await noDues(userId, connection)).eligible) throw new LibraryError("Clear this member's loans and fines before graduating them.");
    }
    await execute("UPDATE profiles SET status = ? WHERE id = ?", [status, userId], connection);
    if (status !== "active") await execute("DELETE FROM sessions WHERE user_id = ?", [userId], connection);
    await audit(connection, actor.id, "STATUS", "profiles", userId, { status: member.status }, { status });
  });
}

export async function promoteStudents(actorId: string, programme: string, fromYear: number) {
  return transaction(async (connection) => {
    const perYear = settingNumber(await getSettings(connection), "semesters_per_year", 2);
    const result = await execute(
      "UPDATE profiles SET year = year + 1, semester = LEAST(12, semester + ?) WHERE role = 'student' AND status = 'active' AND programme = ? AND year >= ? AND year < 6",
      [perYear, programme, fromYear], connection);
    await audit(connection, actorId, "PROMOTE", "profiles", programme.slice(0, 100), null, { fromYear, promoted: result.affectedRows });
    return result.affectedRows;
  });
}

const text = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max) || null;

export async function importMembers(actorId: string, rows: Record<string, unknown>[], envDomain: string | null) {
  const settings = await getSettings();
  const errors: RowError[] = [];
  let imported = 0;
  const seen = new Map<string, number>();
  for (const row of rows) {
    const register = String(row.register_no ?? "").trim().toUpperCase();
    seen.set(register, (seen.get(register) ?? 0) + 1);
  }
  for (const [index, row] of rows.entries()) {
    const fail = (field: string, reason: string) => errors.push({ row: index + 1, field, reason });
    const register = String(row.register_no ?? "").trim().toUpperCase();
    const name = text(row.name, 200);
    const email = String(row.email ?? "").trim().toLowerCase();
    const year = row.year === "" || row.year == null ? null : Number(row.year);
    const semester = row.semester === "" || row.semester == null ? null : Number(row.semester);
    if (!register) { fail("register_no", "register_no is required"); continue; }
    if ((seen.get(register) ?? 0) > 1) { fail("register_no", "register_no is duplicated in this file"); continue; }
    if (!name) { fail("name", "name is required"); continue; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { fail("email", "email is invalid"); continue; }
    if (envDomain && !emailMatchesDomain(email, envDomain)) { fail("email", `email must use the ${envDomain} domain`); continue; }
    if (year !== null && !(Number.isInteger(year) && year >= 1 && year <= 6)) { fail("year", "year must be between 1 and 6"); continue; }
    if (semester !== null && !(Number.isInteger(semester) && semester >= 1 && semester <= 12)) { fail("semester", "semester must be between 1 and 12"); continue; }
    try {
      checkIdentity(settings, "student", register, email);
      await transaction(async (connection) => {
        const existing = await queryOne<{ id: string; role: string }>("SELECT id, role FROM profiles WHERE register_no = ? FOR UPDATE", [register], connection);
        if (existing && existing.role !== "student") throw new LibraryError("existing record is not a student");
        const details = [name, email.slice(0, 255), text(row.phone, 40), text(row.programme, 150), text(row.department, 150), year, semester, text(row.section, 80), text(row.batch, 80)];
        const id = existing?.id ?? randomUUID();
        if (existing) await execute("UPDATE profiles SET name = ?, email = ?, phone = ?, programme = ?, department = ?, year = ?, semester = ?, section = ?, batch = ? WHERE id = ?", [...details, id], connection);
        else await execute("INSERT INTO profiles (id, register_no, role, name, email, phone, programme, department, year, semester, section, batch) VALUES (?, ?, 'student', ?, ?, ?, ?, ?, ?, ?, ?, ?)", [id, register, ...details], connection);
        await audit(connection, actorId, "IMPORT", "profiles", id, null, { register_no: register, name, email });
      });
      imported += 1;
    } catch (error) {
      fail("row", isDuplicate(error) ? "email is already assigned to another member" : error instanceof LibraryError ? error.message : "could not be saved");
    }
  }
  return { imported, errors };
}
