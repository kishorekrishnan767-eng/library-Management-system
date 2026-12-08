import { Reveal } from "@/components/motion";
import { PageHeading } from "@/components/page-heading";
import { BookRequestForm, NewReservationForm } from "@/components/reservation-forms";
import { SubmitButton } from "@/components/submit-button";
import { Alert, EmptyState, SectionHeader, StatusBadge } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { query } from "@/lib/db";
import { cancelReservationAction, expireHoldsAction, reviewRequestAction } from "./actions";

type Reservation = { id: string; status: string; hold_expires_at: string | null; created_at: string; title: string; name: string; register_no: string | null; accession_no: string | null };
type BookRequest = { id: string; title: string; author: string | null; reason: string | null; status: string; created_at: string; name: string; register_no: string | null };

export default async function AdminReservationsPage({ searchParams }: { searchParams: Promise<{ updated?: string; error?: string }> }) {
  const params = await searchParams;
  const [reservations, requests] = await Promise.all([
    query<Reservation>(
      `SELECT r.id, r.status, r.hold_expires_at, r.created_at, b.title, p.name, p.register_no, c.accession_no FROM reservations r
       JOIN books b ON b.id = r.book_id JOIN profiles p ON p.id = r.user_id LEFT JOIN book_copies c ON c.id = r.copy_id
       WHERE r.status IN ('waiting','ready') ORDER BY r.created_at`),
    query<BookRequest>(
      `SELECT q.id, q.title, q.author, q.reason, q.status, q.created_at, p.name, p.register_no FROM book_requests q
       JOIN profiles p ON p.id = q.user_id ORDER BY q.created_at DESC LIMIT 200`),
  ]);
  return <>
    <PageHeading title="Reservations and requests" description="Queues for books that are out, ready holds, and suggested purchases." />
    {params.updated ? <Alert tone="success" role="status" className="mb-4">{params.updated}</Alert> : null}
    {params.error ? <Alert tone="error" role="alert" className="mb-4">{params.error}</Alert> : null}

    <div className="grid gap-5 lg:grid-cols-2">
      <NewReservationForm />
      <BookRequestForm />
    </div>

    <Reveal delay={0.08} className="mt-10">
      <SectionHeader title="Open reservations" description={`${reservations.length} in the queue`} actions={<form action={expireHoldsAction}><SubmitButton className="btn btn-secondary btn-sm">Release expired holds</SubmitButton></form>} />
      {reservations.length ? <div className="table-wrap"><table className="data-table"><thead><tr>{["Book", "Member", "Queue state", "Hold expiry", ""].map((label) => <th key={label}>{label}</th>)}</tr></thead><tbody>{reservations.map((item) => (
        <tr key={item.id}>
          <td className="font-medium text-ink">{item.title}{item.accession_no ? <span className="mono block text-xs font-normal text-muted">Held copy {item.accession_no}</span> : null}</td>
          <td>{item.name}<span className="mono block text-xs text-muted">{item.register_no}</span></td>
          <td><StatusBadge status={item.status} /></td>
          <td>{item.hold_expires_at ? formatDate(item.hold_expires_at) : <span className="text-muted">Waiting</span>}</td>
          <td className="text-right"><form action={cancelReservationAction}><input type="hidden" name="id" value={item.id} /><SubmitButton className="btn btn-ghost btn-sm !text-danger" confirm="Click again">Cancel</SubmitButton></form></td>
        </tr>
      ))}</tbody></table></div> : <EmptyState headingLevel={3} title="No open reservations." />}
    </Reveal>

    <Reveal delay={0.14} className="mt-10">
      <SectionHeader title="Book requests" description="Titles members have asked the library to buy" />
      {requests.length ? <div className="grid gap-3">{requests.map((item) => (
        <article key={item.id} className="card p-5"><div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-ink">{item.title}</h3><StatusBadge status={item.status} /></div>
            <p className="mt-1 text-sm text-muted">{item.author ?? "Author not specified"} · requested by {item.name}{item.register_no ? <> (<span className="mono">{item.register_no}</span>)</> : null}</p>
            {item.reason ? <p className="mt-3 text-sm leading-6 text-ink-2">{item.reason}</p> : null}
            <p className="mt-2 text-xs text-muted">{formatDate(item.created_at)}</p>
          </div>
          {item.status === "pending" || item.status === "approved" ? <div className="flex flex-wrap gap-2">{(item.status === "pending" ? ["approved", "ordered", "rejected"] : ["ordered", "rejected"]).map((status) => <form key={status} action={reviewRequestAction}><input type="hidden" name="id" value={item.id} /><input type="hidden" name="status" value={status} /><SubmitButton className={`btn btn-sm ${status === "rejected" ? "btn-danger" : "btn-secondary"}`}>{status === "approved" ? "Approve" : status === "ordered" ? "Mark ordered" : "Reject"}</SubmitButton></form>)}</div> : null}
        </div></article>
      ))}</div> : <EmptyState headingLevel={3} title="No book requests yet." />}
    </Reveal>
  </>;
}
