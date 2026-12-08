import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolConnection } from "mysql2/promise";
import { audit } from "@/lib/audit";
import { execute, like, query, queryOne, transaction } from "@/lib/db";
import { todayIST } from "@/lib/dates";
import { errorMessage, LibraryError } from "@/lib/errors";
import { nextSequence, promoteNextReservation } from "@/lib/services/circulation";
import type { RowError } from "@/lib/types";

export type BookInput = {
  title: string; author: string | null; isbn: string | null; category_id: number | null; publisher: string | null; edition: string | null;
  publication_year: number | null; price: number | null; shelf_location: string | null; description: string | null;
};
export type Book = BookInput & { id: string; is_active: boolean };

export type BookRow = { id: string; title: string; author: string | null; category: string | null; is_active: boolean; copies_total: number; copies_available: number };

export async function listBooks(search = "", limit = 500): Promise<BookRow[]> {
  const term = search.trim();
  const rows = await query<BookRow>(
    `SELECT b.id, b.title, b.author, cat.name AS category, b.is_active,
       COUNT(CASE WHEN c.status <> 'withdrawn' THEN 1 END) AS copies_total,
       COUNT(CASE WHEN c.status = 'available' THEN 1 END) AS copies_available
     FROM books b LEFT JOIN categories cat ON cat.id = b.category_id LEFT JOIN book_copies c ON c.book_id = b.id
     ${term ? "WHERE b.title LIKE ? OR b.author LIKE ? OR b.isbn LIKE ?" : ""}
     GROUP BY b.id, cat.name ORDER BY b.title LIMIT ?`,
    [...(term ? [like(term), like(term), like(term)] : []), limit],
  );
  return rows.map((row) => ({ ...row, copies_total: Number(row.copies_total), copies_available: Number(row.copies_available) }));
}

export const listCategories = () => query<{ id: number; name: string }>("SELECT id, name FROM categories ORDER BY name");
export const getBook = (id: string) => queryOne<Book>("SELECT * FROM books WHERE id = ?", [id]);
export const listCopies = (bookId: string) => query<{ id: string; copy_no: number; accession_no: string; status: string; condition_note: string | null }>(
  "SELECT id, copy_no, accession_no, status, condition_note FROM book_copies WHERE book_id = ? ORDER BY copy_no", [bookId]);

const columns = ["title", "author", "isbn", "category_id", "publisher", "edition", "publication_year", "price", "shelf_location", "description"] as const;

export async function saveBook(actorId: string, id: string | null, input: BookInput): Promise<string> {
  return transaction(async (connection) => {
    const values = columns.map((column) => input[column]);
    if (id) {
      const before = await queryOne("SELECT * FROM books WHERE id = ? FOR UPDATE", [id], connection);
      if (!before) throw new LibraryError("That book does not exist.");
      await execute(`UPDATE books SET ${columns.map((column) => `${column} = ?`).join(", ")} WHERE id = ?`, [...values, id], connection);
      await audit(connection, actorId, "UPDATE", "books", id, before, input);
      return id;
    }
    const newId = randomUUID();
    await execute(`INSERT INTO books (id, ${columns.join(", ")}) VALUES (?, ${columns.map(() => "?").join(", ")})`, [newId, ...values], connection);
    await audit(connection, actorId, "CREATE", "books", newId, null, input);
    return newId;
  });
}

export async function setBookActive(actorId: string, id: string, active: boolean) {
  await transaction(async (connection) => {
    if (!active) {
      const open = await queryOne<{ total: number }>("SELECT COUNT(*) AS total FROM loans l JOIN book_copies c ON c.id = l.copy_id WHERE c.book_id = ? AND l.status = 'active'", [id], connection);
      if (Number(open?.total)) throw new LibraryError("Return the issued copies before archiving this title.");
    }
    await execute("UPDATE books SET is_active = ? WHERE id = ?", [active, id], connection);
    await audit(connection, actorId, active ? "RESTORE" : "ARCHIVE", "books", id);
  });
}

async function insertCopies(connection: PoolConnection, bookId: string, count: number): Promise<string[]> {
  if (!Number.isInteger(count) || count < 1 || count > 500) throw new LibraryError("Add between 1 and 500 copies.");
  const book = await queryOne("SELECT id FROM books WHERE id = ? FOR UPDATE", [bookId], connection);
  if (!book) throw new LibraryError("That book does not exist.");
  const last = await queryOne<{ copy_no: number | null }>("SELECT MAX(copy_no) AS copy_no FROM book_copies WHERE book_id = ?", [bookId], connection);
  const accessions: string[] = [];
  for (let index = 1; index <= count; index += 1) {
    const accession = `ACC-${todayIST().slice(0, 4)}-${String(await nextSequence(connection, "accession")).padStart(7, "0")}`;
    const copyId = randomUUID();
    await execute("INSERT INTO book_copies (id, book_id, copy_no, accession_no) VALUES (?, ?, ?, ?)", [copyId, bookId, Number(last?.copy_no ?? 0) + index, accession], connection);
    // A new copy goes straight to anyone already waiting for the title.
    await promoteNextReservation(connection, bookId, copyId);
    accessions.push(accession);
  }
  return accessions;
}

