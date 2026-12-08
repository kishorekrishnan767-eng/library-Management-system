import "server-only";
import { randomUUID } from "node:crypto";
import { execute, queryOne, type Connection } from "@/lib/db";
import { formatDate, formatINR } from "@/lib/dates";
import { htmlToText, renderTemplate } from "@/lib/notifications/templates";

export type MailContext = { bookTitle?: string; dueDate?: string; fine?: number; daysOverdue?: number; receiptNo?: string; studentName?: string; registerNo?: string };

/**
 * Queues an email to a member from the matching template. The daily job (or the
 * "Send queued email" button) delivers it. The dedupe key makes queuing idempotent.
 */
export async function queueEmail(connection: Connection, userId: string, type: string, dedupeKey: string, context: MailContext, loanId: string | null = null, override?: { subject: string; body: string }) {
  const member = await queryOne<{ name: string; register_no: string | null; email: string }>("SELECT name, register_no, email FROM profiles WHERE id = ?", [userId], connection);
  if (!member?.email) return false;
  const template = override ?? await queryOne<{ subject: string; body: string }>("SELECT subject, body FROM message_templates WHERE type = ? AND active", [type], connection);
  if (!template) return false;
  const library = await queryOne<{ value: unknown }>("SELECT value FROM settings WHERE `key` = 'college_name'", [], connection);
  const values = {
    student_name: context.studentName ?? member.name,
    register_no: context.registerNo ?? member.register_no ?? "",
    book_title: context.bookTitle ?? "",
    due_date: context.dueDate ? formatDate(context.dueDate) : "",
    fine_amount: formatINR(context.fine ?? 0),
    days_overdue: String(context.daysOverdue ?? 0),
    library_name: String(library?.value ?? "Department Library"),
    receipt_no: context.receiptNo ?? "",
  };
  const result = await execute(
    "INSERT IGNORE INTO notifications (id, user_id, type, subject, body, dedupe_key, loan_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [randomUUID(), userId, type, htmlToText(renderTemplate(template.subject, values)).replaceAll("&#39;", "'").replaceAll("&quot;", '"').slice(0, 500), renderTemplate(template.body, values), dedupeKey.slice(0, 190), loanId],
    connection,
  );
  return result.affectedRows > 0;
}
