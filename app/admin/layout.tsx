import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/guards";
import { BRAND } from "@/lib/brand";
import { getSettings, settingText } from "@/lib/services/settings";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const profile = await requireStaff();
  const libraryName = settingText(await getSettings(), "college_name", BRAND.productName);
  return <AppShell profile={profile} libraryName={libraryName}>{children}</AppShell>;
}
