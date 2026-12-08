import Link from "next/link";
import type { ReactNode } from "react";
import { BookOpen } from "lucide-react";
import { MobileNav, NavList, PageTitle } from "@/components/app-nav";
import { MotionProvider } from "@/components/motion";
import { GlobalSearch, UserMenu } from "@/components/topbar";
import { BRAND } from "@/lib/brand";
import { institutionLogo } from "@/lib/logo";
import { isAdminRole, type Profile } from "@/lib/types";

function SidebarContent({ libraryName, isAdmin, logo }: { libraryName: string; isAdmin: boolean; logo: string | null }) {
  return (
    <div className="flex h-full flex-col overflow-hidden bg-gradient-to-b from-[#242321] via-[#1d1c1a] to-[#171615]">
      <Link href="/admin/dashboard" className="mx-5 block shrink-0 border-b border-white/10 pb-4 pt-4">
        {logo ? (
          <span className="mb-3 flex items-center justify-center rounded-xl bg-white p-2.5 shadow-md">
            {/* A plain img keeps any logo format and size working without configuration. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} alt={BRAND.institution} className="h-auto w-full object-contain" />
          </span>
        ) : null}
        <span className="flex items-start gap-3">
          {logo ? null : <BookOpen aria-hidden="true" className="mt-0.5 size-10 shrink-0 text-[#e9dcc7]" strokeWidth={1.4} />}
          <span className="min-w-0">
            <span className="block text-lg font-semibold leading-6 text-white">{libraryName}</span>
            {logo ? null : <span className="mt-0.5 block text-[0.8125rem] leading-5 text-white/75">{BRAND.institution}</span>}
          </span>
        </span>
      </Link>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <NavList isAdmin={isAdmin} />
      </div>
      {/* Reading-room photo with a softly breathing lamp. Hidden on short screens so the menu has room. */}
      <div aria-hidden="true" className="relative hidden h-40 shrink-0 overflow-hidden [@media(min-height:820px)]:block">
        <div className="fade-top slow-zoom absolute inset-0 bg-cover bg-bottom" style={{ backgroundImage: "url(/images/sidebar-shelves.jpg)" }} />
        <div className="lamp-glow absolute right-4 top-3 size-24" />
      </div>
    </div>
  );
}

export function AppShell({ profile, libraryName, children }: { profile: Profile; libraryName: string; children: ReactNode }) {
  const sidebar = <SidebarContent libraryName={libraryName} isAdmin={isAdminRole(profile.role)} logo={institutionLogo()} />;
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", year: "numeric" }).formatToParts(new Date()).map((part) => [part.type, part.value]));

  return (
    <MotionProvider>
      <div className="min-h-screen bg-canvas text-ink">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-[17.5rem] lg:block">{sidebar}</aside>
        <div className="lg:pl-[17.5rem]">
          <header className="sticky top-0 z-20 border-b border-line bg-surface">
            <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-10">
              <MobileNav>{sidebar}</MobileNav>
              <PageTitle />
              <div className="ml-auto flex items-center gap-3 sm:gap-4">
                <GlobalSearch />
                <span className="hidden whitespace-nowrap text-sm font-medium text-ink sm:inline">{`${parts.weekday}, ${parts.day} ${parts.month} ${parts.year}`}</span>
                <span aria-hidden="true" className="hidden h-6 w-px bg-line sm:block" />
                <UserMenu name={profile.name} email={profile.email} role={profile.role} />
              </div>
            </div>
          </header>
          <main className="px-4 pb-10 sm:px-6 lg:px-10">{children}</main>
        </div>
      </div>
    </MotionProvider>
  );
}
