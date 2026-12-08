import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import { requireRoles } from "@/lib/auth/guards";
import { query } from "@/lib/db";

export async function GET(request: Request) {
  await requireRoles(["librarian", "admin", "super_admin"]);
  const url = new URL(request.url);
  const bookId = url.searchParams.get("bookId");
  const copies = await query<{ accession_no: string; title: string }>(
    `SELECT c.accession_no, b.title FROM book_copies c JOIN books b ON b.id = c.book_id
     WHERE c.status <> 'withdrawn' ${bookId ? "AND c.book_id = ?" : ""} ORDER BY c.accession_no LIMIT 2000`, bookId ? [bookId] : []);
  if (!copies.length) return Response.json({ error: "There are no copies to label yet." }, { status: 404 });

  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const left = 8;
  const top = 9;
  const columns = 4;
  const rows = 8;
  const cellWidth = 48.5;
  const cellHeight = 35;
  const qrSize = 24;
  for (const [index, copy] of copies.entries()) {
    if (index > 0 && index % (columns * rows) === 0) pdf.addPage();
    const onPage = index % (columns * rows);
    const col = onPage % columns;
    const row = Math.floor(onPage / columns);
    const x = left + col * cellWidth;
    const y = top + row * cellHeight;
    const qr = await QRCode.toDataURL(copy.accession_no, { errorCorrectionLevel: "M", margin: 1, width: 256 });
    pdf.setDrawColor(190);
    pdf.roundedRect(x, y, cellWidth - 2, cellHeight - 2, 2, 2);
    pdf.addImage(qr, "PNG", x + (cellWidth - qrSize) / 2 - 1, y + 1, qrSize, qrSize);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(7);
    pdf.text(copy.accession_no, x + (cellWidth - 2) / 2, y + 27, { align: "center", maxWidth: cellWidth - 4 });
    pdf.setFont("helvetica", "normal");
    pdf.text(copy.title.slice(0, 34), x + (cellWidth - 2) / 2, y + 31, { align: "center", maxWidth: cellWidth - 4 });
  }
  return new Response(pdf.output("arraybuffer"), { headers: {
    "content-type": "application/pdf",
    "content-disposition": "attachment; filename=library-qr-labels-a4.pdf",
    "cache-control": "private, no-store",
  } });
}
