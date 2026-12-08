import Link from "next/link";
import { Reveal } from "@/components/motion";
import { PageHeading } from "@/components/page-heading";
import { SubmitButton } from "@/components/submit-button";
import { Alert, EmptyState, StatusBadge } from "@/components/ui";
import { formatDate, formatINR } from "@/lib/dates";
import { like, query } from "@/lib/db";
import { payFineAction, waiveFineAction } from "./actions";

type FineRow = {
  id: string; amount: number; reason: string; status: string; paid_at: string | null; receipt_no: string | null; waived_amount: number; waive_reason: string | null; created_at: string;
  name: string; register_no: string | null; accession_no: string; title: string;
};

export default async function FinesPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; error?: string; paid?: string; waived?: string }> }) {
  const params = await searchParams;
  const status = ["unpaid", "paid", "waived"].includes(params.status ?? "") ? params.status! : "";
  const search = (params.q ?? "").trim().slice(0, 100);
  const where: string[] = [];
  const values: unknown[] = [];
  if (status) { where.push("f.status = ?"); values.push(status); }
  if (search) { where.push("(p.name LIKE ? OR p.register_no LIKE ? OR b.title LIKE ? OR c.accession_no LIKE ? OR f.receipt_no LIKE ?)"); values.push(...Array<string>(5).fill(like(search))); }
  const fines = await query<FineRow>(
    `SELECT f.id, f.amount, f.reason, f.status, f.paid_at, f.receipt_no, f.waived_amount, f.waive_reason, f.created_at, p.name, p.register_no, c.accession_no, b.title
     FROM fines f JOIN profiles p ON p.id = f.user_id JOIN loans l ON l.id = f.loan_id JOIN book_copies c ON c.id = l.copy_id JOIN books b ON b.id = c.book_id
     ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY f.created_at DESC LIMIT 500`, values);
  const href = (next: string) => `/admin/fines?${new URLSearchParams({ ...(next ? { status: next } : {}), ...(search ? { q: search } : {}) })}`;

  return <>
    <PageHeading title="Fines" description="Record payments and apply reasoned full or partial waivers." />
    {params.paid ? <Alert tone="success" role="status" className="mb-4">Payment recorded. Receipt {params.paid} is ready.</Alert> : null}
    {params.waived ? <Alert tone="success" role="status" className="mb-4">Waiver recorded.</Alert> : null}
    {params.error ? <Alert tone="error" role="alert" className="mb-4">{params.error}</Alert> : null}
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <nav aria-label="Fine filters" className="segmented">{[["All", ""], ["Unpaid", "unpaid"], ["Paid", "paid"], ["Waived", "waived"]].map(([label, value]) => <Link key={label} href={href(value)} aria-current={status === value ? "page" : undefined} className="segment">{label}</Link>)}</nav>
      <form action="/admin/fines" method="get" className="flex gap-2">
        {status ? <input type="hidden" name="status" value={status} /> : null}
        <input key={search} name="q" defaultValue={search} className="field w-64" placeholder="Member, book or receipt" aria-label="Search fines" />
        <button className="btn btn-secondary">Search</button>
      </form>
    </div>
    {!fines.length ? <EmptyState title="No fines to show" description="Fines appear here when a book is returned late, damaged or reported lost." /> : <div className="space-y-3">{fines.map((fine, index) => {
      const due = Math.max(0, Math.round((fine.amount - fine.waived_amount) * 100) / 100);
      return <Reveal key={fine.id} delay={Math.min(index, 8) * 0.04}><article className="card overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 p-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-ink">{fine.title} · <span className="capitalize">{fine.reason}</span></h2><StatusBadge status={fine.status} /></div>
            <p className="mt-1 text-sm text-muted">{fine.name}{fine.register_no ? <> (<span className="mono">{fine.register_no}</span>)</> : null} · Accession <span className="mono">{fine.accession_no}</span> · recorded {formatDate(fine.created_at)}</p>
            {fine.receipt_no ? <p className="mt-1 text-xs text-muted"><span className="mono">{fine.receipt_no}</span> · paid {fine.paid_at ? formatDate(fine.paid_at) : ""}</p> : null}
            {fine.waive_reason ? <p className="mt-1 text-xs text-muted">Waiver reason: {fine.waive_reason}</p> : null}
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="text-2xl font-semibold tabular-nums text-ink">{formatINR(fine.amount)}</p>
              {fine.waived_amount > 0 ? <p className="text-xs text-muted">waived {formatINR(fine.waived_amount)}</p> : null}
            </div>
            {fine.status === "paid" ? <a href={`/api/exports/receipts/${fine.id}`} className="btn btn-secondary btn-sm">Download receipt PDF</a> : null}
          </div>
        </div>
        {fine.status === "unpaid" ? <div className="grid gap-4 border-t border-line bg-surface-2 p-5 lg:grid-cols-[auto_minmax(0,1fr)] lg:divide-x lg:divide-line">
          <form action={payFineAction} className="flex flex-wrap items-end gap-2 lg:pr-5"><input type="hidden" name="fineId" value={fine.id} /><div><label className="label" htmlFor={`pay-${fine.id}`}>Amount received</label><input id={`pay-${fine.id}`} name="amount" type="number" min={due} max={due} step="0.01" defaultValue={due.toFixed(2)} required className="field w-36" /></div><SubmitButton>Record payment</SubmitButton></form>
          <form action={waiveFineAction} className="grid gap-2 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-end lg:pl-5"><input type="hidden" name="fineId" value={fine.id} /><div><label className="label" htmlFor={`waive-${fine.id}`}>Waive amount</label><input id={`waive-${fine.id}`} name="amount" type="number" min="0.01" max={due} step="0.01" required className="field" /></div><div><label className="label" htmlFor={`reason-${fine.id}`}>Reason (required)</label><input id={`reason-${fine.id}`} name="reason" minLength={5} maxLength={500} required className="field" placeholder="Explain the waiver" /></div><SubmitButton className="btn btn-warning">Waive</SubmitButton></form>
        </div> : null}
      </article></Reveal>;
    })}</div>}
  </>;
}
