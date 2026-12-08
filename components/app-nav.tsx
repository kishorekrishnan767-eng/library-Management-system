"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, BookCopy, CalendarDays, ChartColumn, History, House, IndianRupee, Menu, Settings, Users, X, type LucideIcon } from "lucide-react";

type NavItem = { label: string; href: string; icon: LucideIcon };
type NavGroup = { title?: string; items: NavItem[] };

function navGroups(isAdmin: boolean): NavGroup[] {
  return [
    {
      items: [
        { label: "Dashboard", href: "/admin/dashboard", icon: House },
        { label: "Issue / return", href: "/admin/issue-return", icon: ArrowLeftRight },
      ],
    },
    {
      title: "Circulation",
      items: [
        { label: "Reservations", href: "/admin/reservations", icon: CalendarDays },
        { label: "Fines", href: "/admin/fines", icon: IndianRupee },
      ],
    },
    {
      title: "Collection",
      items: [
        { label: "Books", href: "/admin/books", icon: BookCopy },
        { label: "Members", href: "/admin/members", icon: Users },
      ],
    },
    {
      title: "Administration",
      items: [
        { label: "Reports", href: "/admin/reports", icon: ChartColumn },
        { label: "Settings", href: "/admin/settings", icon: Settings },
        ...(isAdmin ? [{ label: "Audit log", href: "/admin/audit-log", icon: History }] : []),
      ],
    },
  ];
}

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export function NavList({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  // Each copy of the menu (sidebar, drawer) animates its own highlight.
  const pillId = useId();
  return (
    <nav aria-label="Main navigation" className="space-y-4">
      {navGroups(isAdmin).map((group, index) => (
        <div key={group.title ?? index}>
          {group.title ? <p className="mx-1 mb-1.5 border-b border-white/10 px-2 pb-1.5 text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-white/65">{group.title}</p> : null}
          <ul className="space-y-0.5">
            {group.items.map(({ label, href, icon: Icon }) => {
              const active = isActive(pathname, href);
              return (
                <li key={href}>
                  <Link href={href} aria-current={active ? "page" : undefined} className={`group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[0.9375rem] ${active ? "font-semibold text-white" : "text-white/80 hover:bg-white/[0.06] hover:text-white"}`}>
                    {active ? <motion.span layoutId={pillId} transition={{ type: "spring", stiffness: 480, damping: 38 }} className="absolute inset-0 rounded-lg border border-white/15 bg-gradient-to-b from-[#97764f] to-[#6f5539] shadow-[0_1px_0_rgb(255_255_255/0.15)_inset,0_2px_6px_rgb(0_0_0/0.35)]" /> : null}
                    <Icon aria-hidden="true" className="relative size-5 shrink-0 transition-transform duration-200 group-hover:scale-110" strokeWidth={1.6} />
                    <span className="relative truncate transition-transform duration-200 group-hover:translate-x-0.5">{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

const pageTitles: [string, string][] = [
  ["/admin/dashboard", "Dashboard"],
  ["/admin/issue-return", "Issue / return"],
  ["/admin/reservations", "Reservations"],
  ["/admin/fines", "Fines"],
  ["/admin/books", "Books"],
  ["/admin/members", "Members"],
  ["/admin/reports", "Reports"],
  ["/admin/settings", "Settings"],
  ["/admin/audit-log", "Audit log"],
];

export function PageTitle() {
  const pathname = usePathname();
  const title = pageTitles.find(([prefix]) => isActive(pathname, prefix))?.[1] ?? "Library";
  return <p className="truncate text-lg font-semibold text-ink">{title}</p>;
}

/**
 * Off-canvas drawer for small screens. Closes automatically on navigation.
 * Portalled to <body> so no ancestor can become the containing block for the overlay.
 */
export function MobileNav({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  return (
    <>
      <button type="button" onClick={() => setOpenOn(pathname)} className="btn btn-ghost btn-icon -ml-2 lg:hidden" aria-label="Open navigation" aria-expanded={open}>
        <Menu aria-hidden="true" className="!size-5" />
      </button>
      {open ? createPortal(
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <motion.button type="button" aria-label="Close navigation" onClick={() => setOpenOn(null)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 bg-black/50" />
          <motion.div initial={{ x: "-100%" }} animate={{ x: 0 }} transition={{ type: "spring", stiffness: 380, damping: 38 }} className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-sidebar">
            <button type="button" onClick={() => setOpenOn(null)} aria-label="Close navigation" className="absolute right-2 top-3 z-20 grid size-9 place-items-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white">
              <X aria-hidden="true" className="size-4" />
            </button>
            {children}
          </motion.div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
