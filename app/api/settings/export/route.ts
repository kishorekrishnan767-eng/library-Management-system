import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRoles } from "@/lib/auth/guards";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { query } from "@/lib/db";
import { errorMessage } from "@/lib/errors";
import { getSlabs, importSettings } from "@/lib/services/settings";

const importSchema = z.object({
  format: z.literal("department-library-settings"),
  version: z.literal(1),
  exported_at: z.iso.datetime().optional(),
  settings: z.record(z.string().min(1).max(100), z.unknown()),
  slabs: z.array(z.object({ role: z.enum(["student", "faculty"]).nullable(), from_day: z.number().int().min(1), to_day: z.number().int().min(1).nullable(), rate_per_day: z.number().min(0), active: z.boolean() })).max(100),
}).strict();

export async function GET() {
  await requireRoles(["admin", "super_admin"]);
  const [settings, slabs] = await Promise.all([query<{ key: string; value: unknown }>("SELECT `key`, value FROM settings ORDER BY group_name, `key`"), getSlabs()]);
  const values = Object.fromEntries(settings.map(({ key, value }) => [key, value]));
  const body = { format: "department-library-settings", version: 1, exported_at: new Date().toISOString(), settings: values, slabs: slabs.map(({ role, from_day, to_day, rate_per_day, active }) => ({ role, from_day, to_day, rate_per_day, active })) };
  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": "attachment; filename=library-settings.json", "cache-control": "no-store" },
  });
}

export async function POST(request: Request) {
  const profile = await requireRoles(["admin", "super_admin"]);
  if (!(await consumeRateLimit("settings-import", profile.id, 5, 3600))) return NextResponse.json({ error: "Settings import limit reached. Try again later." }, { status: 429 });
  const parsed = importSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Import file is invalid or has an unsupported version." }, { status: 400 });
  try {
    const imported = await importSettings(profile.id, Object.entries(parsed.data.settings).map(([key, value]) => ({ key, value })), parsed.data.slabs);
    return NextResponse.json({ imported });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Settings import failed.") }, { status: 400 });
  }
}
