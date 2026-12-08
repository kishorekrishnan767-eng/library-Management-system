import "server-only";
import { execute, type Connection } from "@/lib/db";

/** Append-only history of changes, shown on the Audit log page. */
export async function audit(connection: Connection, actorId: string | null, action: string, entity: string, entityId: string, before: unknown = null, after: unknown = null) {
  const json = (value: unknown) => (value === null || value === undefined ? null : JSON.stringify(value, (key, item) => (key === "password_hash" ? undefined : item)));
  await execute("INSERT INTO audit_logs (actor_id, action, entity, entity_id, `before`, `after`) VALUES (?, ?, ?, ?, ?, ?)", [actorId, action, entity, entityId, json(before), json(after)], connection);
}
