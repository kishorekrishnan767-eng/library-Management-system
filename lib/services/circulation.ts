import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolConnection } from "mysql2/promise";
import { audit } from "@/lib/audit";
import { db, execute, isDuplicate, query, queryOne, transaction, type Connection } from "@/lib/db";
import { daysBetweenIST, formatINR, todayIST } from "@/lib/dates";
import { LibraryError } from "@/lib/errors";
import { addCalendarDays, calculateDueDate, calculateFineFromSnapshot, type FineSlab } from "@/lib/loan-rules";
import { queueEmail } from "@/lib/services/mail";
import { getSettings, getSlabs, settingBool, settingForRole, settingNumber, settingText, type Settings } from "@/lib/services/settings";
import type { Profile, ReturnCondition } from "@/lib/types";

/** Rules are copied onto each loan so later setting changes do not alter it. */
export type Snapshot = {
  loan_days: number; grace_days: number; max_renewals: number; renewal_days: number;
  renew_if_reserved: boolean; renew_when_overdue: boolean; extend_to_working_day: boolean;
  fines_enabled: boolean; fine_cap_type: "flat" | "book_price" | "none"; fine_cap_value: number;
  count_holidays: boolean; slabs: FineSlab[]; book_price: number | null;
  lost_processing_fee: number; damaged_percent: number;
};

type Loan = { id: string; copy_id: string; user_id: string; due_date: string; renewals_count: number; status: "active" | "returned" | "lost"; rules_snapshot: Snapshot };
type Copy = { id: string; book_id: string; accession_no: string; status: string; title: string; price: number | null; is_active: boolean };
export type Calendar = { holidays: Set<string>; sundayClosed: boolean };

export async function getCalendar(connection: Connection = db()): Promise<Calendar> {
  const rows = await query<{ holiday_date: string }>("SELECT holiday_date FROM holidays", [], connection);
  const sunday = await queryOne<{ value: unknown }>("SELECT value FROM settings WHERE `key` = 'sunday_closed'", [], connection);
  return { holidays: new Set(rows.map((row) => row.holiday_date)), sundayClosed: sunday?.value !== false };
}

export function loanFine(loan: { due_date: string; rules_snapshot: Snapshot }, calendar: Calendar, asOf = todayIST()): number {
  const rules = loan.rules_snapshot;
  return calculateFineFromSnapshot({
    dueDate: loan.due_date, graceDays: rules.grace_days, finesEnabled: rules.fines_enabled, countHolidays: rules.count_holidays,
    slabs: rules.slabs, fineCapType: rules.fine_cap_type, fineCapValue: rules.fine_cap_value, bookPrice: rules.book_price,
  }, asOf, calendar.holidays, calendar.sundayClosed);
}

async function makeSnapshot(connection: Connection, settings: Settings, role: string, bookPrice: number | null): Promise<Snapshot> {
  const slabs = (await getSlabs(connection)).filter((slab) => slab.active);
  const own = slabs.filter((slab) => slab.role === role);
  return {
    loan_days: settingForRole(settings, "loan_days", role, 14),
    grace_days: settingNumber(settings, "grace_days", 0),
    max_renewals: settingNumber(settings, "max_renewals", 0),
    renewal_days: settingNumber(settings, "renewal_days", 0),
    renew_if_reserved: settingBool(settings, "renew_if_reserved"),
    renew_when_overdue: settingBool(settings, "renew_when_overdue"),
    extend_to_working_day: settingBool(settings, "extend_to_working_day", true),
    fines_enabled: settingBool(settings, "fines_enabled") && !(role === "faculty" && settingBool(settings, "faculty_exempt")),
    fine_cap_type: settingText(settings, "cap_type", "book_price") as Snapshot["fine_cap_type"],
    fine_cap_value: settingNumber(settings, "cap_value", 0),
    count_holidays: settingBool(settings, "count_holidays"),
    slabs: (own.length ? own : slabs.filter((slab) => slab.role === null)).map(({ from_day, to_day, rate_per_day }) => ({ from_day, to_day, rate_per_day })),
    book_price: bookPrice,
    lost_processing_fee: settingNumber(settings, "lost_processing_fee", 0),
    damaged_percent: settingNumber(settings, "damaged_percent", 0),
  };
}

