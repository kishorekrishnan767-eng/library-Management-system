import Link from "next/link";
import { BookTable } from "@/components/book-table";
import { ImportWizard } from "@/components/import-wizard";
import { Reveal } from "@/components/motion";
import { PageHeading } from "@/components/page-heading";
import { Alert, EmptyState } from "@/components/ui";
import { listBooks } from "@/lib/services/catalog";

export default async function AdminBooksPage({ searchParams }: { searchParams: Promise<{ q?: string; error?: string; archived?: string }> }) {
  const params = await searchParams;
  const rows = await listBooks(params.q ?? "");
  return (
    <>
      <PageHeading title="Books" description="Manage catalogue records and physical copies." actions={<>
        <a href="/api/exports/qr-labels" className="btn btn-secondary">Print QR labels</a>
        <Link href="/admin/books/new" className="btn btn-primary">Add a book</Link>
      </>} />
      {params.archived ? <Alert tone="success" role="status" className="mb-4">Book archived.</Alert> : null}
      {params.error ? <Alert tone="error" role="alert" className="mb-4">{params.error}</Alert> : null}
      <form action="/admin/books" method="get" className="mb-4 flex flex-wrap items-center gap-2">
        <div className="w-full max-w-md">
          <input key={params.q ?? ""} name="q" defaultValue={params.q} className="field" placeholder="Filter by title, author or ISBN" aria-label="Filter books" />
        </div>
        <button className="btn btn-secondary">Filter</button>
        {params.q ? <Link href="/admin/books" className="btn btn-ghost">Clear</Link> : null}
        {rows.length ? <span className="ml-auto text-sm text-muted">{rows.length.toLocaleString("en-IN")} {rows.length === 1 ? "record" : "records"}</span> : null}
      </form>
      <Reveal>
        {rows.length ? <BookTable data={rows} /> : <EmptyState title={params.q ? "No matching books" : "No catalogue records"} description={params.q ? "Try a different title, author or ISBN." : "Add a book or import the collection to get started."} />}
      </Reveal>
      <div className="mt-10"><ImportWizard kind="books" registerNoPattern="" allowedDomain="" /></div>
    </>
  );
}
