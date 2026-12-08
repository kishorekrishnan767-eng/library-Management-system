import { PageHeading } from "@/components/page-heading";
import { EmptyState } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/guards";
import { like, query } from "@/lib/db";

type Entry = {
  id: number; action: string; entity: string; entity_id: string; before: unknown; after: unknown; created_at: string;
  name: string | null; email: string | null; role: string | null;
};

const isDay = (value?: string) => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
const stamp = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<{ entity?: string; from?: string; to?: string }> }) {
  await requireAdmin();
  const params = await searchParams;
  const where: string[] = [];
  const values: unknown[] = [];
  if (params.entity) { where.push("a.entity LIKE ?"); values.push(like(params.entity.slice(0, 80))); }
  if (isDay(params.from)) { where.push("a.created_at >= ?"); values.push(new Date(`${params.from}T00:00:00+05:30`)); }
  if (isDay(params.to)) { where.push("a.created_at <= ?"); values.push(new Date(`${params.to}T23:59:59.999+05:30`)); }
  const entries = await query<Entry>(
    `SELECT a.id, a.action, a.entity, a.entity_id, a.\`before\`, a.\`after\`, a.created_at, p.name, p.email, p.role
     FROM audit_logs a LEFT JOIN profiles p ON p.id = a.actor_id ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY a.id DESC LIMIT 500`, values);
  return <>
    <PageHeading title="Audit log" description="Append-only record of privileged changes and operational actions." />
    <form action="/admin/audit-log" method="get" className="card mb-6 grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
      <label className="label !mb-0">Entity<input name="entity" defaultValue={params.entity} className="field mt-1.5" placeholder="settings, profiles, loans…" /></label>
      <label className="label !mb-0">From<input type="date" name="from" defaultValue={params.from} className="field mt-1.5" /></label>
      <label className="label !mb-0">To<input type="date" name="to" defaultValue={params.to} className="field mt-1.5" /></label>
      <button className="btn btn-primary self-end">Filter audit log</button>
    </form>
    {entries.length ? (
      <ol className="card divide-y divide-line">{entries.map((entry) => (
        <li key={entry.id}>
          <details className="group">
            <summary className="flex cursor-pointer flex-wrap items-start gap-4 p-5 transition hover:bg-surface-2">
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold text-ink"><span className="capitalize">{entry.action.replaceAll("_", " ").toLowerCase()}</span> · <span className="badge badge-neutral !normal-case align-middle">{entry.entity}</span></h2>
                <p className="mt-1 text-sm text-muted">{entry.name ?? "System"} {entry.email ? `(${entry.email})` : ""} · <span className="capitalize">{entry.role?.replaceAll("_", " ") ?? "system"}</span> · {stamp.format(new Date(entry.created_at))}</p>
                <p className="mono mt-1 break-all text-xs text-muted">Record: {entry.entity_id}</p>
              </div>
              <span className="text-xs text-muted">#{entry.id}</span>
            </summary>
            <div className="grid gap-3 px-5 pb-5 lg:grid-cols-2">
              <pre className="panel scroll-thin max-h-80 overflow-auto p-3 text-xs"><strong className="text-muted">Before</strong>{"\n"}{JSON.stringify(entry.before, null, 2) ?? "null"}</pre>
              <pre className="panel scroll-thin max-h-80 overflow-auto p-3 text-xs"><strong className="text-muted">After</strong>{"\n"}{JSON.stringify(entry.after, null, 2) ?? "null"}</pre>
            </div>
          </details>
        </li>
      ))}</ol>
    ) : <EmptyState title="No audit records match these filters." />}
  </>;
}
