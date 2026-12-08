import { redirect } from "next/navigation";

export default function HomePage() {
  // The admin layout sends visitors without a session to the sign-in page.
  redirect("/admin/dashboard");
}
