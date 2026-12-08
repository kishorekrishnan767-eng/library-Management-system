import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRoles } from "@/lib/auth/guards";
import { errorMessage } from "@/lib/errors";
import { saveFineRules } from "@/lib/services/settings";

const valuesSchema = z.array(z.object({ key: z.enum(["fines_enabled", "faculty_exempt", "cap_type", "cap_value", "count_holidays", "lost_processing_fee", "damaged_percent"]), value: z.unknown() })).max(20);
const slabsSchema = z.array(z.object({ role: z.enum(["student", "faculty"]).nullable(), from_day: z.number().int().min(1), to_day: z.number().int().min(1).nullable(), rate_per_day: z.number().min(0), active: z.boolean() })).max(100);

export async function POST(request: Request) {
  const profile = await requireRoles(["admin", "super_admin"]);
  const parsed = z.object({ values: valuesSchema, slabs: slabsSchema }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Fine rules are invalid." }, { status: 400 });
  try {
    const saved = await saveFineRules(profile.id, parsed.data.values.map(({ key, value }) => ({ key, value })), parsed.data.slabs);
    return NextResponse.json({ saved });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Could not save fine rules.") }, { status: 400 });
  }
}