function dueDateFor(settings: Settings, calendar: Calendar, role: string, today = todayIST()): string {
  const due = calculateDueDate(today, settingForRole(settings, "loan_days", role, 14), {
    extendToWorkingDay: settingBool(settings, "extend_to_working_day", true), holidayDates: calendar.holidays, sundayClosed: calendar.sundayClosed,
  });
  const deadline = settingText(settings, "semester_return_deadline");
  // A deadline already in the past is ignored so new loans are not born overdue.
  return deadline && deadline >= today && deadline < due ? deadline : due;
}

async function findCopy(connection: Connection, copyId: string, lock = false) {
  if (lock) await queryOne("SELECT id FROM book_copies WHERE id = ? FOR UPDATE", [copyId], connection);
  return queryOne<Copy>("SELECT c.id, c.book_id, c.accession_no, c.status, b.title, b.price, b.is_active FROM book_copies c JOIN books b ON b.id = c.book_id WHERE c.id = ?", [copyId], connection);
}

/** Every reason this member cannot borrow this copy; empty when the issue may go ahead. */
async function issueProblems(connection: Connection, settings: Settings, member: Profile, copy: Copy): Promise<string[]> {
  const problems: string[] = [];
  if (member.status !== "active") problems.push("This member account is not active.");
  if (!copy.is_active) problems.push("This title is archived.");
  if (copy.status === "on_hold") {
    const hold = await queryOne("SELECT id FROM reservations WHERE copy_id = ? AND user_id = ? AND status = 'ready'", [copy.id, member.id], connection);
    if (!hold) problems.push("This copy is reserved for another member.");
  } else if (copy.status !== "available") {
    problems.push(`This copy is not available (it is ${copy.status}).`);
  }
  const loans = await queryOne<{ active: number; overdue: number }>("SELECT COUNT(*) AS active, COALESCE(SUM(due_date < ?), 0) AS overdue FROM loans WHERE user_id = ? AND status = 'active'", [todayIST(), member.id], connection);
  const limit = settingForRole(settings, "max_books", member.role, 3);
  if (Number(loans?.active ?? 0) >= limit) problems.push(`The member has reached the limit of ${limit} books.`);
  if (settingBool(settings, "block_if_overdue") && Number(loans?.overdue ?? 0) > 0) problems.push("The member has an overdue book.");
  const fines = await queryOne<{ total: number }>("SELECT COALESCE(SUM(GREATEST(amount - waived_amount, 0)), 0) AS total FROM fines WHERE user_id = ? AND status = 'unpaid'", [member.id], connection);
  const fineLimit = settingNumber(settings, "block_fine_limit", 0);
  if (Number(fines?.total ?? 0) > fineLimit) problems.push(`Unpaid fines are above the ${formatINR(fineLimit)} limit.`);
  return problems;
}

export async function validateIssue(userId: string, copyId: string) {
  const [member, copy, settings, calendar] = await Promise.all([
    queryOne<Profile>("SELECT * FROM profiles WHERE id = ?", [userId]), findCopy(db(), copyId), getSettings(), getCalendar(),
  ]);
  if (!member) throw new LibraryError("No such member.");
  if (!copy) throw new LibraryError("No such copy.");
  const errors = await issueProblems(db(), settings, member, copy);
  return { eligible: errors.length === 0, errors, bookTitle: copy.title, dueDate: dueDateFor(settings, calendar, member.role) };
}

