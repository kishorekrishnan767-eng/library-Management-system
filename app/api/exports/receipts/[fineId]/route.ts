import { jsPDF } from "jspdf";
import { requireStaff } from "@/lib/auth/guards";
import { queryOne } from "@/lib/db";
import { formatDate } from "@/lib/dates";

type Receipt = { amount: number; waived_amount: number; reason: string; status: string; paid_at: string; receipt_no: string | null; name: string; register_no: string | null; title: string };

export async function GET(_request: Request, { params }: { params: Promise<{ fineId: string }> }) {
  await requireStaff();
  const { fineId } = await params;
  const fine = await queryOne<Receipt>(
    `SELECT f.amount, f.waived_amount, f.reason, f.status, f.paid_at, f.receipt_no, p.name, p.register_no, b.title
     FROM fines f JOIN profiles p ON p.id = f.user_id JOIN loans l ON l.id = f.loan_id JOIN book_copies c ON c.id = l.copy_id JOIN books b ON b.id = c.book_id
     WHERE f.id = ?`, [fineId]);
  if (!fine || fine.status !== "paid" || !fine.receipt_no) return Response.json({ error: "Paid receipt not found." }, { status: 404 });
  const pdf = new jsPDF({ unit: "mm", format: "a5" });
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  pdf.text("Library fine receipt", 15, 22);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(11);
  pdf.text(`Receipt: ${fine.receipt_no}`, 15, 38);
  pdf.text(`Member: ${fine.name} (${fine.register_no ?? "-"})`, 15, 48);
  pdf.text(`Book: ${fine.title}`, 15, 58, { maxWidth: 115 });
  pdf.text(`Fine reason: ${fine.reason}`, 15, 73);
  // The built-in PDF fonts have no rupee glyph.
  pdf.text(`Amount received: Rs. ${(fine.amount - fine.waived_amount).toFixed(2)}`, 15, 83);
  pdf.text(`Paid on: ${formatDate(fine.paid_at)}`, 15, 93);
  pdf.setFontSize(9);
  pdf.text("Department Library, SRM Institute of Science and Technology", 15, 120);
  return new Response(pdf.output("arraybuffer"), { headers: {
    "content-type": "application/pdf",
    "content-disposition": `attachment; filename=${fine.receipt_no}.pdf`,
    "cache-control": "private, no-store",
  } });
}
