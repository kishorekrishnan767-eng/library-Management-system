"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, withMessage } from "@/lib/actions";
import { requireStaff } from "@/lib/auth/guards";
import { addCopies, saveBook, setBookActive, setCopyStatus } from "@/lib/services/catalog";

const optionalText = (max: number) => z.string().trim().max(max).optional().transform((value) => value || null);
const optionalNumber = (schema: z.ZodNumber) => z.union([z.literal("").transform(() => null), z.coerce.number().pipe(schema)]).optional().transform((value) => value ?? null);

const bookSchema = z.object({
  id: z.union([z.uuid(), z.literal("")]).optional(),
  title: z.string().trim().min(1).max(500),
  author: optionalText(300),
  isbn: optionalText(32),
  category_id: optionalNumber(z.number().int().positive()),
  publisher: optionalText(300),
  edition: optionalText(100),
  publication_year: optionalNumber(z.number().int().min(0).max(2200)),
  price: optionalNumber(z.number().min(0).max(99999999)),
  shelf_location: optionalText(120),
  description: optionalText(5000),
});

export async function saveBookAction(formData: FormData) {
  const actor = await requireStaff();
  const parsed = bookSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) redirect(withMessage("/admin/books", "error", "Check the book fields."));
  const { id, ...input } = parsed.data;
  const result = await attempt(() => saveBook(actor.id, id || null, input));
  if (!result.ok) redirect(withMessage(id ? `/admin/books/${id}` : "/admin/books", "error", result.error));
  revalidatePath("/admin/books");
  redirect(`/admin/books/${result.value}?saved=1`);
}

export async function addCopiesAction(formData: FormData) {
  const actor = await requireStaff();
  const parsed = z.object({ bookId: z.uuid(), count: z.coerce.number().int().min(1).max(500) }).safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) redirect(withMessage("/admin/books", "error", "Choose a valid copy count."));
  const path = `/admin/books/${parsed.data.bookId}`;
  const result = await attempt(() => addCopies(actor.id, parsed.data.bookId, parsed.data.count));
  if (!result.ok) redirect(withMessage(path, "error", result.error));
  revalidatePath("/admin/books");
  redirect(withMessage(path, "copiesAdded", result.value.length));
}

export async function setBookActiveAction(formData: FormData) {
  const actor = await requireStaff();
  const parsed = z.object({ bookId: z.uuid(), active: z.enum(["true", "false"]) }).safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) redirect(withMessage("/admin/books", "error", "Invalid book."));
  const path = `/admin/books/${parsed.data.bookId}`;
  const active = parsed.data.active === "true";
  const result = await attempt(() => setBookActive(actor.id, parsed.data.bookId, active));
  if (!result.ok) redirect(withMessage(path, "error", result.error));
  revalidatePath("/admin/books");
  redirect(active ? withMessage(path, "saved") : "/admin/books?archived=1");
}

export async function setCopyStatusAction(formData: FormData) {
  const actor = await requireStaff();
  const parsed = z.object({ copyId: z.uuid(), bookId: z.uuid(), status: z.enum(["available", "withdrawn"]) }).safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) redirect(withMessage("/admin/books", "error", "Invalid copy."));
  const path = `/admin/books/${parsed.data.bookId}`;
  const result = await attempt(() => setCopyStatus(actor.id, parsed.data.copyId, parsed.data.status));
  if (!result.ok) redirect(withMessage(path, "error", result.error));
  revalidatePath("/admin/books");
  redirect(withMessage(path, "saved"));
}
