import Link from "next/link";
import { PageHeading } from "@/components/page-heading";
import { FineRulesEditor } from "@/components/fine-rules-editor";
import { SettingsGroupForm, type SettingItem } from "@/components/settings-group-form";
import { SettingsTools } from "@/components/settings-tools";
import { SubmitButton } from "@/components/submit-button";
import { Alert, EmptyState } from "@/components/ui";
import { requireStaff } from "@/lib/auth/guards";
import { formatDate } from "@/lib/dates";
import { query } from "@/lib/db";
import { getSlabs } from "@/lib/services/settings";
import { isAdminRole } from "@/lib/types";
import { addHolidayAction, changePasswordAction, deleteHolidayAction, resetSettingsGroupAction, saveMessageTemplateAction } from "./actions";

const allTabs = ["borrowing", "fines", "reminders", "academic", "library", "system", "templates", "maintenance", "account"] as const;
type Tab = typeof allTabs[number];
const placeholders = ["student_name", "register_no", "book_title", "due_date", "fine_amount", "days_overdue", "library_name", "receipt_no"];

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string; error?: string; saved?: string; reset?: string }> }) {
  const [params, profile] = await Promise.all([searchParams, requireStaff()]);
  const tab: Tab = allTabs.includes(params.tab as Tab) ? params.tab as Tab : "borrowing";
  const admin = isAdminRole(profile.role);
  const visibleTabs = allTabs.filter((item) => admin || !["fines", "system", "maintenance"].includes(item));
  const activeTab = visibleTabs.includes(tab) ? tab : "borrowing";
  const group = activeTab === "templates" || activeTab === "maintenance" || activeTab === "account" ? null : activeTab;
  const [settings, slabs, templates, holidays] = await Promise.all([
    group ? query<SettingItem>("SELECT `key`, value, description FROM settings WHERE group_name = ? ORDER BY `key`", [group]) : [],
    activeTab === "fines" ? getSlabs() : [],
    activeTab === "templates" ? query<{ id: string; type: string; subject: string; body: string; active: boolean }>("SELECT id, type, subject, body, active FROM message_templates ORDER BY type") : [],
    activeTab === "library" ? query<{ id: string; holiday_date: string; reason: string }>("SELECT id, holiday_date, reason FROM holidays ORDER BY holiday_date") : [],
  ]);
  const resetGroup = group;

  return <>
    <PageHeading title="Library settings" description="Manage borrowing, fines, reminders, academic rules, library hours, and templates." />
    <nav aria-label="Settings sections" className="tabs mb-6">{visibleTabs.map((item) => {
      return <Link key={item} href={`/admin/settings?tab=${item}`} aria-current={activeTab === item ? "page" : undefined} className="tab capitalize">{item}</Link>;
    })}</nav>
    {params.saved ? <Alert tone="success" role="status" className="mb-4">Changes saved.</Alert> : null}
    {params.reset ? <Alert tone="success" role="status" className="mb-4">Defaults restored.</Alert> : null}
    {params.error ? <Alert tone="error" role="alert" className="mb-4">{params.error}</Alert> : null}
    {activeTab === "fines" ? <FineRulesEditor key={JSON.stringify([settings, slabs.map(({ role, from_day, to_day, rate_per_day, active }) => [role, from_day, to_day, rate_per_day, active])])} settings={settings} initialSlabs={slabs} /> : null}
    {group && group !== "fines" ? <SettingsGroupForm key={JSON.stringify(settings)} group={group} settings={settings} /> : null}
    {activeTab === "library" ? <section className="card mt-6">
      <div className="card-header"><div><h2 className="card-title">Library holidays</h2><p className="mt-0.5 text-xs text-muted">Due dates that fall on a holiday move to the next working day.</p></div></div>
      <form action={addHolidayAction} className="grid gap-3 border-b border-line p-5 sm:grid-cols-[12rem_minmax(0,1fr)_auto]"><label className="label !mb-0">Date<input className="field mt-1.5" type="date" name="date" required /></label><label className="label !mb-0">Reason<input className="field mt-1.5" name="reason" minLength={2} maxLength={300} required /></label><SubmitButton className="btn btn-primary self-end">Add holiday</SubmitButton></form>
      {holidays.length ? <ul className="divide-y divide-line">{holidays.map((holiday) => <li key={holiday.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm"><span className="flex items-center gap-3"><span className="badge badge-neutral">{formatDate(holiday.holiday_date)}</span><span className="text-ink-2">{holiday.reason}</span></span><form action={deleteHolidayAction}><input type="hidden" name="id" value={holiday.id} /><SubmitButton className="btn btn-ghost btn-sm !text-danger" confirm="Click again">Remove</SubmitButton></form></li>)}</ul> : <p className="p-5 text-sm text-muted">No holidays added yet.</p>}
    </section> : null}
    {activeTab === "templates" ? <section className="space-y-4">{templates.map((template) => {
      const tokens = [...template.subject.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g), ...template.body.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)];
      const unknown = [...new Set(tokens.map((match) => match[1]))].filter((name) => !placeholders.includes(name));
      return <form key={`${template.id}:${template.subject}:${template.body}:${template.active}`} action={saveMessageTemplateAction} className="card">
        <input type="hidden" name="id" value={template.id} /><input type="hidden" name="active" value="false" />
        <div className="card-header"><h2 className="card-title capitalize">{template.type.replaceAll("_", " ")}</h2><label className="check"><input type="checkbox" name="active" value="true" defaultChecked={template.active} />Active</label></div>
        <div className="space-y-3 p-5">
          <input className="field" name="subject" defaultValue={template.subject} aria-label="Email subject" required maxLength={300} />
          <textarea className="field min-h-40 font-mono !text-[0.8125rem]" name="body" defaultValue={template.body} aria-label="Email HTML body" required maxLength={10000} />
          <div className="flex flex-wrap gap-1.5"><span className="text-xs text-muted">Available placeholders:</span>{placeholders.map((name) => <code key={name} className="kbd !text-[0.6875rem]">{`{{${name}}}`}</code>)}</div>
          {unknown.length ? <p role="alert" className="text-sm text-amber-800">Unknown placeholders remain visible: {unknown.map((name) => `{{${name}}}`).join(", ")}</p> : null}
        </div>
        <div className="flex justify-end rounded-b-[0.875rem] border-t border-line bg-surface-2 px-5 py-3"><SubmitButton>Save template</SubmitButton></div>
      </form>;
    })}{!templates.length ? <EmptyState title="No message templates. Run npm run db:setup to add them." /> : null}</section> : null}
    {activeTab === "maintenance" ? <SettingsTools /> : null}
    {activeTab === "account" ? <form action={changePasswordAction} className="card max-w-lg">
      <div className="card-header"><div><h2 className="card-title">Change password</h2><p className="mt-0.5 text-xs text-muted">Signed in as {profile.email}. Other devices are signed out after a change.</p></div></div>
      <div className="space-y-4 p-5">
        <div><label htmlFor="current" className="label">Current password</label><input id="current" name="current" type="password" autoComplete="current-password" required className="field" /></div>
        <div><label htmlFor="next" className="label">New password</label><input id="next" name="next" type="password" autoComplete="new-password" minLength={8} required className="field" /></div>
        <div><label htmlFor="confirm" className="label">Repeat new password</label><input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} required className="field" /></div>
      </div>
      <div className="card-footer"><SubmitButton>Update password</SubmitButton></div>
    </form> : null}
    {resetGroup ? <form action={resetSettingsGroupAction} className="card mt-6 flex flex-wrap items-center justify-between gap-4 p-5"><div><h2 className="text-sm font-semibold capitalize">Restore {resetGroup} defaults</h2><p className="mt-0.5 text-xs text-muted">This overwrites the current values for this group.</p></div><input type="hidden" name="group" value={resetGroup} /><SubmitButton className="btn btn-warning" confirm="Click again to reset">Reset group</SubmitButton></form> : null}
  </>;
}
