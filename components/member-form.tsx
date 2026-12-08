"use client";

import { useState, type ReactNode } from "react";
import { saveMemberAction } from "@/app/admin/members/actions";
import { SubmitButton } from "@/components/submit-button";
import { STAFF_ROLES, type Profile, type Role } from "@/lib/types";

function FormSection({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-8 gap-y-4 px-5 py-6 sm:px-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <div>
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        <p className="mt-1 text-xs leading-5 text-muted">{description}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </div>
  );
}

export function MemberForm({ member, canAssignRoles, advisors }: { member?: Profile; canAssignRoles: boolean; advisors: { id: string; name: string }[] }) {
  const [role, setRole] = useState<Role>(member?.role ?? "student");
  const staff = STAFF_ROLES.includes(role);
  return <form action={saveMemberAction} className="card divide-y divide-line">
    {member?.id ? <input type="hidden" name="id" value={member.id} /> : null}
    <FormSection title="Identity" description="Used to identify the member at the counter.">
      <div><label htmlFor="register_no" className="label">Register number</label><input id="register_no" name="register_no" defaultValue={member?.register_no ?? ""} className="field mono !text-sm" maxLength={50} disabled={!!member && !canAssignRoles} />{member && !canAssignRoles ? <input type="hidden" name="register_no" value={member.register_no ?? ""} /> : null}</div>
      <div><label htmlFor="name" className="label">Full name</label><input id="name" name="name" defaultValue={member?.name} required className="field" maxLength={200} /></div>
      <div><label htmlFor="email" className="label">Email</label><input id="email" name="email" type="email" defaultValue={member?.email} required className="field" disabled={!!member && !canAssignRoles} />{member && !canAssignRoles ? <input type="hidden" name="email" value={member.email} /> : null}</div>
      <div><label htmlFor="phone" className="label">Phone (optional)</label><input id="phone" name="phone" defaultValue={member?.phone ?? ""} className="field" maxLength={40} /></div>
      <div><label htmlFor="role" className="label">Role</label><select id="role" name="role" value={role} onChange={(event) => setRole(event.target.value as Role)} disabled={!canAssignRoles} className="field capitalize">{(canAssignRoles ? ["student", "faculty", "librarian", "admin", "super_admin"] : ["student", "faculty"]).map((option) => <option key={option} value={option}>{option.replaceAll("_", " ")}</option>)}</select>{!canAssignRoles ? <input type="hidden" name="role" value={role} /> : null}</div>
      {canAssignRoles && staff ? <div><label htmlFor="password" className="label">{member ? "New password (leave blank to keep)" : "Password"}</label><input id="password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={256} required={!member} className="field" /><p className="mt-1 text-xs text-muted">Library staff sign in with their email and this password.</p></div> : null}
    </FormSection>
    <FormSection title="Academic details" description="Programme and class information used for reports and promotions.">
      <div><label htmlFor="programme" className="label">Programme</label><input id="programme" name="programme" defaultValue={member?.programme ?? ""} className="field" /></div>
      <div><label htmlFor="department" className="label">Department</label><input id="department" name="department" defaultValue={member?.department ?? ""} className="field" /></div>
      <div><label htmlFor="year" className="label">Year</label><input id="year" name="year" type="number" min="1" max="6" defaultValue={member?.year ?? ""} className="field" /></div>
      <div><label htmlFor="semester" className="label">Semester</label><input id="semester" name="semester" type="number" min="1" max="12" defaultValue={member?.semester ?? ""} className="field" /></div>
      <div><label htmlFor="section" className="label">Section</label><input id="section" name="section" defaultValue={member?.section ?? ""} className="field" /></div>
      <div><label htmlFor="batch" className="label">Batch</label><input id="batch" name="batch" defaultValue={member?.batch ?? ""} className="field" /></div>
      <div className="sm:col-span-2"><label htmlFor="advisor_id" className="label">Class advisor</label><select id="advisor_id" name="advisor_id" defaultValue={member?.advisor_id ?? ""} className="field" disabled={!!member && !canAssignRoles}><option value="">Not assigned</option>{advisors.map((advisor) => <option key={advisor.id} value={advisor.id}>{advisor.name}</option>)}</select>{member && !canAssignRoles ? <input type="hidden" name="advisor_id" value={member.advisor_id ?? ""} /> : null}</div>
    </FormSection>
    <div className="flex justify-end rounded-b-[0.875rem] bg-surface-2 px-5 py-4 sm:px-6"><SubmitButton>Save member</SubmitButton></div>
  </form>;
}
