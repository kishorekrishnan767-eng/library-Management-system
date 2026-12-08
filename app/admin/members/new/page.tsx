import { MemberForm } from "@/components/member-form";
import { PageHeading } from "@/components/page-heading";
import { Alert } from "@/components/ui";
import { requireStaff } from "@/lib/auth/guards";
import { listAdvisors } from "@/lib/services/members";
import { isAdminRole } from "@/lib/types";

export default async function NewMemberPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [caller, advisors, params] = await Promise.all([requireStaff(), listAdvisors(), searchParams]);
  return <>
    <PageHeading back={{ href: "/admin/members", label: "Back to members" }} title="Add member" description="Register a borrower so books can be issued to them." />
    {params.error ? <Alert tone="error" role="alert" className="mb-4">{params.error}</Alert> : null}
    <MemberForm canAssignRoles={isAdminRole(caller.role)} advisors={advisors} />
  </>;
}
