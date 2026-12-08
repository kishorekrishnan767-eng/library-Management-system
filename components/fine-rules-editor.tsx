"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SettingItem } from "@/components/settings-group-form";

type Role = "student" | "faculty" | null;
type Slab = { localId: string; role: Role; from_day: string; to_day: string; rate_per_day: string; active: boolean };
type Preview = { student: number; faculty: number; sampleDays: number; sampleBookPrice: number };

function formatRupees(value: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value);
}

export function FineRulesEditor({ settings, initialSlabs }: { settings: SettingItem[]; initialSlabs: { id: string; role: Role; from_day: number; to_day: number | null; rate_per_day: number; active: boolean }[] }) {
  const router = useRouter();
  const [values, setValues] = useState(() => Object.fromEntries(settings.map((item) => [item.key, item.value === null ? "" : String(item.value)])));
  const [slabs, setSlabs] = useState<Slab[]>(initialSlabs.map((slab) => ({ localId: slab.id, role: slab.role, from_day: String(slab.from_day), to_day: slab.to_day == null ? "" : String(slab.to_day), rate_per_day: String(slab.rate_per_day), active: slab.active })));
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const normalizedValues = settings.map((item) => {
    const raw = values[item.key] ?? "";
    if (typeof item.value === "boolean") return { key: item.key, value: raw === "true" };
    if (typeof item.value === "number") return { key: item.key, value: Number(raw) };
    return { key: item.key, value: raw };
  });
  const normalizedSlabs = slabs.map((slab) => ({
    role: slab.role,
    from_day: Number(slab.from_day),
    to_day: slab.to_day === "" ? null : Number(slab.to_day),
    rate_per_day: Number(slab.rate_per_day),
    active: slab.active,
  }));

  async function requestPreview() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/settings/fine-preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ values: normalizedValues, slabs: normalizedSlabs, sampleDays: 20, sampleBookPrice: 500 }) });
      const body = await response.json() as Preview & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not preview fine rules.");
      setPreview(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not preview fine rules.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmSave() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/settings/fine-rules", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ values: normalizedValues, slabs: normalizedSlabs }) });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not save fine rules.");
      setPreview(null);
      router.replace("/admin/settings?tab=fines&saved=1");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save fine rules.");
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }

  function updateSlab(localId: string, key: keyof Slab, value: string | boolean | Role) {
    setSlabs((current) => current.map((slab) => slab.localId === localId ? { ...slab, [key]: value } : slab));
  }

  return <>
    <section className="card">
      <div className="card-header"><div><h2 className="card-title">Fine settings</h2><p className="mt-0.5 text-xs text-muted">These rules are snapshotted when a new loan is issued. Existing loans keep their saved rules.</p></div></div>
      <div className="grid gap-x-6 gap-y-5 p-5 sm:grid-cols-2 xl:grid-cols-3">
        {settings.map((setting) => {
          const isBoolean = typeof setting.value === "boolean";
          const isNumber = typeof setting.value === "number";
          return <div key={setting.key}>
            <label htmlFor={`fine-${setting.key}`} className="label capitalize">{setting.key.replaceAll("_", " ")}</label>
            {isBoolean ? <select id={`fine-${setting.key}`} value={values[setting.key] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [setting.key]: event.target.value }))} className="field"><option value="true">Enabled</option><option value="false">Disabled</option></select> : setting.key === "cap_type" ? <select id={`fine-${setting.key}`} value={values[setting.key] ?? "book_price"} onChange={(event) => setValues((current) => ({ ...current, [setting.key]: event.target.value }))} className="field"><option value="flat">Flat amount</option><option value="book_price">Book price</option><option value="none">No cap</option></select> : <input id={`fine-${setting.key}`} type={isNumber ? "number" : "text"} min={isNumber ? 0 : undefined} max={setting.key === "damaged_percent" ? 100 : undefined} step={isNumber ? "0.01" : undefined} value={values[setting.key] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [setting.key]: event.target.value }))} className="field" />}
            {setting.description ? <p className="hint">{setting.description}</p> : null}
          </div>;
        })}
      </div>
      <div className="border-t border-line p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-semibold">Daily fine slabs</h3><p className="mt-0.5 text-xs text-muted">Role can be shared across all members or scoped to students/faculty.</p></div><button type="button" onClick={() => setSlabs((current) => [...current, { localId: crypto.randomUUID(), role: null, from_day: "1", to_day: "", rate_per_day: "0", active: true }])} className="btn btn-secondary btn-sm">Add slab</button></div>
        {slabs.length ? <div className="space-y-2">{slabs.map((slab, index) => <div key={slab.localId} className={`panel grid items-end gap-3 p-3 sm:grid-cols-[2rem_1fr_1fr_1fr_1fr_auto_auto] ${slab.active ? "" : "opacity-60"}`}>
          <span className="hidden size-8 place-items-center self-end rounded-md bg-surface text-xs font-bold text-muted ring-1 ring-line sm:grid">{index + 1}</span>
          <label className="text-xs font-medium text-muted">Role<select aria-label="Slab role" value={slab.role ?? "all"} onChange={(event) => updateSlab(slab.localId, "role", event.target.value === "all" ? null : event.target.value as Role)} className="field mt-1"><option value="all">All roles</option><option value="student">Student</option><option value="faculty">Faculty</option></select></label>
          <label className="text-xs font-medium text-muted">From overdue day<input aria-label="Slab from day" type="number" min="1" value={slab.from_day} onChange={(event) => updateSlab(slab.localId, "from_day", event.target.value)} className="field mt-1" /></label>
          <label className="text-xs font-medium text-muted">To day (blank = no limit)<input aria-label="Slab to day" type="number" min="1" value={slab.to_day} onChange={(event) => updateSlab(slab.localId, "to_day", event.target.value)} className="field mt-1" /></label>
          <label className="text-xs font-medium text-muted">Rate / day (₹)<input aria-label="Slab rate" type="number" min="0" step="0.01" value={slab.rate_per_day} onChange={(event) => updateSlab(slab.localId, "rate_per_day", event.target.value)} className="field mt-1" /></label>
          <label className="check min-h-10 text-xs"><input type="checkbox" checked={slab.active} onChange={(event) => updateSlab(slab.localId, "active", event.target.checked)} /> Active</label>
          <button type="button" onClick={() => setSlabs((current) => current.filter((item) => item.localId !== slab.localId))} aria-label="Remove slab" className="btn btn-ghost btn-sm !min-h-10 !text-danger">Remove</button>
        </div>)}</div> : <p className="panel p-4 text-center text-sm text-muted">No slabs yet. Add one to charge a daily overdue fine.</p>}
      </div>
      {error ? <div className="px-5 pb-5"><p role="alert" className="alert alert-error">{error}</p></div> : null}
      <div className="flex justify-end rounded-b-[0.875rem] border-t border-line bg-surface-2 px-5 py-3">
        <button type="button" disabled={busy} onClick={() => void requestPreview()} className="btn btn-primary">{busy ? "Calculating…" : "Preview and confirm fine rules"}</button>
      </div>
    </section>
    {preview ? <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="presentation">
      <section role="dialog" aria-modal="true" aria-labelledby="fine-preview-title" className="card w-full max-w-lg p-6 shadow-xl">
        <h2 id="fine-preview-title" className=" text-xl font-semibold">Confirm fine rule changes</h2>
        <p className="mt-2 text-sm text-muted">Preview for {preview.sampleDays} overdue days using a {formatRupees(preview.sampleBookPrice)} book-price cap sample.</p>
        <dl className="panel mt-5 divide-y divide-line text-sm">
          <div className="flex justify-between px-4 py-3"><dt className="text-muted">Student estimate</dt><dd className="font-semibold tabular-nums">{formatRupees(preview.student)}</dd></div>
          <div className="flex justify-between px-4 py-3"><dt className="text-muted">Faculty estimate</dt><dd className="font-semibold tabular-nums">{formatRupees(preview.faculty)}</dd></div>
        </dl>
        <p className="mt-4 text-xs leading-5 text-muted">The fine rules and all slabs will be saved together and audited. New loans use the new rules.</p>
        <div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => setPreview(null)} className="btn btn-secondary">Cancel</button><button type="button" disabled={busy} onClick={() => void confirmSave()} className="btn btn-primary">{busy ? "Saving…" : "Confirm and save"}</button></div>
      </section>
    </div> : null}
  </>;
}
