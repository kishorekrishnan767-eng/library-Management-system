import Link from "next/link";
import { notFound } from "next/navigation";
import { addCopiesAction, setBookActiveAction, setCopyStatusAction } from "../actions";
import { BookForm } from "@/components/book-form";
import { Reveal } from "@/components/motion";
import { PageHeading } from "@/components/page-heading";
import { SubmitButton } from "@/components/submit-button";
import { Alert, StatusBadge } from "@/components/ui";
import { getBook, listCategories, listCopies } from "@/lib/services/catalog";

export default async function EditBookPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; copiesAdded?: string; error?: string }> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [book, categories, copies] = await Promise.all([getBook(id), listCategories(), listCopies(id)]);
  if (!book) notFound();
  return <>
    <PageHeading back={{ href: "/admin/books", label: "Back to books" }} title="Edit book" description={book.is_active ? "Update catalogue details and manage copies." : "This catalogue record is archived."} actions={book.is_active ? <StatusBadge status="active" label="Active" /> : <StatusBadge status="archived" label="Archived" />} />
    {query.saved ? <Alert tone="success" role="status" className="mb-4">Book saved.</Alert> : null}
    {query.copiesAdded ? <Alert tone="success" role="status" className="mb-4">Added {query.copiesAdded} {query.copiesAdded === "1" ? "copy" : "copies"}.</Alert> : null}
    {query.error ? <Alert tone="error" role="alert" className="mb-4">{query.error}</Alert> : null}
    <BookForm book={book} categories={categories} />
    <Reveal delay={0.1} className="card mt-6">
      <div className="card-header">
        <div>
          <h2 className="card-title">Physical copies</h2>
          <p className="mt-0.5 text-xs text-muted">{copies.length} {copies.length === 1 ? "copy" : "copies"} on record</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <form action={addCopiesAction} className="flex flex-wrap items-end gap-2"><input type="hidden" name="bookId" value={id} /><div><label htmlFor="count" className="label">Add copies</label><input id="count" name="count" type="number" min="1" max="500" defaultValue="1" required className="field w-28" /></div><SubmitButton>Generate accession numbers</SubmitButton></form>
          {copies.length ? <a href={`/api/exports/qr-labels?bookId=${id}`} className="btn btn-secondary">QR labels</a> : null}
        </div>
      </div>
      {copies.length ? (
        <div className="grid gap-2 p-5 sm:grid-cols-2 xl:grid-cols-3">{copies.map((copy) => (
          <div key={copy.id} className="panel flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
            <span className="mono font-medium text-ink">{copy.accession_no}</span>
            <StatusBadge status={copy.status} />
            <div className="flex w-full items-center gap-2">
              {copy.status === "available" ? <Link href={`/admin/issue-return?mode=issue&code=${copy.accession_no}`} className="btn btn-ghost btn-sm">Issue</Link> : null}
              {copy.status === "issued" ? <Link href={`/admin/issue-return?mode=return&code=${copy.accession_no}`} className="btn btn-ghost btn-sm">Return</Link> : null}
              {copy.status !== "issued" && copy.status !== "on_hold" ? (
                <form action={setCopyStatusAction} className="ml-auto">
                  <input type="hidden" name="copyId" value={copy.id} /><input type="hidden" name="bookId" value={id} />
                  <input type="hidden" name="status" value={copy.status === "available" ? "withdrawn" : "available"} />
                  <SubmitButton className="btn btn-ghost btn-sm" confirm={copy.status === "available" ? "Confirm withdraw" : undefined}>{copy.status === "available" ? "Withdraw" : "Put back on shelf"}</SubmitButton>
                </form>
              ) : null}
            </div>
            {copy.condition_note ? <p className="w-full text-xs text-muted">{copy.condition_note}</p> : null}
          </div>
        ))}</div>
      ) : <p className="p-5 text-sm text-muted">No physical copies yet. Generate accession numbers to add copies.</p>}
    </Reveal>
    <section className="card mt-6 flex flex-wrap items-center justify-between gap-4 p-5">
      <div><h2 className="text-sm font-semibold text-ink">{book.is_active ? "Archive this record" : "Restore this record"}</h2><p className="mt-0.5 text-xs text-muted">{book.is_active ? "Archived titles cannot be issued or reserved." : "Restored titles can be issued and reserved again."}</p></div>
      <form action={setBookActiveAction}>
        <input type="hidden" name="bookId" value={id} /><input type="hidden" name="active" value={book.is_active ? "false" : "true"} />
        {book.is_active ? <SubmitButton className="btn btn-danger" confirm="Click again to archive">Archive catalogue record</SubmitButton> : <SubmitButton>Restore record</SubmitButton>}
      </form>
    </section>
  </>;
}
