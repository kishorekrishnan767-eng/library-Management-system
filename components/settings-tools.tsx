"use client";

import { useState } from "react";

type PreviewItem = { email: string; name: string; type: string; subject: string; reason: string };

export function SettingsTools() {
  const [status, setStatus] = useState("");
  const [preview, setPreview] = useState<PreviewItem[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function exportSettings() {
    setStatus("");
    const response = await fetch("/api/settings/export", { cache: "no-store" });
    if (!response.ok) { setStatus("Could not export settings."); return; }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "library-settings.json";
    link.click();
    URL.revokeObjectURL(url);
    setStatus("Settings exported.");
  }

  async function importSettings(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setStatus("");
    try {
      if (file.size > 1_000_000) throw new Error("Settings file must be under 1 MB.");
      const response = await fetch("/api/settings/export", { method: "POST", headers: { "content-type": "application/json" }, body: await file.text() });
      const result = await response.json() as { error?: string; imported?: number };
      if (!response.ok) throw new Error(result.error ?? "Import failed.");
      setStatus(`Imported ${result.imported ?? 0} setting values. Refresh the page to see them.`);
      window.location.reload();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTestEmail() {
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/settings/test-email", { method: "POST" });
      const result = await response.json() as { error?: string; message?: string };
      if (!response.ok) throw new Error(result.error ?? "Test email failed.");
      setStatus(result.message ?? "Test email sent.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Test email failed.");
    } finally { setBusy(false); }
  }

  async function dryRun() {
    setBusy(true);
    setStatus("");
    setPreview(null);
    try {
      const response = await fetch("/api/cron/daily", { method: "POST" });
      const result = await response.json() as { error?: string; would_notify?: PreviewItem[] };
      if (!response.ok) throw new Error(result.error ?? "Could not prepare reminder preview.");
      setPreview(result.would_notify ?? []);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not prepare reminder preview.");
    } finally { setBusy(false); }
  }

  const [armed, setArmed] = useState(false);

  async function sendReminders() {
    if (!armed) { setArmed(true); return; }
    setArmed(false);
    setBusy(true);
    setStatus("");
    setPreview(null);
    try {
      const response = await fetch("/api/cron/daily?send=1", { method: "POST" });
      const result = await response.json() as { error?: string; expiredReservations?: number; created?: number; sent?: number; failed?: number; emailConfigured?: boolean };
      if (!response.ok) throw new Error(result.error ?? "Could not run the reminders.");
      setStatus(`${result.created ?? 0} reminder(s) queued, ${result.sent ?? 0} sent, ${result.failed ?? 0} failed, ${result.expiredReservations ?? 0} expired hold(s) released.${result.emailConfigured ? "" : " Email is not set up, so nothing was sent."}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not run the reminders.");
    } finally { setBusy(false); }
  }

  return <div className="grid gap-6 lg:grid-cols-2">
    <section className="card">
      <div className="card-header"><div className="flex items-center gap-3"><div><h2 className="card-title">Settings backup and delivery checks</h2><p className="mt-0.5 text-xs text-muted">Exports contain library settings and fine slabs. Restrict the downloaded file to administrators.</p></div></div></div>
      <div className="space-y-5 p-5">
        <div>
          <p className="label">Full database export</p>
          <div className="flex flex-wrap gap-2">
            <a href="/api/exports/full?format=xlsx" className="btn btn-secondary">Full database export · Excel</a>
            <a href="/api/exports/full?format=csv" className="btn btn-secondary">Full database export · CSV</a>
          </div>
        </div>
        <div>
          <p className="label">Settings file</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void exportSettings()} className="btn btn-secondary">Export JSON</button>
            <label className={`btn btn-secondary ${busy ? "opacity-60" : ""}`}>{busy ? "Working…" : "Import JSON"}<input type="file" accept="application/json,.json" className="sr-only" disabled={busy} onChange={(event) => void importSettings(event.target.files?.[0])} /></label>
          </div>
        </div>
      </div>
    </section>

    <section className="card">
      <div className="card-header"><div className="flex items-center gap-3"><div><h2 className="card-title">Email and reminders</h2><p className="mt-0.5 text-xs text-muted">Verify delivery settings and preview who would be reminded today.</p></div></div></div>
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => void sendTestEmail()} className="btn btn-secondary">Send test email to me</button>
          <button type="button" disabled={busy} onClick={() => void dryRun()} className="btn btn-primary">Run reminders now (dry run)</button>
          <button type="button" disabled={busy} onClick={() => void sendReminders()} onBlur={() => setArmed(false)} className={`btn ${armed ? "btn-warning" : "btn-secondary"}`}>{armed ? "Click again to send" : "Send reminders now"}</button>
        </div>
        {status ? <p role="status" className="alert alert-info">{status}</p> : null}
        {preview ? <div className="panel">
          <h3 className="border-b border-line px-4 py-3 text-sm font-semibold">Reminder preview · {preview.length} recipient(s)</h3>
          {preview.length ? <ul className="scroll-thin max-h-72 divide-y divide-line overflow-auto text-sm">{preview.map((item, index) => <li key={`${item.email}-${item.type}-${index}`} className="px-4 py-2.5"><p><strong className="text-ink">{item.name}</strong> <span className="text-muted">· {item.email}</span> <span className="badge badge-info ml-1">{item.type.replaceAll("_", " ")}</span></p><p className="mt-0.5 text-xs text-muted">{item.subject} — {item.reason}</p></li>)}</ul> : <p className="px-4 py-3 text-sm text-muted">No reminders would be queued today.</p>}
        </div> : null}
      </div>
    </section>
  </div>;
}
