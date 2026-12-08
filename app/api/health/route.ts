import { NextResponse } from "next/server";
import { queryOne } from "@/lib/db";

export async function GET() {
  const headers = { "cache-control": "no-store" };
  try {
    await queryOne("SELECT `key` FROM settings LIMIT 1");
    return NextResponse.json({ status: "ok", service: "department-library", database: "connected" }, { headers });
  } catch {
    return NextResponse.json({ status: "degraded", service: "department-library", database: "unavailable" }, { status: 503, headers });
  }
}
