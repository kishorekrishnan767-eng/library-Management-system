import "server-only";
import { randomUUID } from "node:crypto";
import { audit } from "@/lib/audit";
import { db, execute, query, queryOne, transaction, type Connection } from "@/lib/db";
import { LibraryError } from "@/lib/errors";
import { addCalendarDays, calculateFineFromSnapshot, hasOverlappingFineSlabs } from "@/lib/loan-rules";

export type SettingGroup = "borrowing" | "fines" | "reminders" | "academic" | "library" | "system";
export type SlabInput = { role: "student" | "faculty" | null; from_day: number; to_day: number | null; rate_per_day: number; active: boolean };
export type SettingValue = { key: string; value: unknown };
export type Settings = Map<string, unknown>;

const FINE_KEYS = ["fines_enabled", "faculty_exempt", "cap_type", "cap_value", "count_holidays", "lost_processing_fee", "damaged_percent"];

export async function getSettings(connection: Connection = db()): Promise<Settings> {
  const rows = await query<{ key: string; value: unknown }>("SELECT `key`, value FROM settings", [], connection);
  return new Map(rows.map((row) => [row.key, row.value]));
}

export const settingNumber = (settings: Settings, key: string, fallback: number) => {
  const value = settings.get(key);
  return value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? fallback : Number(value);
};
export const settingBool = (settings: Settings, key: string, fallback = false) => {
  const value = settings.get(key);
  return typeof value === "boolean" ? value : fallback;
};
export const settingText = (settings: Settings, key: string, fallback = "") => {
  const value = settings.get(key);
  return typeof value === "string" && value ? value : fallback;
};
/** Per-role limits such as loan_days and max_books. */
export const settingForRole = (settings: Settings, key: string, role: string, fallback: number) => {
  const value = Number((settings.get(key) as Record<string, unknown> | null)?.[role]);
  return Number.isFinite(value) ? value : fallback;
};

export async function getSlabs(connection: Connection = db()): Promise<(SlabInput & { id: string })[]> {
  return query("SELECT id, role, from_day, to_day, rate_per_day, active FROM fine_slabs ORDER BY role, from_day", [], connection);
}

function validateValue(key: string, value: unknown) {
  const label = key.replaceAll("_", " ");
  const nonNegative = ["grace_days", "max_renewals", "renewal_days", "reservation_hold_days", "block_fine_limit", "cap_value", "lost_processing_fee", "damaged_percent", "days_before_due", "overdue_every_days", "escalate_after_days", "send_hour_ist", "semesters_per_year"];
  if (nonNegative.includes(key) && (typeof value !== "number" || value < 0)) throw new LibraryError(`${label} must be a non-negative number.`);
  if (key === "send_hour_ist" && Number(value) > 23) throw new LibraryError("Reminder send hour must be between 0 and 23.");
  if (key === "damaged_percent" && Number(value) > 100) throw new LibraryError("Damage percentage cannot exceed 100.");
  if (key === "cap_type" && !["flat", "book_price", "none"].includes(String(value))) throw new LibraryError("Fine cap type must be flat, book_price or none.");
  if (key === "loan_days" || key === "max_books") {
    const entries = value && typeof value === "object" ? Object.values(value) : null;
    if (!entries || entries.some((item) => typeof item !== "number" || item < 0)) throw new LibraryError(`${label} must list a non-negative number for each role.`);
  }
  if (key === "register_no_regex") {
    try { new RegExp(String(value)); } catch { throw new LibraryError("Register number pattern is not a valid regular expression."); }
  }
}

async function writeSetting(connection: Connection, actorId: string, group: SettingGroup, { key, value }: SettingValue) {
  const current = await queryOne<{ value: unknown; group_name: string }>("SELECT value, group_name FROM settings WHERE `key` = ?", [key], connection);
  if (!current || current.group_name !== group) throw new LibraryError(`"${key}" is not a ${group} setting.`);
  validateValue(key, value);
  if (JSON.stringify(current.value) === JSON.stringify(value)) return 0;
  await execute("UPDATE settings SET value = CAST(? AS JSON), updated_by = ? WHERE `key` = ?", [JSON.stringify(value ?? null), actorId, key], connection);
  await audit(connection, actorId, "UPDATE", "settings", key, { value: current.value }, { value });
  return 1;
}

export async function saveSettingsGroup(actorId: string, group: SettingGroup, values: SettingValue[]) {
  return transaction(async (connection) => {
    let changed = 0;
    for (const entry of values) changed += await writeSetting(connection, actorId, group, entry);
    return changed;
  });
}

