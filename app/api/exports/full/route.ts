import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRoles } from "@/lib/auth/guards";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { audit } from "@/lib/audit";
import { db, query } from "@/lib/db";

// Column lists keep password hashes and sign-in sessions out of exports.
const exportTables: [string, string][] = [
  ["profiles", "id,register_no,name,email,phone,role,programme,department,year,semester,section,batch,advisor_id,status,created_at"],
  ...["books", "categories", "book_copies", "loans", "reservations", "fines", "settings", "fine_slabs", "holidays", "message_templates", "notifications", "book_requests", "audit_logs"].map((table): [string, string] => [table, "*"]),
];

export async function GET(request: Request) {
  const profile = await requireRoles(["admin", "super_admin"]);
  if (!(await consumeRateLimit("full-export", profile.id, 2, 3600))) return NextResponse.json({ error: "Full export limit reached. Try again later." }, { status: 429 });
  const format = z.enum(["xlsx", "csv"]).safeParse(new URL(request.url).searchParams.get("format") ?? "xlsx");
  if (!format.success) return NextResponse.json({ error: "Choose xlsx or csv format." }, { status: 400 });
  try {
    const sheets: { name: string; rows: Record<string, unknown>[] }[] = [];
    let total = 0;
    for (const [name, columns] of exportTables) {
      const rows = await query<Record<string, unknown>>(`SELECT ${columns} FROM ${name}`);
      total += rows.length;
      sheets.push({ name, rows });
    }
    await audit(db(), profile.id, "FULL_EXPORT", "database", format.data, null, { rows: total });
    const filename = `department-library-full-export-${new Date().toISOString().slice(0, 10)}`;
    if (format.data === "csv") {
      const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
      const lines = ["table,row_json"];
      for (const sheet of sheets) for (const row of sheet.rows) lines.push(`${quote(sheet.name)},${quote(JSON.stringify(row))}`);
      return new Response(`\uFEFF${lines.join("\r\n")}`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename=${filename}.csv`, "cache-control": "private, no-store" } });
    }
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Department Library";
    workbook.created = new Date();
    for (const sheetData of sheets) {
      const sheet = workbook.addWorksheet(sheetData.name.slice(0, 31));
      const columns = [...new Set(sheetData.rows.flatMap((row) => Object.keys(row)))];
      if (columns.length) {
        sheet.addRow(columns);
        sheet.getRow(1).font = { bold: true };
        sheet.views = [{ state: "frozen", ySplit: 1 }];
        for (const row of sheetData.rows) sheet.addRow(columns.map((column) => exportCell(row[column])));
      }
    }
    const file = await workbook.xlsx.writeBuffer();
    return new Response(file, { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename=${filename}.xlsx`, "cache-control": "private, no-store" } });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Full export failed." }, { status: 503 });
  }
}

function exportCell(value: unknown) {
  if (value == null || typeof value === "string" || typeof value === "number" || typeof value === "boolean" || value instanceof Date) return value ?? "";
  return JSON.stringify(value);
}
