import { PageHeading } from "@/components/page-heading";
import { Alert, EmptyState } from "@/components/ui";
import { requireStaff } from "@/lib/auth/guards";
import { todayIST } from "@/lib/dates";
import { loadReport, reportKinds, type ReportKind } from "@/lib/reports/data";

function daysAgo(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() - days);
  return value.toISOString().slice(0, 10);
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ kind?: string; from?: string; to?: string; q?: string }> }) {
  const [params, profile] = await Promise.all([searchParams, requireStaff()]);
  const today = todayIST();
  const kind: ReportKind = reportKinds.includes(params.kind as ReportKind) ? params.kind as ReportKind : "overdue";
  // Open loans must never drop out of view just because they are old.
  const openLoans = kind === "overdue" || kind === "current-issues";
  const from = /^\d{4}-\d{2}-\d{2}$/.test(params.from ?? "") ? params.from! : openLoans ? "2000-01-01" : daysAgo(today, 90);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(params.to ?? "") ? params.to! : today;
  let report = null;
  let errorMessage = "";
  try { report = await loadReport(kind, from, to, params.q ?? ""); } catch { errorMessage = "This report could not be loaded. Check the database connection and the date range."; }
  const admin = profile.role === "admin" || profile.role === "super_admin";
  const formQuery = new URLSearchParams({ kind, from, to, ...(params.q ? { q: params.q } : {}) }).toString();
  return <>
    <PageHeading title="Reports" description="Review loans, inventory, fine activity, and reminder delivery over a date range." />
    <form key={formQuery} action="/admin/reports" method="get" className="card mb-6 grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto]">
      <label className="label !mb-0">Report<select name="kind" defaultValue={kind} className="field mt-1.5 capitalize">{reportKinds.map((item) => <option key={item} value={item}>{item.replaceAll("-", " ")}</option>)}</select></label>
      <label className="label !mb-0">From<input type="date" name="from" defaultValue={from} required className="field mt-1.5" /></label>
      <label className="label !mb-0">To<input type="date" name="to" defaultValue={to} required className="field mt-1.5" /></label>
      <label className="label !mb-0">Filter<input name="q" defaultValue={params.q} className="field mt-1.5" placeholder="Member, book, status…" /></label>
      <button className="btn btn-primary self-end">Load report</button>
    </form>
    {errorMessage ? <Alert tone="warning" role="alert">{errorMessage}</Alert> : null}
    {report ? <section className="card overflow-hidden">
      <div className="card-header">
        <div><h2 className="card-title">{report.title}</h2><p className="text-xs text-muted">{report.rows.length.toLocaleString("en-IN")} rows · {from} to {to}</p></div>
        {admin ? <div className="flex gap-2"><a href={`/api/exports/reports?${formQuery}&format=xlsx`} className="btn btn-secondary btn-sm">Download Excel</a><a href={`/api/exports/reports?${formQuery}&format=pdf`} className="btn btn-secondary btn-sm">Download PDF</a></div> : <p className="text-xs text-muted">Ask an administrator to export this report.</p>}
      </div>
      {report.rows.length ? <div className="scroll-thin max-h-[65vh] overflow-auto"><table className="data-table compact"><thead><tr>{report.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{report.rows.slice(0, 2000).map((row, index) => <tr key={index}>{report.columns.map((column) => <td key={column} className="max-w-64 truncate whitespace-nowrap">{row[column] == null ? "—" : String(row[column])}</td>)}</tr>)}</tbody></table></div> : <div className="p-5"><EmptyState headingLevel={3} title="No rows match this report and date range." /></div>}
      {report.rows.length > 2000 ? <p className="border-t border-line px-5 py-3 text-xs text-muted">Showing the first 2,000 rows on screen. Excel and PDF exports include all matching rows.</p> : null}
    </section> : null}
  </>;
}