function validateSlabs(slabs: SlabInput[]) {
  if (!slabs.some((slab) => slab.active)) throw new LibraryError("At least one active fine slab is required.");
  for (const slab of slabs) {
    if (slab.from_day < 1 || slab.rate_per_day < 0) throw new LibraryError("Slabs start at day 1 or later and cannot have negative rates.");
    if (slab.to_day !== null && slab.to_day < slab.from_day) throw new LibraryError("A slab cannot end before it starts.");
  }
  if (hasOverlappingFineSlabs(slabs)) throw new LibraryError("Fine slab ranges for the same role cannot overlap.");
}

async function replaceSlabs(connection: Connection, actorId: string, slabs: SlabInput[]) {
  const before = await getSlabs(connection);
  await execute("DELETE FROM fine_slabs", [], connection);
  for (const slab of slabs) {
    await execute("INSERT INTO fine_slabs (id, role, from_day, to_day, rate_per_day, active) VALUES (?, ?, ?, ?, ?, ?)", [randomUUID(), slab.role, slab.from_day, slab.to_day, slab.rate_per_day, slab.active], connection);
  }
  await audit(connection, actorId, "UPDATE", "fine_slabs", "all", before, slabs);
}

async function writeFineRules(connection: Connection, actorId: string, values: SettingValue[], slabs: SlabInput[]) {
  validateSlabs(slabs);
  for (const entry of values) {
    if (!FINE_KEYS.includes(entry.key)) throw new LibraryError(`"${entry.key}" is not a fine setting.`);
    await writeSetting(connection, actorId, "fines", entry);
  }
  await replaceSlabs(connection, actorId, slabs);
}

export async function saveFineRules(actorId: string, values: SettingValue[], slabs: SlabInput[]) {
  await transaction((connection) => writeFineRules(connection, actorId, values, slabs));
  return values.length + slabs.length;
}

/** What a member would be charged under unsaved rules, for the editor's preview. */
export function previewFineRules(input: { days: number; role: "student" | "faculty"; slabs: SlabInput[]; finesEnabled: boolean; facultyExempt: boolean; capType: "flat" | "book_price" | "none"; capValue: number; bookPrice: number }) {
  validateSlabs(input.slabs);
  const active = input.slabs.filter((slab) => slab.active);
  const own = active.filter((slab) => slab.role === input.role);
  const dueDate = "2000-01-01";
  return calculateFineFromSnapshot({
    dueDate,
    graceDays: 0,
    finesEnabled: input.finesEnabled && !(input.role === "faculty" && input.facultyExempt),
    countHolidays: true,
    slabs: own.length ? own : active.filter((slab) => slab.role === null),
    fineCapType: input.capType,
    fineCapValue: input.capValue,
    bookPrice: input.bookPrice,
  }, addCalendarDays(dueDate, input.days));
}

export async function resetSettingsGroup(actorId: string, group: SettingGroup) {
  await transaction(async (connection) => {
    await execute("UPDATE settings SET value = default_value, updated_by = ? WHERE group_name = ?", [actorId, group], connection);
    if (group === "fines") {
      await replaceSlabs(connection, actorId, [
        { role: null, from_day: 1, to_day: 7, rate_per_day: 1, active: true },
        { role: null, from_day: 8, to_day: 14, rate_per_day: 2, active: true },
        { role: null, from_day: 15, to_day: 30, rate_per_day: 5, active: true },
        { role: null, from_day: 31, to_day: null, rate_per_day: 10, active: true },
      ]);
    }
    await audit(connection, actorId, "RESET", "settings", group);
  });
}

export async function importSettings(actorId: string, values: SettingValue[], slabs: SlabInput[]) {
  return transaction(async (connection) => {
    const rows = await query<{ key: string; group_name: SettingGroup }>("SELECT `key`, group_name FROM settings", [], connection);
    const groups = new Map(rows.map((row) => [row.key, row.group_name]));
    // Keys from older exports that no longer exist are ignored.
    const known = values.filter((entry) => groups.has(entry.key));
    if (!known.length) throw new LibraryError("The file contains no recognised settings.");
    for (const entry of known) {
      const group = groups.get(entry.key)!;
      if (group !== "fines") await writeSetting(connection, actorId, group, entry);
    }
    await writeFineRules(connection, actorId, known.filter((entry) => groups.get(entry.key) === "fines"), slabs);
    return known.length;
  });
}
