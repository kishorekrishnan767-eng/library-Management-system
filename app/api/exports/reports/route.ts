import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRoles } from "@/lib/auth/guards";
import { loadReport, reportKinds, type ReportKind } from "@/lib/reports/data";

const querySchema = z.object({ kind: z.enum(reportKinds), from: z.iso.date(), to: z.iso.date(), q: z.string().max(200).default(""), format: z.enum(["xlsx", "pdf"]) });

export async function GET(request: Request) {
  await requireRoles(["admin", "super_admin"]);
  const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success || parsed.data.from > parsed.data.to) return NextResponse.json({ error: "Select a valid report and date range." }, { status: 400 });
  try {
    const report = await loadReport(parsed.data.kind as ReportKind, parsed.data.from, parsed.data.to, parsed.data.q);
    const filename = `${parsed.data.kind}-${parsed.data.from}-${parsed.data.to}`;
    if (parsed.data.format === "xlsx") {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Department Library";
      const sheet = workbook.addWorksheet(report.title.slice(0, 31));
      sheet.addRow(report.columns);
      sheet.getRow(1).font = { bold: true };
      sheet.views = [{ state: "frozen", ySplit: 1 }];
      for (const row of report.rows) sheet.addRow(report.columns.map((column) => row[column] ?? ""));
      sheet.columns.forEach((column) => { column.width = Math.min(42, Math.max(14, ...sheet.getColumn(column.number ?? 1).values.slice(1, 20).map((value) => String(value ?? "").length + 2))); });
      const file = await workbook.xlsx.writeBuffer();
      return new Response(file, { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename=${filename}.xlsx`, "cache-control": "private, no-store" } });
    }
    const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 10;
    pdf.setFontSize(13);
    pdf.text(report.title, margin, 12);
    pdf.setFontSize(8);
    pdf.text(`${parsed.data.from} to ${parsed.data.to} · ${report.rows.length} rows`, margin, 18);
    const colWidth = (pageWidth - margin * 2) / Math.max(1, report.columns.length);
    let y = 25;
    const drawRow = (values: string[], bold = false) => {
      pdf.setFont("helvetica", bold ? "bold" : "normal");
      const wrapped = values.map((value) => pdf.splitTextToSize(value, colWidth - 2) as string[]);
      const height = Math.max(5, ...wrapped.map((lines) => lines.length * 3.2 + 1));
      if (y + height > pageHeight - margin) { pdf.addPage(); y = margin; }
      wrapped.forEach((lines, index) => pdf.text(lines, margin + index * colWidth + 1, y + 3));
      pdf.setDrawColor(210);
      pdf.line(margin, y + height, pageWidth - margin, y + height);
      y += height;
    };
    drawRow(report.columns, true);
    for (const row of report.rows) drawRow(report.columns.map((column) => String(row[column] ?? "")));
    return new Response(pdf.output("arraybuffer"), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename=${filename}.pdf`, "cache-control": "private, no-store" } });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Report export failed." }, { status: 503 });
  }
}
