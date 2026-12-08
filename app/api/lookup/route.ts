import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/guards";
import { like, query } from "@/lib/db";

export type Suggestion = { value: string; label: string; detail: string; href: string };

/** Type-ahead results for the search box, the scan bar and the issue form. */
export async function GET(request: Request) {
  if (!(await getCurrentProfile())) return NextResponse.json({ error: "Sign in to search." }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const term = (params.get("q") ?? "").trim().slice(0, 80);
  const types = (params.get("type") ?? "member,copy,book").split(",");
  if (term.length < 2) return NextResponse.json({ results: [] });
  const match = like(term);
  const results: Suggestion[] = [];
  if (types.includes("member")) {
    const members = await query<{ id: string; register_no: string; name: string; programme: string | null; status: string }>(
      "SELECT id, register_no, name, programme, status FROM profiles WHERE register_no IS NOT NULL AND (register_no LIKE ? OR name LIKE ?) ORDER BY name LIMIT 6", [match, match]);
    results.push(...members.map((member) => ({ value: member.register_no, label: member.name, detail: [member.register_no, member.programme, member.status === "active" ? "" : member.status].filter(Boolean).join(" · "), href: `/admin/members/${member.id}` })));
  }
  if (types.includes("copy")) {
    const copies = await query<{ accession_no: string; title: string; status: string; book_id: string }>(
      "SELECT c.accession_no, b.title, c.status, b.id AS book_id FROM book_copies c JOIN books b ON b.id = c.book_id WHERE c.accession_no LIKE ? OR b.title LIKE ? ORDER BY b.title, c.copy_no LIMIT 6", [match, match]);
    results.push(...copies.map((copy) => ({ value: copy.accession_no, label: copy.title, detail: `${copy.accession_no} · ${copy.status.replaceAll("_", " ")}`, href: `/admin/books/${copy.book_id}` })));
  }
  if (types.includes("book")) {
    const books = await query<{ id: string; title: string; author: string | null }>(
      "SELECT id, title, author FROM books WHERE is_active AND (title LIKE ? OR author LIKE ? OR isbn LIKE ?) ORDER BY title LIMIT 6", [match, match, match]);
    results.push(...books.map((book) => ({ value: book.id, label: book.title, detail: book.author ?? "Book", href: `/admin/books/${book.id}` })));
  }
  return NextResponse.json({ results }, { headers: { "cache-control": "private, no-store" } });
}
