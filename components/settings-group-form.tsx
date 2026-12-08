"use client";

import { useState } from "react";
import { saveSettingsGroupAction } from "@/app/admin/settings/actions";
import { SubmitButton } from "@/components/submit-button";

export type SettingItem = { key: string; value: unknown; description: string | null };

function displayValue(setting: SettingItem) {
  if (setting.value === null) return "";
  if (typeof setting.value === "object") return JSON.stringify(setting.value, null, 2);
  return String(setting.value);
}

function inputType(setting: SettingItem) {
  if (typeof setting.value === "boolean") return "boolean";
  if (typeof setting.value === "number") return "number";
  if (setting.value === null && ["semester_start", "semester_end", "semester_return_deadline"].includes(setting.key)) return "date";
  if (typeof setting.value === "object") return "json";
  return "text";
}

export function SettingsGroupForm({ group, settings }: { group: string; settings: SettingItem[] }) {
  const [values, setValues] = useState(() => Object.fromEntries(settings.map((setting) => [setting.key, displayValue(setting)])));
  const payload = JSON.stringify(settings.map((setting) => ({ key: setting.key, value: values[setting.key] ?? "" })));
  return <form action={saveSettingsGroupAction} className="card">
    <input type="hidden" name="group" value={group} />
    <input type="hidden" name="values" value={payload} />
    <div className="card-header"><div><h2 className="card-title capitalize">{group} settings</h2><p className="mt-0.5 text-xs text-muted">Changes apply immediately after saving and are recorded in the audit log.</p></div></div>
    <div className="grid gap-x-6 gap-y-5 p-5 sm:grid-cols-2">
      {settings.map((setting) => {
        const kind = inputType(setting);
        const value = values[setting.key] ?? "";
        const update = (next: string) => setValues((current) => ({ ...current, [setting.key]: next }));
        return <div key={setting.key} className={kind === "json" ? "sm:col-span-2" : ""}>
          <label htmlFor={`setting-${setting.key}`} className="label capitalize">{setting.key.replaceAll("_", " ")}</label>
          {kind === "boolean" ? <select id={`setting-${setting.key}`} value={value} onChange={(event) => update(event.target.value)} className="field"><option value="true">Enabled</option><option value="false">Disabled</option></select> :
            kind === "json" ? <textarea id={`setting-${setting.key}`} rows={6} value={value} onChange={(event) => update(event.target.value)} className="field font-mono !text-xs" spellCheck={false} /> :
                <input id={`setting-${setting.key}`} type={kind} min={kind === "number" ? 0 : undefined} max={setting.key === "send_hour_ist" ? 23 : undefined} step={kind === "number" ? "any" : undefined} value={value} onChange={(event) => update(event.target.value)} className="field" />}
          {setting.description ? <p className="hint">{setting.description}</p> : null}
        </div>;
      })}
    </div>
    <div className="flex justify-end rounded-b-[0.875rem] border-t border-line bg-surface-2 px-5 py-3"><SubmitButton>Save {group} settings</SubmitButton></div>
  </form>;
}
