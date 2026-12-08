import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { requireRoles } from "@/lib/auth/guards";
import { previewDailyReminders, runDailyReminders } from "@/lib/notifications/engine";
import { consumeRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 300;

function validSecret(request: Request): boolean {
  const configured = process.env.CRON_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!configured || !supplied) return false;
  return timingSafeEqual(createHash("sha256").update(configured).digest(), createHash("sha256").update(supplied).digest());
}

export async function GET(request: Request) {
  if (!validSecret(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    const summary = await runDailyReminders();
    console.info("department-library daily reminders", summary);
    return NextResponse.json(summary, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("department-library daily reminders failed", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Reminder job failed." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const profile = await requireRoles(["admin", "super_admin"]);
  if (new URL(request.url).searchParams.get("send") === "1") {
    if (!(await consumeRateLimit("reminder-send", profile.id, 6, 3600))) return NextResponse.json({ error: "Send limit reached. Try again later." }, { status: 429 });
    try {
      return NextResponse.json(await runDailyReminders(), { headers: { "cache-control": "no-store" } });
    } catch (error) {
      console.error(error);
      return NextResponse.json({ error: "Could not run the reminders." }, { status: 503 });
    }
  }
  if (!(await consumeRateLimit("reminder-dry-run", profile.id, 20, 3600))) return NextResponse.json({ error: "Dry-run limit reached. Try again later." }, { status: 429 });
  try {
    const would_notify = await previewDailyReminders();
    return NextResponse.json({ would_notify }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Reminder preview failed." }, { status: 503 });
  }
}
