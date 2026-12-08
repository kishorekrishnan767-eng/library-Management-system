import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaff } from "@/lib/auth/guards";
import { errorMessage } from "@/lib/errors";
import { configuredEmailDomain } from "@/lib/security/email-domain";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { importMembers } from "@/lib/services/members";

const payloadSchema = z.object({ rows: z.array(z.record(z.string(), z.unknown())).min(1).max(5000) });

export async function POST(request: Request) {
  const profile = await requireStaff();
  const parsed = payloadSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid import payload." }, { status: 400 });
  if (!(await consumeRateLimit("import", profile.id, 30, 3600))) return NextResponse.json({ error: "Import rate limit reached. Try again later." }, { status: 429 });
  try {
    return NextResponse.json(await importMembers(profile.id, parsed.data.rows, configuredEmailDomain()));
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Import failed.") }, { status: 400 });
  }
}
