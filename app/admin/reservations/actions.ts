"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, withMessage } from "@/lib/actions";
import { audit } from "@/lib/audit";
import { requireStaff } from "@/lib/auth/guards";
import { db, execute } from "@/lib/db";
import { LibraryError } from "@/lib/errors";
import { cancelReservation, createReservation, expireReservations } from "@/lib/services/circulation";
import { findMemberByRegister } from "@/lib/services/members";

const path = "/admin/reservations";

function finish(result: { ok: true } | { ok: false; error: string }, message = "Update saved."): never {
  if (!result.ok) redirect(withMessage(path, "error", result.error));
  revalidatePath("/admin", "layout");
  redirect(withMessage(path, "updated", message));
}

async function requireMember(registerNo: string) {
  const member = await findMemberByRegister(registerNo);
  if (!member) throw new LibraryError("No member matches that register number.");
  return member;
}

export async function createReservationAction(formData: FormData) {
  const actor = await requireStaff();
  const input = z.object({ register_no: z.string().trim().min(1).max(50), book_id: z.uuid() }).safeParse(Object.fromEntries(formData.entries()));
  if (!input.success) redirect(withMessage(path, "error", "Choose a member and a book."));
  const result = await attempt(async () => createReservation(actor.id, (await requireMember(input.data.register_no)).id, input.data.book_id));
  finish(result, result.ok ? `Reserved ${result.value.bookTitle}.` : "");
}

export async function cancelReservationAction(formData: FormData) {
  const actor = await requireStaff();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) redirect(withMessage(path, "error", "Invalid reservation."));
  finish(await attempt(() => cancelReservation(actor.id, id.data)), "Reservation cancelled.");
}

export async function expireHoldsAction() {
  const actor = await requireStaff();
  const result = await attempt(() => expireReservations(actor.id));
  finish(result, result.ok ? `${result.value} expired hold(s) released.` : "");
}

export async function addRequestAction(formData: FormData) {
  const actor = await requireStaff();
  const input = z.object({ register_no: z.string().trim().min(1).max(50), title: z.string().trim().min(2).max(500), author: z.string().trim().max(300), reason: z.string().trim().max(1000) }).safeParse(Object.fromEntries(formData.entries()));
  if (!input.success) redirect(withMessage(path, "error", "Enter the member register number and the book title."));
  finish(await attempt(async () => {
    const member = await requireMember(input.data.register_no);
    const id = randomUUID();
    await execute("INSERT INTO book_requests (id, user_id, title, author, reason) VALUES (?, ?, ?, ?, ?)", [id, member.id, input.data.title, input.data.author || null, input.data.reason || null]);
    await audit(db(), actor.id, "CREATE", "book_requests", id, null, input.data);
  }), "Book request recorded.");
}

export async function reviewRequestAction(formData: FormData) {
  const actor = await requireStaff();
  const input = z.object({ id: z.uuid(), status: z.enum(["approved", "rejected", "ordered"]) }).safeParse(Object.fromEntries(formData.entries()));
  if (!input.success) redirect(withMessage(path, "error", "Invalid book request."));
  finish(await attempt(async () => {
    await execute("UPDATE book_requests SET status = ?, reviewed_by = ? WHERE id = ?", [input.data.status, actor.id, input.data.id]);
    await audit(db(), actor.id, "REVIEW", "book_requests", input.data.id, null, { status: input.data.status });
  }));
}
