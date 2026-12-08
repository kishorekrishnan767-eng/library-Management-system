import Link from "next/link";
import { BookOpen, CalendarDays, Coins, Layers, TriangleAlert, type LucideIcon } from "lucide-react";
import { Books3D } from "@/components/book-scene-lazy";
import { CountUp, Reveal, Tilt } from "@/components/motion";
import { PageHeading } from "@/components/page-heading";
import { ScanBar } from "@/components/scan-bar";
import { query, queryOne } from "@/lib/db";
import { formatINR, todayIST } from "@/lib/dates";
import { activeLoans } from "@/lib/services/circulation";

const shortDate = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
const shortTime = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
const dayLabel = (value: string) => shortDate.format(new Date(`${value}T00:00:00+05:30`));

type Recent = { id: string; issued_at: string; due_date: string; title: string; name: string; register_no: string | null };

export default async function AdminDashboardPage() {
  const today = todayIST();
  const startOfDay = new Date(`${today}T00:00:00+05:30`);
  const [counts, fines, overdue, dueToday, recent, slab] = await Promise.all([
    queryOne<{ issued_today: number; active_loans: number; due_today: number; overdue: number }>(
      `SELECT (SELECT COUNT(*) FROM loans WHERE issued_at >= ?) AS issued_today,
         (SELECT COUNT(*) FROM loans WHERE status = 'active') AS active_loans,
         (SELECT COUNT(*) FROM loans WHERE status = 'active' AND due_date = ?) AS due_today,
         (SELECT COUNT(*) FROM loans WHERE status = 'active' AND due_date < ?) AS overdue`, [startOfDay, today, today]),
    queryOne<{ total: number }>("SELECT COALESCE(SUM(GREATEST(amount - waived_amount, 0)), 0) AS total FROM fines WHERE status = 'unpaid'"),
    activeLoans({ where: "l.due_date < ?", values: [today], limit: 6 }),
    activeLoans({ where: "l.due_date = ?", values: [today], limit: 5 }),
    query<Recent>(
      `SELECT l.id, l.issued_at, l.due_date, b.title, p.name, p.register_no FROM loans l JOIN profiles p ON p.id = l.user_id
       JOIN book_copies c ON c.id = l.copy_id JOIN books b ON b.id = c.book_id ORDER BY l.issued_at DESC LIMIT 5`),
    queryOne<{ rate_per_day: number }>("SELECT rate_per_day FROM fine_slabs WHERE active AND role IS NULL ORDER BY from_day LIMIT 1"),
  ]);

  const number = (value: unknown) => Number(value ?? 0);
  const kpis: { label: string; value: number; icon: LucideIcon; href: string; currency?: boolean; alert?: boolean }[] = [
    { label: "Issued today", value: number(counts?.issued_today), icon: BookOpen, href: "/admin/reports?kind=current-issues" },
    { label: "Active loans", value: number(counts?.active_loans), icon: Layers, href: "/admin/reports?kind=current-issues" },
    { label: "Due today", value: number(counts?.due_today), icon: CalendarDays, href: "#due-today" },
    { label: "Overdue", value: number(counts?.overdue), icon: TriangleAlert, href: "/admin/reports?kind=overdue", alert: number(counts?.overdue) > 0 },
    { label: "Unpaid fines", value: number(fines?.total), icon: Coins, href: "/admin/fines?status=unpaid", currency: true, alert: number(fines?.total) > 0 },
  ];

  return <>
    <PageHeading title="Library dashboard" description="Overview of today's library activity, loans, and overdue items."
      art={<Books3D className="absolute inset-y-0 right-4 hidden w-72 lg:block xl:right-16" />} />

    <ScanBar />

    <section aria-label="Library statistics" className="mt-5 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
      {kpis.map(({ label, value, icon: Icon, href, currency, alert }, index) => (
        <Reveal key={label} delay={index * 0.06} className={index === kpis.length - 1 ? "max-md:col-span-2" : ""}>
          <Tilt className="h-full">
            <Link href={href} className="card group flex h-full items-center gap-3 p-3 transition-shadow hover:shadow-lg sm:gap-4 sm:p-4">
              <span className={`icon-tile shrink-0 transition-transform duration-300 group-hover:scale-110 max-sm:!size-10 ${alert ? "!bg-red-50 !text-danger" : ""}`}><Icon aria-hidden="true" strokeWidth={1.7} /></span>
              <span className="min-w-0">
                <span className="block truncate text-sm text-ink-2">{label}</span>
                <span className={`mt-0.5 block text-2xl font-semibold tabular-nums ${alert ? "text-danger" : "text-ink"}`}><CountUp value={value} currency={currency} /></span>
              </span>
            </Link>
          </Tilt>
        </Reveal>
      ))}
    </section>

    <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <Reveal delay={0.2} className="min-w-0">
        <section className="card h-full overflow-hidden">
          <div className="card-header">
            <h2 className="card-title">Overdue loans</h2>
            <Link href="/admin/reports?kind=overdue" className="link text-sm">View all</Link>
          </div>
          {overdue.length ? (
            <div className="card-inset border border-line">
              <table className="data-table compact">
                <thead><tr><th>Book</th><th>Member (register no)</th><th>Due date</th><th className="text-right">Days</th><th className="text-right">Fine</th><th><span className="sr-only">Action</span></th></tr></thead>
                <tbody>{overdue.map((row) => (
                  <tr key={row.loan_id}>
                    <td className="max-w-48 truncate text-ink">{row.title}</td>
                    <td className="whitespace-nowrap">{row.member_name} <span className="mono text-xs text-muted">({row.register_no})</span></td>
                    <td className="whitespace-nowrap">{dayLabel(row.due_date)}</td>
                    <td className="text-right font-semibold tabular-nums text-danger">{row.days_overdue}</td>
                    <td className="whitespace-nowrap text-right tabular-nums">{formatINR(row.accrued_fine)}</td>
                    <td className="text-right">
                      <a href={`mailto:${row.member_email}?subject=${encodeURIComponent(`Overdue library book: ${row.title}`)}&body=${encodeURIComponent(`Hello ${row.member_name},\n\n"${row.title}" was due on ${dayLabel(row.due_date)}. Please return it to the department library.`)}`} className="btn btn-secondary btn-sm">Remind</a>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="px-5 pb-8 pt-4 text-center text-sm text-muted">No overdue books.</p>}
        </section>
      </Reveal>

      <Reveal delay={0.26} id="due-today" className="min-w-0">
        <section className="card flex h-full flex-col overflow-hidden">
          <div className="card-header">
            <h2 className="card-title">Due today</h2>
            <Link href="/admin/reports?kind=current-issues" className="link text-sm">View all</Link>
          </div>
          {dueToday.length ? (
            <div className="card-inset border border-line">
              <table className="data-table compact">
                <thead><tr><th>Book</th><th>Member</th></tr></thead>
                <tbody>{dueToday.map((row) => (
                  <tr key={row.loan_id}><td className="max-w-48 truncate text-ink">{row.title}</td><td className="whitespace-nowrap">{row.member_name}</td></tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="px-5 pb-6 pt-4 text-center text-sm text-muted">Nothing is due back today.</p>}
          <p className="mt-auto flex items-center gap-2 px-5 pb-5 text-sm text-ink-2">
            <CalendarDays aria-hidden="true" className="size-4 text-muted" />
            {slab ? <>Fine rule: {formatINR(slab.rate_per_day)} per day after due date</> : <>Fine rules are set in Settings → Fines.</>}
          </p>
        </section>
      </Reveal>
    </div>

    <Reveal delay={0.32} className="mt-5">
      <section className="card overflow-hidden">
        <div className="card-header">
          <h2 className="card-title">Recently issued</h2>
          <Link href="/admin/reports?kind=current-issues" className="link text-sm">View all</Link>
        </div>
        {recent.length ? (
          <div className="card-inset border border-line">
            <table className="data-table compact">
              <thead><tr><th>Time</th><th>Book</th><th>Member</th><th>Due date</th></tr></thead>
              <tbody>{recent.map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap tabular-nums">{row.issued_at >= startOfDay.toISOString() ? shortTime.format(new Date(row.issued_at)).toUpperCase() : shortDate.format(new Date(row.issued_at))}</td>
                  <td className="max-w-64 truncate text-ink">{row.title}</td>
                  <td className="whitespace-nowrap">{row.name}{row.register_no ? <span className="mono text-xs text-muted"> ({row.register_no})</span> : null}</td>
                  <td className="whitespace-nowrap">{dayLabel(row.due_date)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="px-5 pb-8 pt-4 text-center text-sm text-muted">Loans will appear here as books are issued.</p>}
      </section>
    </Reveal>
  </>;
}
