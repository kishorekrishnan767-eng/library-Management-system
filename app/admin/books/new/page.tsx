import { BookForm } from "@/components/book-form";
import { PageHeading } from "@/components/page-heading";
import { Alert } from "@/components/ui";
import { listCategories } from "@/lib/services/catalog";

export default async function NewBookPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [categories, params] = await Promise.all([listCategories(), searchParams]);
  return <>
    <PageHeading back={{ href: "/admin/books", label: "Back to books" }} title="Add a book" description="Create a catalogue record. Add physical copies after saving." />
    {params.error ? <Alert tone="error" role="alert" className="mb-4">{params.error}</Alert> : null}
    <BookForm categories={categories} />
  </>;
}
