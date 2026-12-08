import { z } from "zod";

const emailEnvSchema = z.object({
  RESEND_API_KEY: z.string().min(1),
  EMAIL_FROM: z.string().email(),
});

/** Email delivery is optional; null means messages are queued but not sent. */
export function getEmailEnv() {
  const parsed = emailEnvSchema.safeParse({ RESEND_API_KEY: process.env.RESEND_API_KEY, EMAIL_FROM: process.env.EMAIL_FROM });
  return parsed.success ? parsed.data : null;
}
