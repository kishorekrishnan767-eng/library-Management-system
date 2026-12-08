"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, withMessage } from "@/lib/actions";
import { requireStaff } from "@/lib/auth/guards";
import { queryOne } from "@/lib/db";
import { issueBook, previewReturn, renewLoan, returnBook, validateIssue, validateRenewal } from "@/lib/services/circulation";
import { findMemberByRegister } from "@/lib/services/members";

export type Mode = "issue" | "return" | "renew";

export type IssuePreview = {
  mode: Mode;
  inputSignature: string;
  eligible: boolean;
  memberName?: string;
  registerNo?: string;
  bookTitle?: string;
  accessionNo?: string;
  dueDate?: string;
  newDueDate?: string;
  loanId?: string;
  userId?: string;
  copyId?: string;
  fineAmount?: number;
  overdueFine?: number;
  conditionFine?: number;
  condition?: "ok" | "damaged" | "lost";
  errors?: string[];
  error?: string;
};

export async function previewIssueReturnAction(_previous: IssuePreview | null, formData: FormData): Promise<IssuePreview | null> {
  await requireStaff();
  const rawMode = formData.get("mode");
  const mode: Mode = rawMode === "return" || rawMode === "renew" ? rawMode : "issue";
  const registerNo = String(formData.get("register_no") ?? "").trim().toUpperCase();
  const accession = String(formData.get("accession_no") ?? "").trim().toUpperCase();
  const condition = z.enum(["ok", "damaged", "lost"]).catch("ok").parse(formData.get("condition"));
  const inputSignature = JSON.stringify({ mode, register: mode === "issue" ? registerNo : "", accession, condition: mode === "return" ? condition : "ok" });
  const fail = (error: string): IssuePreview => ({ mode, inputSignature, eligible: false, error });
  if (!accession || accession.length > 100) return fail("Enter a valid accession number.");

  const result = await attempt(async (): Promise<IssuePreview> => {
    const copy = await queryOne<{ id: string; accession_no: string }>("SELECT id, accession_no FROM book_copies WHERE accession_no = ?", [accession]);
    if (!copy) return fail("No physical copy matches that accession or QR number.");
    const base = { mode, inputSignature, accessionNo: copy.accession_no, copyId: copy.id };

    if (mode === "issue") {
      if (!registerNo) return fail("Enter the member register number.");
      const member = await findMemberByRegister(registerNo);
      if (!member) return fail("No member matches that register number.");
      const check = await validateIssue(member.id, copy.id);
      return { ...base, eligible: check.eligible, errors: check.errors, bookTitle: check.bookTitle, dueDate: check.dueDate, userId: member.id, memberName: member.name, registerNo: member.register_no ?? undefined };
    }

    const loan = await queryOne<{ id: string; due_date: string; name: string; register_no: string | null; title: string }>(
      `SELECT l.id, l.due_date, p.name, p.register_no, b.title FROM loans l JOIN profiles p ON p.id = l.user_id
       JOIN book_copies c ON c.id = l.copy_id JOIN books b ON b.id = c.book_id WHERE l.copy_id = ? AND l.status = 'active'`, [copy.id]);
    if (!loan) return fail("There is no active loan for this copy.");
    const common = { ...base, loanId: loan.id, memberName: loan.name, registerNo: loan.register_no ?? undefined, bookTitle: loan.title, dueDate: loan.due_date };

    if (mode === "renew") {
      const check = await validateRenewal(loan.id);
      return check.eligible ? { ...common, eligible: true, newDueDate: check.dueDate } : { ...common, eligible: false, error: check.reason };
    }
    const charges = await previewReturn(loan.id, condition);
    return { ...common, eligible: true, condition, overdueFine: charges.overdueFine, conditionFine: charges.conditionFine, fineAmount: charges.total };
  });
  return result.ok ? result.value : fail(result.error);
}

function finish(result: { ok: false; error: string } | { ok: true }, key: string, message: string): never {
  if (!result.ok) redirect(withMessage("/admin/issue-return", "error", result.error));
  revalidatePath("/admin", "layout");
  redirect(withMessage("/admin/issue-return", key, message));
}

export async function confirmIssueAction(formData: FormData) {
  const actor = await requireStaff();
  const input = z.object({ userId: z.uuid(), copyId: z.uuid() }).safeParse(Object.fromEntries(formData.entries()));
  if (!input.success) redirect(withMessage("/admin/issue-return", "error", "Invalid issue confirmation."));
  const result = await attempt(() => issueBook(actor.id, input.data.userId, input.data.copyId));
  finish(result, "issued", result.ok ? `${result.value.bookTitle}|${result.value.memberName}|${result.value.dueDate}` : "");
}

export async function confirmReturnAction(formData: FormData) {
  const actor = await requireStaff();
  const input = z.object({ loanId: z.uuid(), condition: z.enum(["ok", "damaged", "lost"]) }).safeParse(Object.fromEntries(formData.entries()));
  if (!input.success) redirect(withMessage("/admin/issue-return", "error", "Invalid return confirmation."));
  const result = await attempt(() => returnBook(actor.id, input.data.loanId, input.data.condition));
  finish(result, "returned", result.ok ? String(result.value.fine) : "");
}

export async function confirmRenewAction(formData: FormData) {
  const actor = await requireStaff();
  const input = z.object({ loanId: z.uuid() }).safeParse(Object.fromEntries(formData.entries()));
  if (!input.success) redirect(withMessage("/admin/issue-return", "error", "Invalid renewal confirmation."));
  const result = await attempt(() => renewLoan(actor.id, input.data.loanId));
  finish(result, "renewed", result.ok ? result.value.dueDate : "");
}
