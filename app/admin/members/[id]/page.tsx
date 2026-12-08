import Link from "next/link";
import { notFound } from "next/navigation";
import { MemberForm } from "@/components/member-form";
import { Reveal } from "@/components/motion";
import { PageHeading } from "@/components/page-heading";
import { SubmitButton } from "@/components/submit-button";
import { Alert, StatusBadge } from "@/components/ui";
import { requireStaff } from "@/lib/auth/guards";
import { formatDate, formatINR } from "@/lib/dates";
import { activeLoans } from "@/lib/services/circulation";
import { getMember, listAdvisors, noDues } from "@/lib/services/members";
import { isAdminRole, STAFF_ROLES } from "@/lib/types";
import { changeMemberStatusAction } from "../actions";

export default async function MemberDetailsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; statusChanged?: string; error?: string }> }) {
  const [{ id }, query, caller] = await Promise.all([params, searchParams, requireStaff()]);
  const member = await getMember(id);
  if (!member) notFound();
  const [advisors, dues, loans] = await Promise.all([listAdvisors(), noDues(id), activeLoans({ where: "l.user_id = ?", values: [id] })]);
  const admin = isAdminRole(caller.role);
  const staffMember = STAFF_ROLES.includes(member.role);
  const mayManage = member.id !== caller.id && (admin || !staffMember);
  const nextStatus = member.status === "active" ? "blocked" : "active";
  return <>
    <PageHeading back={{ href: "/admin/members", label: "Back to members" }} title={member.name} description={`${member.register_no ?? member.email} · ${member.role.replaceAll("_", " ")}`} actions={<>
      <StatusBadge status={member.status} />
      {member.status === "active" && member.register_no ? <Link href={`/admin/issue-return?mode=issue&code=${encodeURIComponent(member.register_no)}`} className="btn btn-primary">Issue a book</Link> : null}
    </>} />
    {query.saved || query.statusChanged ? <Alert tone="success" role="status" className="mb-4">Member record updated.</Alert> : null}
    {query.error ? <Alert tone="error" role="alert" className="mb-4">{query.error}</Alert> : null}

    <Reveal className="card mb-6 flex flex-wrap items-center gap-4 p-5">
      <div className="mr-auto"><h2 className="font-semibold">No-dues check</h2><p className="mt-0.5 text-sm text-muted">{dues.eligible ? "No active loans or outstanding fines." : `${dues.activeLoans} active ${dues.activeLoans === 1 ? "loan" : "loans"} · ${formatINR(dues.unpaidFines)} unpaid fines`}</p></div>
      {dues.unpaidFines > 0 ? <Link href={`/admin/fines?status=unpaid&q=${encodeURIComponent(member.register_no ?? member.name)}`} className="btn btn-secondary">View fines</Link> : null}
      {mayManage && member.status !== "graduated" ? <form action={changeMemberStatusAction}><input type="hidden" name="id" value={member.id} /><input type="hidden" name="status" value={nextStatus} /><SubmitButton className={`btn ${nextStatus === "blocked" ? "btn-warning" : "btn-secondary"}`} confirm={nextStatus === "blocked" ? "Click again to block" : undefined}>{nextStatus === "blocked" ? "Block member" : "Unblock member"}</SubmitButton></form> : null}
      {admin && mayManage && member.role === "student" && member.status !== "graduated" ? <form action={changeMemberStatusAction}><input type="hidden" name="id" value={member.id} /><input type="hidden" name="status" value="graduated" /><SubmitButton className="btn btn-secondary" confirm="Click again to graduate">Graduate student</SubmitButton></form> : null}
    </Reveal>

    {loans.length ? (
      <Reveal delay={0.08} className="card mb-6 overflow-hidden">
        <div className="card-header"><h2 className="card-title">Books with this member</h2></div>
        <div className="overflow-x-auto">
          <table className="data-table compact">
            <thead><tr><th>Book</th><th>Accession no.</th><th>Due date</th><th className="text-right">Fine so far</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{loans.map((loan) => (
              <tr key={loan.loan_id}>
                <td className="text-ink">{loan.title}</td>
                <td className="mono">{loan.accession_no}</td>
                <td className={`whitespace-nowrap ${loan.days_overdue ? "font-medium text-danger" : ""}`}>{formatDate(loan.due_date)}</td>
                <td className="text-right tabular-nums">{formatINR(loan.accrued_fine)}</td>
                <td className="whitespace-nowrap text-right">
                  <Link href={`/admin/issue-return?mode=renew&code=${loan.accession_no}`} className="btn btn-ghost btn-sm">Renew</Link>
                  <Link href={`/admin/issue-return?mode=return&code=${loan.accession_no}`} className="btn btn-secondary btn-sm">Return</Link>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Reveal>
    ) : null}

    {admin || !staffMember ? <MemberForm member={member} canAssignRoles={admin} advisors={advisors.filter((advisor) => advisor.id !== member.id)} /> : <Alert tone="info">Only an administrator can edit staff accounts.</Alert>}
  </>;
}