export async function addCopies(actorId: string, bookId: string, count: number) {
  return transaction(async (connection) => {
    const accessions = await insertCopies(connection, bookId, count);
    await audit(connection, actorId, "ADD_COPIES", "books", bookId, null, { accessions });
    return accessions;
  });
}

/** Withdraw a copy from circulation, or put a repaired or found copy back. */
export async function setCopyStatus(actorId: string, copyId: string, status: "available" | "withdrawn") {
  return transaction(async (connection) => {
    const copy = await queryOne<{ book_id: string; status: string }>("SELECT book_id, status FROM book_copies WHERE id = ? FOR UPDATE", [copyId], connection);
    if (!copy) throw new LibraryError("That copy does not exist.");
    if (["issued", "on_hold"].includes(copy.status)) throw new LibraryError("Return the book or cancel its hold first.");
    if (status === "available") {
      await execute("UPDATE book_copies SET condition_note = NULL WHERE id = ?", [copyId], connection);
      await promoteNextReservation(connection, copy.book_id, copyId);
    } else {
      await execute("UPDATE book_copies SET status = ? WHERE id = ?", [status, copyId], connection);
    }
    await audit(connection, actorId, "COPY_STATUS", "book_copies", copyId, { status: copy.status }, { status });
    return copy.book_id;
  });
}

const text = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max) || null;

export async function importBooks(actorId: string, rows: Record<string, unknown>[]) {
  const errors: RowError[] = [];
  let imported = 0;
  let copiesAdded = 0;
  // Each row is its own transaction so one bad row does not reject the whole file.
  for (const [index, row] of rows.entries()) {
    try {
      const title = text(row.title, 500);
      const year = row.year === "" || row.year == null ? null : Number(row.year);
      const price = row.price === "" || row.price == null ? null : Number(row.price);
      const copies = row.copies === "" || row.copies == null ? 0 : Number(row.copies);
      if (!title) throw new LibraryError("title is required");
      if (year !== null && !(Number.isInteger(year) && year >= 0 && year <= 2200)) throw new LibraryError("year must be between 0 and 2200");
      if (price !== null && !(price >= 0 && price < 1e8)) throw new LibraryError("price must be a number that is not negative");
      if (!Number.isInteger(copies) || copies < 0 || copies > 500) throw new LibraryError("copies must be between 0 and 500");
      const author = text(row.author, 300);
      const isbn = String(row.isbn ?? "").replace(/[^0-9Xx]/g, "").slice(0, 32) || null;
      await transaction(async (connection) => {
        const category = text(row.category, 150);
        let categoryId: number | null = null;
        if (category) {
          const result = await execute("INSERT INTO categories (name) VALUES (?) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)", [category], connection);
          categoryId = result.insertId;
        }
        const existing = await queryOne<{ id: string }>(
          "SELECT id FROM books WHERE (? IS NOT NULL AND isbn = ?) OR (title = ? AND COALESCE(author, '') = COALESCE(?, '')) ORDER BY created_at LIMIT 1 FOR UPDATE",
          [isbn, isbn, title, author], connection);
        const details = [text(row.publisher, 300), text(row.edition, 100), year, price, text(row.shelf_location, 120)];
        const bookId = existing?.id ?? randomUUID();
        if (existing) {
          await execute(
            `UPDATE books SET title = ?, author = ?, isbn = COALESCE(?, isbn), category_id = COALESCE(?, category_id), publisher = COALESCE(?, publisher),
               edition = COALESCE(?, edition), publication_year = COALESCE(?, publication_year), price = COALESCE(?, price), shelf_location = COALESCE(?, shelf_location), is_active = TRUE
             WHERE id = ?`, [title, author, isbn, categoryId, ...details, bookId], connection);
        } else {
          await execute("INSERT INTO books (id, title, author, isbn, category_id, publisher, edition, publication_year, price, shelf_location) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [bookId, title, author, isbn, categoryId, ...details], connection);
        }
        if (copies > 0) await insertCopies(connection, bookId, copies);
        await audit(connection, actorId, "IMPORT", "books", bookId, null, { title, copies });
      });
      imported += 1;
      copiesAdded += copies;
    } catch (error) {
      errors.push({ row: index + 1, field: "row", reason: errorMessage(error, "could not be saved") });
    }
  }
  return { imported, copies_added: copiesAdded, errors };
}