export async function issueBook(actorId: string, userId: string, copyId: string) {
  return transaction(async (connection) => {
    // Locking the member serialises two counters issuing to the same person.
    const member = await queryOne<Profile>("SELECT * FROM profiles WHERE id = ? FOR UPDATE", [userId], connection);
    if (!member) throw new LibraryError("No such member.");
    const copy = await findCopy(connection, copyId, true);
    if (!copy) throw new LibraryError("No such copy.");
    const settings = await getSettings(connection);
    const problems = await issueProblems(connection, settings, member, copy);
    if (problems.length) throw new LibraryError(problems.join(" "));
    const dueDate = dueDateFor(settings, await getCalendar(connection), member.role);
    const loanId = randomUUID();
    await execute("INSERT INTO loans (id, copy_id, user_id, issued_by, due_date, rules_snapshot) VALUES (?, ?, ?, ?, ?, ?)",
      [loanId, copyId, userId, actorId, dueDate, JSON.stringify(await makeSnapshot(connection, settings, member.role, copy.price))], connection);
    await execute("UPDATE book_copies SET status = 'issued' WHERE id = ?", [copyId], connection);
    await execute("UPDATE reservations SET status = 'fulfilled', fulfilled_loan_id = ? WHERE user_id = ? AND book_id = ? AND status IN ('waiting','ready')", [loanId, userId, copy.book_id], connection);
    await queueEmail(connection, userId, "issue_confirmation", `issue:${loanId}`, { bookTitle: copy.title, dueDate }, loanId);
    await audit(connection, actorId, "ISSUE", "loans", loanId, null, { member: member.name, register_no: member.register_no, book: copy.title, accession_no: copy.accession_no, due_date: dueDate });
    return { loanId, dueDate, bookTitle: copy.title, memberName: member.name };
  });
}

/** Hands a free copy to the next person waiting, or puts it back on the shelf. */
export async function promoteNextReservation(connection: PoolConnection, bookId: string, copyId: string) {
  const next = await queryOne<{ id: string; user_id: string }>("SELECT id, user_id FROM reservations WHERE book_id = ? AND status = 'waiting' ORDER BY created_at, id LIMIT 1 FOR UPDATE", [bookId], connection);
  if (!next) {
    await execute("UPDATE book_copies SET status = 'available' WHERE id = ?", [copyId], connection);
    return null;
  }
  const settings = await getSettings(connection);
  const expires = addCalendarDays(todayIST(), settingNumber(settings, "reservation_hold_days", 2));
  await execute("UPDATE book_copies SET status = 'on_hold' WHERE id = ?", [copyId], connection);
  await execute("UPDATE reservations SET status = 'ready', ready_at = UTC_TIMESTAMP(3), hold_expires_at = ?, copy_id = ? WHERE id = ?", [expires, copyId, next.id], connection);
  if (settingBool(settings, "reservation_ready_enabled", true)) {
    const book = await queryOne<{ title: string }>("SELECT title FROM books WHERE id = ?", [bookId], connection);
    await queueEmail(connection, next.user_id, "reservation_ready", `reservation:${next.id}:ready`, { bookTitle: book?.title, dueDate: expires });
  }
  return next.id;
}

async function lockActiveLoan(connection: PoolConnection, loanId: string): Promise<Loan> {
  const loan = await queryOne<Loan>("SELECT * FROM loans WHERE id = ? FOR UPDATE", [loanId], connection);
  if (!loan) throw new LibraryError("That loan does not exist.");
  if (loan.status !== "active") throw new LibraryError("This book has already been returned.");
  return loan;
}

function conditionCharge(loan: Loan, copyPrice: number | null, condition: ReturnCondition) {
  const price = loan.rules_snapshot.book_price ?? copyPrice ?? 0;
  if (condition === "lost") return price + loan.rules_snapshot.lost_processing_fee;
  if (condition === "damaged") return Math.round(price * loan.rules_snapshot.damaged_percent) / 100;
  return 0;
}

/** A lost book is charged its replacement value; a returned one its overdue days. */
function returnCharges(loan: Loan, calendar: Calendar, copyPrice: number | null, condition: ReturnCondition) {
  const overdueFine = condition === "lost" ? 0 : loanFine(loan, calendar);
  const conditionFine = conditionCharge(loan, copyPrice, condition);
  return { overdueFine, conditionFine, total: overdueFine + conditionFine };
}

export async function previewReturn(loanId: string, condition: ReturnCondition) {
  const loan = await queryOne<Loan>("SELECT * FROM loans WHERE id = ?", [loanId]);
  if (!loan || loan.status !== "active") throw new LibraryError("This book has already been returned.");
  const copy = await findCopy(db(), loan.copy_id);
  return { bookTitle: copy?.title ?? "Library book", dueDate: loan.due_date, ...returnCharges(loan, await getCalendar(), copy?.price ?? null, condition) };
}

