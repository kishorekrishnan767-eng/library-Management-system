import { NextResponse } from "next/server";
import { Resend } from "resend";
import { requireRoles } from "@/lib/auth/guards";
import { getEmailEnv } from "@/lib/env";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { getSettings, settingText } from "@/lib/services/settings";

export async function POST() {
  const profile = await requireRoles(["admin", "super_admin"]);
  if (!(await consumeRateLimit("test-email", profile.id, 3, 3600))) return NextResponse.json({ error: "Test email limit reached. Try again later." }, { status: 429 });
  try {
    const env = getEmailEnv();
    if (!env) return NextResponse.json({ error: "Email is not set up. Add RESEND_API_KEY and EMAIL_FROM to .env.local." }, { status: 503 });
    const settings = await getSettings();
    const address = settingText(settings, "email_sender_address");
    const sender = address ? `${settingText(settings, "email_sender_name", "Department Library")} <${address}>` : env.EMAIL_FROM;
    const resend = new Resend(env.RESEND_API_KEY);
    const { error } = await resend.emails.send({ from: sender, to: profile.email, subject: "Library email delivery test", html: `<p>Hello ${profile.name.replace(/[&<>"']/g, "")},</p><p>Your library email configuration is working.</p>`, text: `Hello ${profile.name},\n\nYour library email configuration is working.` });
    if (error) return NextResponse.json({ error: error.message || "Email provider rejected the test message." }, { status: 502 });
    return NextResponse.json({ message: `Test email sent to ${profile.email}.` });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Email service is not configured.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
