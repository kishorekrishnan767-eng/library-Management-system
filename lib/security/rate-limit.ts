import "server-only";
import { createHash } from "node:crypto";
import { execute, queryOne } from "@/lib/db";

export async function consumeRateLimit(scope: string, identity: string, limit: number, windowSeconds: number): Promise<boolean> {
  const key = createHash("sha256").update(`${scope}:${identity}`).digest("hex");
  // request_count is assigned first so it compares against the previous window start.
  await execute(
    `INSERT INTO api_rate_limits (bucket_key, window_started_at, request_count) VALUES (?, UTC_TIMESTAMP(3), 1)
     ON DUPLICATE KEY UPDATE
       request_count = IF(window_started_at <= UTC_TIMESTAMP(3) - INTERVAL ? SECOND, 1, request_count + 1),
       window_started_at = IF(window_started_at <= UTC_TIMESTAMP(3) - INTERVAL ? SECOND, UTC_TIMESTAMP(3), window_started_at)`,
    [key, windowSeconds, windowSeconds],
  );
  const row = await queryOne<{ request_count: number }>("SELECT request_count FROM api_rate_limits WHERE bucket_key = ?", [key]);
  return (row?.request_count ?? 0) <= limit;
}
