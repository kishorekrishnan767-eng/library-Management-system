import "server-only";
import { query } from "@/lib/db";
import { activeLoans } from "@/lib/services/circulation";

export const reportKinds = ["overdue", "current-issues", "history-member", "history-book", "inventory", "popular-books", "fines", "lost-damaged", "reminder-log"] as const;
export type ReportKind = typeof reportKinds[number];
export type ReportRow = Record<string, string | number | null>;
export type ReportData = { title: string; columns: string[]; rows: ReportRow[] };

const titles: Record<ReportKind, string> = {
  overdue: "Overdue loans", "current-issues": "Current issues", "history-member": "Borrowing history by member", "history-book": "Borrowing history by book",
  inventory: "Inventory by copy status", "popular-books": "Popular books", fines: "Fines collected and waived", "lost-damaged": "Lost and damaged items", "reminder-log": "Reminder delivery log",
};

/** Formats a stored UTC timestamp as an IST "YYYY-MM-DD HH:mm". */
const istStamp = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
const stamp = (value: unknown) => (typeof value === "string" && value ? istStamp.format(new Date(value)) : null);

/** The UTC instants that bound an inclusive IST date range. */
function range(from: string, to: string): [Date, Date] {
  return [new Date(`${from}T00:00:00+05:30`), new Date(`${to}T23:59:59.999+05:30`)];
}

export async function loadReport(kind: ReportKind, fromDate: string, toDate: string, search: string): Promise<ReportData> {
  const between = range(fromDate, toDate);
  let rows: ReportRow[] = [];
  if (kind === "overdue") {
    const loans = await activeLoans({ where: "l.due_date >= ? AND l.due_date <= ?", values: [fromDate, toDate] });
    rows = loans.filter((loan) => loan.days_overdue > 0).map((loan) => ({ "Register no.": loan.register_no, Member: loan.member_name, Book: loan.title, Accession: loan.accession_no, "Due date": loan.due_date, "Days overdue": loan.days_overdue, "Fine estimate": loan.accrued_fine }));
  } else if (kind === "current-issues") {
    const loans = await activeLoans({ where: "l.issued_at BETWEEN ? AND ?", values: between, order: "l.issued_at DESC" });
    rows = loans.map((loan) => ({ "Register no.": loan.register_no, Member: loan.member_name, Book: loan.title, Accession: loan.accession_no, "Issued at": stamp(loan.issued_at), "Due date": loan.due_date, Renewals: loan.renewals_count, Status: loan.days_overdue ? "overdue" : "active" }));
  } else if (kind === "history-member" || kind === "history-book") {
    const history = await query<Record<string, string | number | null>>(
      `SELECT p.register_no, p.name, b.title, c.accession_no, l.status, l.issued_at, l.due_date, l.returned_at, l.renewals_count, l.fine_amount
       FROM loans l JOIN profiles p ON p.id = l.user_id JOIN book_copies c ON c.id = l.copy_id JOIN books b ON b.id = c.book_id
       WHERE l.issued_at BETWEEN ? AND ? ORDER BY l.issued_at DESC LIMIT 20000`, between);
    rows = history.map((loan) => ({ "Register no.": loan.register_no, Member: loan.name, Book: loan.title, Accession: loan.accession_no, Status: loan.status, "Issued at": stamp(loan.issued_at), "Due date": loan.due_date, "Returned at": stamp(loan.returned_at), Renewals: loan.renewals_count, "Fine recorded": loan.fine_amount }));
  } else if (kind === "popular-books") {
    const popular = await query<{ title: string; author: string | null; total: number }>(
      `SELECT b.title, b.author, COUNT(*) AS total FROM loans l JOIN book_copies c ON c.id = l.copy_id JOIN books b ON b.id = c.book_id
       WHERE l.issued_at BETWEEN ? AND ? GROUP BY b.id, b.title, b.author ORDER BY total DESC, b.title LIMIT 100`, between);
    rows = popular.map((book, index) => ({ Rank: index + 1, Book: book.title, Author: book.author, "Borrow count": Number(book.total) }));
  } else if (kind === "inventory") {
    // Inventory is the stock as it stands now, so the date range does not apply.
    const copies = await query<Record<string, string | number | null>>(
      `SELECT c.accession_no, c.copy_no, b.title, b.author, b.isbn, b.shelf_location, c.status, c.condition_note, c.created_at
       FROM book_copies c JOIN books b ON b.id = c.book_id ORDER BY c.accession_no LIMIT 50000`);
    rows = copies.map((copy) => ({ Accession: copy.accession_no, "Copy no.": copy.copy_no, Book: copy.title, Author: copy.author, ISBN: copy.isbn, Shelf: copy.shelf_location, Status: copy.status, Condition: copy.condition_note, "Added at": stamp(copy.created_at) }));
  } else if (kind === "fines" || kind === "lost-damaged") {
    const fines = await query<Record<string, string | number | null>>(
      `SELECT p.register_no, p.name, b.title, c.accession_no, f.reason, f.amount, f.waived_amount, f.status, f.receipt_no, f.created_at, f.paid_at, f.waive_reason
       FROM fines f JOIN profiles p ON p.id = f.user_id JOIN loans l ON l.id = f.loan_id JOIN book_copies c ON c.id = l.copy_id JOIN books b ON b.id = c.book_id
       WHERE f.created_at BETWEEN ? AND ? ${kind === "lost-damaged" ? "AND f.reason IN ('lost','damaged')" : ""} ORDER BY f.created_at DESC LIMIT 20000`, between);
    rows = fines.map((fine) => ({ "Register no.": fine.register_no, Member: fine.name, Book: fine.title, Accession: fine.accession_no, Reason: fine.reason, Amount: fine.amount, Waived: fine.waived_amount, Status: fine.status, Receipt: fine.receipt_no, "Recorded at": stamp(fine.created_at), "Paid at": stamp(fine.paid_at), "Waiver reason": fine.waive_reason }));
  } else {
    const notices = await query<Record<string, string | number | null>>(
      `SELECT n.type, n.status, p.name, p.register_no, p.email, n.subject, n.attempts, n.last_error, n.created_at, n.sent_at
       FROM notifications n JOIN profiles p ON p.id = n.user_id WHERE n.created_at BETWEEN ? AND ? ORDER BY n.created_at DESC LIMIT 20000`, between);
    rows = notices.map((notice) => ({ Type: notice.type, Status: notice.status, Member: notice.name, "Register no.": notice.register_no, Email: notice.email, Subject: notice.subject, Attempts: notice.attempts, Error: notice.last_error, "Created at": stamp(notice.created_at), "Sent at": stamp(notice.sent_at) }));
  }
  const needle = search.toLowerCase().trim();
  if (needle) {
    const keys = kind === "history-member" ? ["Register no.", "Member"] : kind === "history-book" ? ["Book", "Accession"] : null;
    rows = rows.filter((row) => (keys ? keys.map((key) => row[key]) : Object.values(row)).some((value) => String(value ?? "").toLowerCase().includes(needle)));
  }
  return { title: titles[kind], columns: rows.length ? Object.keys(rows[0]) : [], rows };
}
