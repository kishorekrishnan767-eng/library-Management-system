import { PageHeading } from "@/components/page-heading";
import { IssueReturnForm } from "@/components/issue-return-form";
import { Alert } from "@/components/ui";
import { formatDate, formatINR } from "@/lib/dates";

export default async function IssueReturnPage({ searchParams }: { searchParams: Promise<{ issued?: string; returned?: string; renewed?: string; error?: string; mode?: string; code?: string }> }) {
  const params = await searchParams;
  // Prefill from the dashboard scan bar: an issue starts with the member, a return with the copy.
  const code = (params.code ?? "").trim().slice(0, 64);
  const isAccession = /^ACC-/i.test(code);
  const mode = params.mode === "return" || params.mode === "renew" ? params.mode : "issue";
  const [title, member, due] = (params.issued ?? "").split("|");
  return <>
    <PageHeading title="Issue / return" description="Scan or type the member and copy, check the details, then confirm." />
    {params.issued ? <Alert tone="success" role="status" className="mb-5">Book issued successfully{title && due ? `: ${title} to ${member}, due ${formatDate(due)}.` : "."}</Alert> : null}
    {params.returned !== undefined ? <Alert tone="success" role="status" className="mb-5">Book returned successfully.{Number(params.returned) > 0 ? ` A fine of ${formatINR(Number(params.returned))} is now listed in Fines.` : " No fine is due."}</Alert> : null}
    {params.renewed ? <Alert tone="success" role="status" className="mb-5">Loan renewed. The new due date is {formatDate(params.renewed)}.</Alert> : null}
    {params.error ? <Alert tone="error" role="alert" className="mb-5">{params.error}</Alert> : null}
    <IssueReturnForm key={`${mode}:${code}:${params.issued ?? ""}${params.returned ?? ""}${params.renewed ?? ""}`} initialMode={mode} initialRegister={mode === "issue" && !isAccession ? code : ""} initialAccession={mode !== "issue" || isAccession ? code : ""} />
  </>;
}
