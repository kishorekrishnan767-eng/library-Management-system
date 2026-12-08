import "server-only";
import { Resend } from "resend";
import { db, execute, query, transaction } from "@/lib/db";
import { daysBetweenIST, formatDate, todayIST } from "@/lib/dates";
import { getEmailEnv } from "@/lib/env";
import { addCalendarDays } from "@/lib/loan-rules";
import { htmlToText } from "@/lib/notifications/templates";
import { activeLoans, expireReservations } from "@/lib/services/circulation";
import { queueEmail, type MailContext } from "@/lib/services/mail";
import { getSettings, settingBool, settingNumber, settingText } from "@/lib/services/settings";

export type ReminderPreview = { email: string; name: string; type: string; subject: string; reason: string };
type Planned = ReminderPreview & { userId: string; dedupe: string; loanId: string | null; context: MailContext; override?: { subject: string; body: string } };

/** Works out which reminders are due today without queuing or sending anything. */
async function plan(): Promise<Planned[]> {
  const today = todayIST();
  const settings = await getSettings();
  const daysBefore = settingNumber(settings, "days_before_due", 2);
  const every = Math.max(1, settingNumber(settings, "overdue_every_days", 3));
  const escalateAfter = Math.max(1, settingNumber(settings, "escalate_after_days", 7));
  const loans = await activeLoans();
  const people = await query<{ id: string; name: string; email: string; role: string; advisor_id: string | null; status: string }>("SELECT id, name, email, role, advisor_id, status FROM profiles");
  const byId = new Map(people.map((person) => [person.id, person]));
  const planned: Planned[] = [];
  const add = (userId: string, type: string, dedupe: string, reason: string, loanId: string | null, context: MailContext, override?: Planned["override"]) => {
    const person = byId.get(userId);
    if (person?.email) planned.push({ userId, type, dedupe, reason, loanId, context, override, email: person.email, name: person.name, subject: override?.subject ?? `${type.replaceAll("_", " ")}: ${context.bookTitle ?? ""}` });
  };
  const escalations: string[] = [];

  for (const loan of loans) {
    const until = daysBetweenIST(today, loan.due_date);
    const late = loan.days_overdue;
    const context: MailContext = { bookTitle: loan.title, dueDate: loan.due_date, fine: loan.accrued_fine, daysOverdue: late };
    if (settingBool(settings, "due_soon_enabled", true) && until === daysBefore && until > 0) add(loan.user_id, "due_soon", `loan:${loan.loan_id}:due_soon:${loan.due_date}`, `Due in ${daysBefore} day(s).`, loan.loan_id, context);
    if (settingBool(settings, "due_today_enabled", true) && until === 0) add(loan.user_id, "due_today", `loan:${loan.loan_id}:due_today:${loan.due_date}`, "Due today.", loan.loan_id, context);
    if (settingBool(settings, "overdue_enabled", true) && late >= 1 && (late - 1) % every === 0) add(loan.user_id, "overdue", `loan:${loan.loan_id}:overdue:${today}`, `${late} day(s) overdue.`, loan.loan_id, context);
    if (settingBool(settings, "escalation_enabled", true) && late === escalateAfter) {
      escalations.push(`${loan.member_name} (${loan.register_no ?? ""}): ${loan.title}, due ${formatDate(loan.due_date)}`);
      const advisor = byId.get(loan.user_id)?.advisor_id;
      if (advisor) add(advisor, "escalation_advisor", `escalate:${loan.loan_id}:advisor`, `Advisee ${loan.member_name} is ${late} day(s) overdue.`, loan.loan_id, { ...context, studentName: loan.member_name, registerNo: loan.register_no ?? "" });
    }
  }

  if (settingBool(settings, "reservation_expiry_enabled", true)) {
    const holds = await query<{ id: string; user_id: string; hold_expires_at: string; title: string }>(
      "SELECT r.id, r.user_id, r.hold_expires_at, b.title FROM reservations r JOIN books b ON b.id = r.book_id WHERE r.status = 'ready' AND r.hold_expires_at = ?", [addCalendarDays(today, 1)]);
    for (const hold of holds) add(hold.user_id, "reservation_expiring", `reservation:${hold.id}:expiring:${today}`, `Hold expires ${formatDate(hold.hold_expires_at)}.`, null, { bookTitle: hold.title, dueDate: hold.hold_expires_at });
  }

  if (escalations.length) {
    const library = settingText(settings, "college_name", "Department Library");
    const list = escalations.map((line) => `<li>${line.replace(/[&<>"']/g, "")}</li>`).join("");
    const override = { subject: `${library}: ${escalations.length} overdue loan escalation(s)`, body: `<p>${escalations.length} loan(s) reached ${escalateAfter} days overdue.</p><ul>${list}</ul>` };
    for (const person of people.filter((item) => item.status === "active" && ["librarian", "admin", "super_admin"].includes(item.role))) {
      add(person.id, "staff_digest", `digest:${today}:${person.id}`, `${escalations.length} loan(s) reached the threshold.`, null, {}, override);
    }
  }
  return planned;
}

