import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRoles } from "@/lib/auth/guards";
import { errorMessage } from "@/lib/errors";
import { previewFineRules } from "@/lib/services/settings";

const valueSchema = z.array(z.object({ key: z.string(), value: z.unknown() })).max(20);
const slabSchema = z.array(z.object({
  role: z.enum(["student", "faculty"]).nullable(),
  from_day: z.number().int().min(1),
  to_day: z.number().int().min(1).nullable(),
  rate_per_day: z.number().min(0),
  active: z.boolean(),
})).max(100);
const requestSchema = z.object({ values: valueSchema, slabs: slabSchema, sampleDays: z.number().int().min(0).max(3650), sampleBookPrice: z.number().min(0) });

export async function POST(request: Request) {
  await requireRoles(["admin", "super_admin"]);
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Fine preview input is invalid." }, { status: 400 });
  const values = new Map(parsed.data.values.map((item) => [item.key, item.value]));
  const common = {
    days: parsed.data.sampleDays,
    slabs: parsed.data.slabs,
    finesEnabled: values.get("fines_enabled") === true,
    facultyExempt: values.get("faculty_exempt") === true,
    capType: z.enum(["flat", "book_price", "none"]).catch("book_price").parse(values.get("cap_type")),
    capValue: Number(values.get("cap_value") ?? 0),
    bookPrice: parsed.data.sampleBookPrice,
  };
  try {
    return NextResponse.json({ student: previewFineRules({ ...common, role: "student" }), faculty: previewFineRules({ ...common, role: "faculty" }), sampleDays: parsed.data.sampleDays, sampleBookPrice: parsed.data.sampleBookPrice });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Preview failed.") }, { status: 400 });
  }
}