async function addFine(connection: Connection, loan: Loan, amount: number, reason: "overdue" | "lost" | "damaged") {
  if (amount > 0) await execute("INSERT INTO fines (id, loan_id, user_id, amount, reason) VALUES (?, ?, ?, ?, ?)", [randomUUID(), loan.id, loan.user_id, amount, reason], connection);
}

export async function returnBook(actorId: string, loanId: string, condition: ReturnCondition) {
  return transaction(async (connection) => {
    const loan = await lockActiveLoan(connection, loanId);
    const copy = await findCopy(connection, loan.copy_id, true);
    if (!copy) throw new LibraryError("No such copy.");
    const charges = returnCharges(loan, await getCalendar(connection), copy.price, condition);
    const status = condition === "lost" ? "lost" : "returned";
    await execute("UPDATE loans SET status = ?, returned_at = UTC_TIMESTAMP(3), returned_to = ?, fine_amount = ? WHERE id = ?", [status, actorId, charges.total, loanId], connection);
    await addFine(connection, loan, charges.overdueFine, "overdue");
    if (condition === "ok") {
      await promoteNextReservation(connection, copy.book_id, copy.id);
    } else {
      await addFine(connection, loan, charges.conditionFine, condition);
      await execute("UPDATE book_copies SET status = ?, condition_note = ? WHERE id = ?", [condition, condition === "lost" ? "Reported lost" : "Marked damaged on return", copy.id], connection);
      const spare = await queryOne<{ id: string }>("SELECT id FROM book_copies WHERE book_id = ? AND status = 'available' ORDER BY copy_no LIMIT 1 FOR UPDATE", [copy.book_id], connection);
      if (spare) await promoteNextReservation(connection, copy.book_id, spare.id);
    }
    await audit(connection, actorId, condition === "lost" ? "MARK_LOST" : "RETURN", "loans", loanId, { status: "active" }, { status, condition, fine: charges.total, book: copy.title, accession_no: copy.accession_no });
    return { fine: charges.total, bookTitle: copy.title };
  });
}

async function renewalProblem(connection: Connection, loan: Loan): Promise<string | null> {
  if (loan.status !== "active") return "This book has already been returned.";
  const member = await queryOne<{ status: string }>("SELECT status FROM profiles WHERE id = ?", [loan.user_id], connection);
  if (member?.status !== "active") return "This member account is not active.";
  if (loan.renewals_count >= loan.rules_snapshot.max_renewals) return "This loan has reached its renewal limit.";
  if (loan.due_date < todayIST() && !loan.rules_snapshot.renew_when_overdue) return "Overdue books cannot be renewed.";
  if (!loan.rules_snapshot.renew_if_reserved) {
    const waiting = await queryOne("SELECT r.id FROM reservations r JOIN book_copies c ON c.book_id = r.book_id WHERE c.id = ? AND r.status = 'waiting' AND r.user_id <> ? LIMIT 1", [loan.copy_id, loan.user_id], connection);
    if (waiting) return "Another member is waiting for this book.";
  }
  return null;
}

async function renewedDueDate(connection: Connection, loan: Loan) {
  const calendar = await getCalendar(connection);
  return calculateDueDate(loan.due_date, loan.rules_snapshot.renewal_days, { extendToWorkingDay: loan.rules_snapshot.extend_to_working_day, holidayDates: calendar.holidays, sundayClosed: calendar.sundayClosed });
}

export async function validateRenewal(loanId: string) {
  const loan = await queryOne<Loan>("SELECT * FROM loans WHERE id = ?", [loanId]);
  if (!loan) return { eligible: false as const, reason: "That loan does not exist." };
  const reason = await renewalProblem(db(), loan);
  return reason ? { eligible: false as const, reason } : { eligible: true as const, dueDate: await renewedDueDate(db(), loan), currentDueDate: loan.due_date };
}

export async function renewLoan(actorId: string, loanId: string) {
  return transaction(async (connection) => {
    const loan = await lockActiveLoan(connection, loanId);
    const problem = await renewalProblem(connection, loan);
    if (problem) throw new LibraryError(problem);
    const dueDate = await renewedDueDate(connection, loan);
    await execute("UPDATE loans SET due_date = ?, renewals_count = renewals_count + 1 WHERE id = ?", [dueDate, loanId], connection);
    const copy = await findCopy(connection, loan.copy_id);
    await queueEmail(connection, loan.user_id, "issue_confirmation", `renew:${loanId}:${loan.renewals_count + 1}`, { bookTitle: copy?.title, dueDate }, loanId);
    await audit(connection, actorId, "RENEW", "loans", loanId, { due_date: loan.due_date }, { due_date: dueDate });
    return { dueDate, bookTitle: copy?.title ?? "Library book" };
  });
}