export async function previewDailyReminders(): Promise<ReminderPreview[]> {
  return (await plan()).map(({ email, name, type, subject, reason }) => ({ email, name, type, subject, reason }));
}

type Pending = { id: string; email: string; subject: string; body: string; attempts: number };

/** Claims a batch so two runs never send the same message. */
async function claim(): Promise<Pending[]> {
  return transaction(async (connection) => {
    const rows = await query<Pending>(
      `SELECT n.id, p.email, n.subject, n.body, n.attempts FROM notifications n JOIN profiles p ON p.id = n.user_id
       WHERE n.status = 'pending' AND n.attempts < 3 AND (n.claimed_at IS NULL OR n.claimed_at < UTC_TIMESTAMP(3) - INTERVAL 15 MINUTE)
       ORDER BY n.created_at LIMIT 50 FOR UPDATE SKIP LOCKED`, [], connection);
    if (rows.length) await execute("UPDATE notifications SET claimed_at = UTC_TIMESTAMP(3) WHERE id IN (?)", [rows.map((row) => row.id)], connection);
    return rows;
  });
}

export async function runDailyReminders() {
  const expired = await expireReservations();
  let created = 0;
  for (const item of await plan()) {
    if (await queueEmail(db(), item.userId, item.type, item.dedupe, item.context, item.loanId, item.override)) created += 1;
  }
  const env = getEmailEnv();
  const result = { date: todayIST(), expiredReservations: expired, created, sent: 0, failed: 0, emailConfigured: !!env };
  if (!env) return result;

  const settings = await getSettings();
  const address = settingText(settings, "email_sender_address");
  const from = address ? `${settingText(settings, "email_sender_name", "Department Library")} <${address}>` : env.EMAIL_FROM;
  const resend = new Resend(env.RESEND_API_KEY);
  for (let messages = await claim(); messages.length; messages = await claim()) {
    for (const message of messages) {
      try {
        const { error } = await resend.emails.send({ from, to: message.email, subject: message.subject, html: message.body, text: htmlToText(message.body) });
        if (error) throw new Error(error.message);
        await execute("UPDATE notifications SET status = 'sent', sent_at = UTC_TIMESTAMP(3), last_error = NULL WHERE id = ?", [message.id]);
        result.sent += 1;
      } catch (cause) {
        const attempts = message.attempts + 1;
        // The claim is kept on failure so the retry waits for a later run.
        await execute("UPDATE notifications SET status = ?, attempts = ?, last_error = ? WHERE id = ?",
          [attempts >= 3 ? "failed" : "pending", attempts, (cause instanceof Error ? cause.message : "Email delivery failed").slice(0, 1000), message.id]);
        result.failed += 1;
      }
    }
  }
  return result;
}
