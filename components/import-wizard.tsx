"use client";

import Papa from "papaparse";
import { useMemo, useState } from "react";
import { bookImportRowSchema, studentImportRowSchema } from "@/lib/schemas/imports";

type ImportKind = "students" | "books";
type PreviewRow = { row: number; data: Record<string, unknown>; errors: string[] };
const templates: Record<ImportKind, Record<string, string>[]> = {
  students: [{ register_no: "", name: "", email: "", phone: "", programme: "", department: "", year: "", semester: "", section: "", batch: "" }],
  books: [{ title: "", author: "", isbn: "", category: "", publisher: "", edition: "", year: "", price: "", shelf_location: "", copies: "1" }],
};

function cleanHeaders(row: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key.trim().toLowerCase().replaceAll(" ", "_"), value == null ? "" : String(value).trim()]));
}

export function ImportWizard({ kind, registerNoPattern, allowedDomain }: { kind: ImportKind; registerNoPattern: string; allowedDomain: string }) {
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [result, setResult] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [generalError, setGeneralError] = useState("");
  const validRows = useMemo(() => rows.filter((row) => row.errors.length === 0).map((row) => row.data), [rows]);

  async function handleFile(file?: File) {
    setRows([]);
    setResult("");
    setGeneralError("");
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("Choose a file smaller than 10 MB.");
      let sourceRows: Record<string, unknown>[];
      if (file.name.toLowerCase().endsWith(".csv")) {
        const parsed = Papa.parse<Record<string, unknown>>(await file.text(), { header: true, skipEmptyLines: true, transformHeader: (value) => value.trim().toLowerCase().replaceAll(" ", "_") });
        if (parsed.errors.length) throw new Error(parsed.errors[0]?.message ?? "CSV parsing failed");
        sourceRows = parsed.data;
      } else if (/\.xlsx?$/i.test(file.name)) {
        const XLSX = await import("xlsx");
        const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0] ?? ""];
        if (!firstSheet) throw new Error("The workbook has no worksheet.");
        sourceRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: "", raw: false });
      } else {
        throw new Error("Choose an .xlsx, .xls, or .csv file.");
      }
      if (sourceRows.length > 5000) throw new Error("The file exceeds the 5,000 row limit.");
      const seen = new Set<string>();
      const preview = sourceRows.map((raw, index) => {
        const data = cleanHeaders(raw);
        const schema = kind === "students" ? studentImportRowSchema : bookImportRowSchema;
        const parsed = schema.safeParse(data);
        const errors = parsed.success ? [] : parsed.error.issues.map((issue) => `${issue.path.join(".") || "row"}: ${issue.message}`);
        if (kind === "students") {
          const register = String(data.register_no ?? "").trim().toUpperCase();
          try {
            if (register && !new RegExp(registerNoPattern).test(register)) errors.push("register_no: Does not match the configured register number pattern");
          } catch {
            errors.push("register_no: The configured register number pattern is invalid");
          }
          const email = String(data.email ?? "").toLowerCase();
          if (allowedDomain && email && email.split("@")[1] !== allowedDomain.toLowerCase()) errors.push("email: Must use the configured email domain");
          if (register && seen.has(register)) errors.push("register_no: Duplicate register number in this file");
          if (register) seen.add(register);
        }
        return { row: index + 2, data: parsed.success ? parsed.data as Record<string, unknown> : data, errors };
      });
      setRows(preview);
      if (preview.length === 0) setGeneralError("The file has no data rows.");
    } catch (error) {
      setGeneralError(error instanceof Error ? error.message : "Could not read the selected file.");
    }
  }

  function downloadTemplate() {
    const csv = Papa.unparse(templates[kind]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${kind}-import-template.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function downloadErrors(errors: { row: number; field: string; reason: string }[]) {
    const csv = Papa.unparse(errors);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${kind}-import-errors.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function confirmImport() {
    setBusy(true);
    setGeneralError("");
    try {
      const response = await fetch(`/api/imports/${kind}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ rows: validRows }),
      });
      const body = await response.json() as { imported?: number; copies_added?: number; errors?: { row: number; field: string; reason: string }[]; error?: string };
      if (!response.ok) throw new Error(body.error ?? "Import failed.");
      setResult(`${body.imported ?? 0} ${kind} imported${body.copies_added ? `; ${body.copies_added} copies added` : ""}.`);
      const validSources = rows.filter((row) => row.errors.length === 0);
      const serverErrors = (body.errors ?? []).map((error) => ({ ...error, row: validSources[error.row - 1]?.row ?? error.row }));
      const previewErrors = rows.flatMap((row) => row.errors.map((message) => {
        const separator = message.indexOf(":");
        return { row: row.row, field: separator > 0 ? message.slice(0, separator) : "row", reason: separator > 0 ? message.slice(separator + 1).trim() : message };
      }));
      const allErrors = [...previewErrors, ...serverErrors];
      if (allErrors.length) downloadErrors(allErrors);
      setRows([]);
    } catch (error) {
      setGeneralError(error instanceof Error ? error.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }

  const errorCount = rows.length - validRows.length;
  const previewErrorRows = () => rows.flatMap((row) => row.errors.map((message) => { const separator = message.indexOf(":"); return { row: row.row, field: separator > 0 ? message.slice(0, separator) : "row", reason: separator > 0 ? message.slice(separator + 1).trim() : message }; }));

  return (
    <section className="card">
      <div className="card-header">
        <div className="flex items-center gap-3">
          
          <div><h2 className="card-title">Import {kind}</h2><p className="mt-0.5 text-xs text-muted">Upload a spreadsheet, review validation row by row, then confirm valid rows.</p></div>
        </div>
        <button type="button" onClick={downloadTemplate} className="btn btn-secondary btn-sm">Download template</button>
      </div>
      <div className="space-y-4 p-5">
        <div>
          <label htmlFor={`import-${kind}`} className="label">Spreadsheet file</label>
          <input id={`import-${kind}`} type="file" accept=".csv,.xls,.xlsx" onChange={(event) => void handleFile(event.currentTarget.files?.[0])} className="block w-full text-sm text-ink-2 file:mr-3 file:rounded-md file:border file:border-line-strong file:bg-surface file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-ink hover:file:bg-surface-2" />
          <p className="hint">.xlsx, .xls or .csv, up to 10 MB and 5,000 rows.</p>
        </div>
        {generalError ? <p role="alert" className="alert alert-error">{generalError}</p> : null}
        {result ? <p role="status" className="alert alert-success">{result}</p> : null}
        {rows.length > 0 ? <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex flex-wrap items-center gap-2 text-sm"><span className="badge badge-success">{validRows.length} valid</span><span className={`badge ${errorCount ? "badge-danger" : "badge-neutral"}`}>{errorCount} with errors</span></p>
            <div className="flex flex-wrap gap-2">{rows.some((row) => row.errors.length) ? <button type="button" onClick={() => downloadErrors(previewErrorRows())} className="btn btn-secondary">Download validation errors</button> : null}<button disabled={busy || validRows.length === 0} onClick={() => void confirmImport()} className="btn btn-primary">{busy ? "Importing…" : `Import ${validRows.length} valid rows`}</button></div>
          </div>
          <div className="scroll-thin max-h-96 overflow-auto rounded-md border border-line"><table className="data-table compact"><thead><tr><th>Row</th><th>Preview</th><th>Validation</th></tr></thead><tbody>{rows.slice(0, 500).map((row) => <tr key={row.row} className="align-top"><td className="tabular-nums">{row.row}</td><td className="max-w-xl"><pre className="mono whitespace-pre-wrap !text-[0.6875rem] text-ink-2">{JSON.stringify(row.data)}</pre></td><td className={row.errors.length ? "text-red-700" : "text-emerald-700"}>{row.errors.length ? row.errors.join("; ") : "Ready"}</td></tr>)}</tbody></table></div>
          {rows.length > 500 ? <p className="text-xs text-muted">Showing first 500 rows. All valid rows are eligible for import.</p> : null}
        </> : null}
      </div>
    </section>
  );
}