export async function createReservation(actorId: string, userId: string, bookId: string) {
  try {
    return await transaction(async (connection) => {
      const member = await queryOne<{ status: string; name: string }>("SELECT status, name FROM profiles WHERE id = ?", [userId], connection);
      if (member?.status !== "active") throw new LibraryError("Only active members can reserve books.");
      const book = await queryOne<{ title: string }>("SELECT title FROM books WHERE id = ? AND is_active FOR UPDATE", [bookId], connection);
      if (!book) throw new LibraryError("That title is not in the active catalogue.");
      const copies = await queryOne<{ total: number; available: number }>("SELECT COUNT(*) AS total, COALESCE(SUM(status = 'available'), 0) AS available FROM book_copies WHERE book_id = ? AND status IN ('available','issued','on_hold')", [bookId], connection);
      if (!Number(copies?.total)) throw new LibraryError("This title has no copies in circulation.");
      if (Number(copies?.available)) throw new LibraryError("A copy is on the shelf. Issue it instead of reserving.");
      const borrowed = await queryOne("SELECT l.id FROM loans l JOIN book_copies c ON c.id = l.copy_id WHERE l.user_id = ? AND l.status = 'active' AND c.book_id = ?", [userId, bookId], connection);
      if (borrowed) throw new LibraryError("This member already has a copy of the book.");
      const id = randomUUID();
      await execute("INSERT INTO reservations (id, book_id, user_id) VALUES (?, ?, ?)", [id, bookId, userId], connection);
      await audit(connection, actorId, "RESERVE", "reservations", id, null, { member: member.name, book: book.title });
      return { id, bookTitle: book.title };
    });
  } catch (error) {
    if (isDuplicate(error)) throw new LibraryError("This member already has an open reservation for the book.");
    throw error;
  }
}

export async function cancelReservation(actorId: string, reservationId: string) {
  await transaction(async (connection) => {
    const row = await queryOne<{ book_id: string; copy_id: string | null; status: string }>("SELECT book_id, copy_id, status FROM reservations WHERE id = ? FOR UPDATE", [reservationId], connection);
    if (!row || !["waiting", "ready"].includes(row.status)) throw new LibraryError("This reservation is no longer open.");
    await execute("UPDATE reservations SET status = 'cancelled' WHERE id = ?", [reservationId], connection);
    if (row.status === "ready" && row.copy_id) await promoteNextReservation(connection, row.book_id, row.copy_id);
    await audit(connection, actorId, "CANCEL", "reservations", reservationId, { status: row.status }, { status: "cancelled" });
  });
}

export async function expireReservations(actorId: string | null = null): Promise<number> {
  return transaction(async (connection) => {
    const rows = await query<{ id: string; book_id: string; copy_id: string | null }>("SELECT id, book_id, copy_id FROM reservations WHERE status = 'ready' AND hold_expires_at < ? ORDER BY hold_expires_at, created_at FOR UPDATE", [todayIST()], connection);
    for (const row of rows) {
      await execute("UPDATE reservations SET status = 'expired' WHERE id = ?", [row.id], connection);
      if (row.copy_id) await promoteNextReservation(connection, row.book_id, row.copy_id);
      await audit(connection, actorId, "EXPIRE", "reservations", row.id);
    }
    return rows.length;
  });
}

type Fine = { id: string; loan_id: string; user_id: string; amount: number; waived_amount: number; status: string };

async function lockUnpaidFine(connection: PoolConnection, fineId: string) {
  const fine = await queryOne<Fine>("SELECT * FROM fines WHERE id = ? FOR UPDATE", [fineId], connection);
  if (!fine) throw new LibraryError("That fine does not exist.");
  if (fine.status !== "unpaid") throw new LibraryError("This fine is already settled.");
  return fine;
}

const paise = (value: number) => Math.round(value * 100);

