import { saveBookAction } from "@/app/admin/books/actions";
import { SubmitButton } from "@/components/submit-button";

type Book = {
  id?: string;
  title?: string;
  author?: string | null;
  isbn?: string | null;
  category_id?: number | null;
  publisher?: string | null;
  edition?: string | null;
  publication_year?: number | null;
  price?: number | null;
  shelf_location?: string | null;
  description?: string | null;
};

function FormSection({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-8 gap-y-4 px-5 py-6 sm:px-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <div>
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        <p className="mt-1 text-xs leading-5 text-muted">{description}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </div>
  );
}

export function BookForm({ book = {}, categories }: { book?: Book; categories: { id: number; name: string }[] }) {
  return <form action={saveBookAction} className="card divide-y divide-line">
    {book.id ? <input type="hidden" name="id" value={book.id} /> : null}
    <FormSection title="Bibliographic details" description="How the title appears in the catalogue and search results.">
      <div className="sm:col-span-2"><label htmlFor="title" className="label">Title</label><input id="title" name="title" defaultValue={book.title} required maxLength={500} className="field" /></div>
      <div><label htmlFor="author" className="label">Author</label><input id="author" name="author" defaultValue={book.author ?? ""} maxLength={300} className="field" /></div>
      <div><label htmlFor="isbn" className="label">ISBN</label><input id="isbn" name="isbn" defaultValue={book.isbn ?? ""} maxLength={32} className="field mono !text-sm" /></div>
      <div><label htmlFor="category_id" className="label">Category</label><select id="category_id" name="category_id" defaultValue={book.category_id ?? ""} className="field"><option value="">No category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></div>
      <div><label htmlFor="publisher" className="label">Publisher</label><input id="publisher" name="publisher" defaultValue={book.publisher ?? ""} maxLength={300} className="field" /></div>
      <div><label htmlFor="edition" className="label">Edition</label><input id="edition" name="edition" defaultValue={book.edition ?? ""} maxLength={100} className="field" /></div>
      <div><label htmlFor="publication_year" className="label">Publication year</label><input id="publication_year" name="publication_year" type="number" min="0" max="2200" defaultValue={book.publication_year ?? ""} className="field" /></div>
    </FormSection>
    <FormSection title="Shelving and value" description="Used for locating copies and for lost or damaged book charges.">
      <div><label htmlFor="price" className="label">Price (₹)</label><input id="price" name="price" type="number" min="0" step="0.01" defaultValue={book.price ?? ""} className="field" /></div>
      <div><label htmlFor="shelf_location" className="label">Shelf location</label><input id="shelf_location" name="shelf_location" defaultValue={book.shelf_location ?? ""} maxLength={120} className="field" /></div>
      <div className="sm:col-span-2"><label htmlFor="description" className="label">Description</label><textarea id="description" name="description" rows={4} defaultValue={book.description ?? ""} maxLength={5000} className="field" /></div>
    </FormSection>
    <div className="flex justify-end bg-surface-2 px-5 py-4 sm:px-6 rounded-b-[0.875rem]"><SubmitButton>Save book</SubmitButton></div>
  </form>;
}
