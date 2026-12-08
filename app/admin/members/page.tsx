import Link from "next/link";
import { ImportWizard } from "@/components/import-wizard";
import { Reveal } from "@/components/motion";
import { PageHeading } from "@/components/page-heading";
import { SubmitButton } from "@/components/submit-button";
import { Alert, EmptyState, StatusBadge } from "@/components/ui";
import { requireStaff } from "@/lib/auth/guards";
import { listMembers } from "@/lib/services/members";
import { getSettings, settingText } from "@/lib/services/settings";
import { isAdminRole } from "@/lib/types";
import { promoteStudentsAction } from "./actions";

export default async function MembersPage({ searchParams }: { searchParams: Promise<{ q?: string; year?: string; section?: string; status?: string; promoted?: string; error?: string }> }) {
  const params = await searchParams;
  const caller = await requireStaff();
  const [members, settings] = await Promise.all([
    listMembers({ q: params.q?.trim(), year: Number(params.year) || undefined, section: params.section?.trim(), status: params.status }),
    getSettings(),
  ]);
  const admin = isAdminRole(caller.role);
  const filtered = !!(params.q || params.year || params.section || params.status);
  return <>
    <PageHeading title="Members" description="Student, faculty and staff records of the library." actions={<>
      {admin ? <><a href="/api/exports/full?format=xlsx" className="btn btn-secondary">Full export · Excel</a><a href="/api/exports/full?format=csv" className="btn btn-secondary">Full export · CSV</a></> : null}
      <Link href="/admin/members/new" className="btn btn-primary">Add member</Link>
    </>} />
    {params.promoted !== undefined ? <Alert tone="success" role="status" className="mb-4">Promoted {params.promoted} students.</Alert> : null}
    {params.error ? <Alert tone="error" role="alert" className="mb-4">{params.error}</Alert> : null}
    <form key={`${params.q}|${params.year}|${params.section}|${params.status}`} action="/admin/members" method="get" className="card mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_7rem_8rem_10rem_auto_auto]">
      <input name="q" defaultValue={params.q} className="field" placeholder="Name, register number or email" aria-label="Search members" />
      <input name="year" type="number" min="1" max="6" defaultValue={params.year} className="field" placeholder="Year" aria-label="Year" />
      <input name="section" defaultValue={params.section} className="field" placeholder="Section" aria-label="Section" />
      <select name="status" defaultValue={params.status ?? ""} className="field" aria-label="Status"><option value="">Any status</option><option value="active">Active</option><option value="blocked">Blocked</option><option value="graduated">Graduated</option></select>
      <button className="btn btn-secondary">Filter members</button>
      {filtered ? <Link href="/admin/members" className="btn btn-ghost">Clear</Link> : null}
    </form>
    <Reveal>
      {!members.length ? <EmptyState title="No members found" description={filtered ? "Try different filters." : "Import a student spreadsheet or add a member record."} /> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr>{["Register no.", "Name", "Role", "Class", "Status", ""].map((header) => <th key={header}>{header}</th>)}</tr></thead>
            <tbody>{members.map((member) => (
              <tr key={member.id}>
                <td className="mono text-ink">{member.register_no ?? "—"}</td>
                <td><Link href={`/admin/members/${member.id}`} className="block font-medium text-ink hover:underline">{member.name}</Link><span className="text-xs text-muted">{member.email}</span></td>
                <td className="capitalize">{member.role.replaceAll("_", " ")}</td>
                <td>{member.programme ?? "—"}{member.year ? ` · Year ${member.year}` : ""}{member.section ? ` · ${member.section}` : ""}</td>
                <td><StatusBadge status={member.status} /></td>
                <td className="text-right"><Link className="btn btn-ghost btn-sm" href={`/admin/members/${member.id}`}>View</Link></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Reveal>
    {admin ? (
      <form action={promoteStudentsAction} className="card mt-6 flex flex-wrap items-end gap-4 p-5">
        <div className="mr-auto"><h2 className="text-sm font-semibold">Year-end promotion</h2><p className="mt-0.5 text-xs text-muted">Move active students in a programme, from the chosen year upwards, up one year.</p></div>
        <div><label htmlFor="programme" className="label">Promote programme</label><input id="programme" name="programme" required className="field" /></div>
        <div><label htmlFor="fromYear" className="label">From year</label><input id="fromYear" name="fromYear" type="number" min="1" max="5" defaultValue="1" required className="field w-28" /></div>
        <SubmitButton confirm="Click again to promote">Promote students</SubmitButton>
      </form>
    ) : null}
    <div className="mt-10"><ImportWizard kind="students" registerNoPattern={settingText(settings, "register_no_regex", "^[A-Za-z0-9-]{4,30}$")} allowedDomain={settingText(settings, "allowed_email_domain")} /></div>
  </>;
}