export async function nextSequence(connection: Connection, name: "accession" | "receipt"): Promise<number> {
  const result = await execute("UPDATE sequences SET value = LAST_INSERT_ID(value + 1) WHERE name = ?", [name], connection);
  return result.insertId;
}

export async function payFine(actorId: string, fineId: string, amount: number) {
  return transaction(async (connection) => {
    const fine = await lockUnpaidFine(connection, fineId);
    const due = (paise(fine.amount) - paise(fine.waived_amount)) / 100;
    if (paise(amount) !== paise(due)) throw new LibraryError(`The payment must be exactly ${formatINR(due)}.`);
    const receiptNo = `RCPT-${todayIST().slice(0, 4)}-${String(await nextSequence(connection, "receipt")).padStart(6, "0")}`;
    await execute("UPDATE fines SET status = 'paid', paid_at = UTC_TIMESTAMP(3), receipt_no = ? WHERE id = ?", [receiptNo, fineId], connection);
    const book = await queryOne<{ title: string }>("SELECT b.title FROM loans l JOIN book_copies c ON c.id = l.copy_id JOIN books b ON b.id = c.book_id WHERE l.id = ?", [fine.loan_id], connection);
    await queueEmail(connection, fine.user_id, "fine_receipt", `fine:${fineId}:receipt`, { bookTitle: book?.title, receiptNo, fine: due }, fine.loan_id);
    await audit(connection, actorId, "PAY", "fines", fineId, { status: "unpaid" }, { status: "paid", receipt_no: receiptNo, amount: due });
    return { receiptNo };
  });
}

export async function waiveFine(actorId: string, fineId: string, amount: number, reason: string) {
  if (reason.trim().length < 5) throw new LibraryError("Give a waiver reason of at least five characters.");
  await transaction(async (connection) => {
    const fine = await lockUnpaidFine(connection, fineId);
    const remaining = paise(fine.amount) - paise(fine.waived_amount);
    if (paise(amount) <= 0 || paise(amount) > remaining) throw new LibraryError(`The waiver must be between ₹0.01 and ${formatINR(remaining / 100)}.`);
    const waived = (paise(fine.waived_amount) + paise(amount)) / 100;
    await execute("UPDATE fines SET waived_by = ?, waive_reason = ?, waived_amount = ?, status = ? WHERE id = ?",
      [actorId, reason.trim(), waived, paise(waived) >= paise(fine.amount) ? "waived" : "unpaid", fineId], connection);
    await audit(connection, actorId, "WAIVE", "fines", fineId, { waived_amount: fine.waived_amount }, { waived_amount: waived, reason: reason.trim() });
  });
}

export type LoanWithFine = {
  loan_id: string; user_id: string; register_no: string | null; member_name: string; member_email: string;
  accession_no: string; book_id: string; title: string; issued_at: string; due_date: string; renewals_count: number;
  days_overdue: number; accrued_fine: number;
};

/** Active loans with how late they are and what they would cost if returned today. `where` must be a constant SQL fragment. */
export async function activeLoans(options: { where?: string; values?: unknown[]; order?: string; limit?: number } = {}): Promise<LoanWithFine[]> {
  const rows = await query<Omit<LoanWithFine, "days_overdue" | "accrued_fine"> & { rules_snapshot: Snapshot }>(
    `SELECT l.id AS loan_id, l.user_id, p.register_no, p.name AS member_name, p.email AS member_email, c.accession_no, c.book_id, b.title,
       l.issued_at, l.due_date, l.renewals_count, l.rules_snapshot
     FROM loans l JOIN profiles p ON p.id = l.user_id JOIN book_copies c ON c.id = l.copy_id JOIN books b ON b.id = c.book_id
     WHERE l.status = 'active' ${options.where ? `AND ${options.where}` : ""} ORDER BY ${options.order ?? "l.due_date, p.name"} LIMIT ?`,
    [...(options.values ?? []), options.limit ?? 100000],
  );
  const calendar = await getCalendar();
  const today = todayIST();
  return rows.map(({ rules_snapshot, ...row }) => ({ ...row, days_overdue: Math.max(0, daysBetweenIST(row.due_date, today)), accrued_fine: loanFine({ due_date: row.due_date, rules_snapshot }, calendar, today) }));
}
