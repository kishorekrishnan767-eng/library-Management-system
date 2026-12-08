"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { KeyRound, LogOut, Search } from "lucide-react";
import { logoutAction } from "@/app/(auth)/login/actions";
import { LookupInput } from "@/components/lookup-input";

/** Finds a member or book from anywhere. Ctrl+K (or /) focuses it. */
export function GlobalSearch() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const wrapper = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function focus(event: KeyboardEvent) {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((event.target as HTMLElement).tagName);
      if (((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") || (event.key === "/" && !typing)) {
        event.preventDefault();
        wrapper.current?.querySelector("input")?.focus();
      }
    }
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);
  return (
    <div ref={wrapper} className="relative hidden w-72 md:block">
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-muted" />
      <LookupInput types={["member", "book"]} value={value} onValueChange={setValue} onSelect={(result) => { setValue(""); router.push(result.href); }}
        aria-label="Search members and books" placeholder="Search members or books" className="field !pl-9 !pr-14" />
      <kbd className="kbd pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2">Ctrl K</kbd>
    </div>
  );
}

export function UserMenu({ name, email, role }: { name: string; email: string; role: string }) {
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function close(event: Event) {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node)) setOpenOn(null);
    }
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <motion.button type="button" whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.94 }} onClick={() => setOpenOn(open ? null : pathname)} aria-expanded={open} aria-label={`Account menu for ${name}`}
        className="grid size-10 place-items-center rounded-full bg-[#8b5a35] text-base font-medium text-white shadow-sm ring-2 ring-white">
        {name.trim().charAt(0).toUpperCase() || "?"}
      </motion.button>
      <AnimatePresence>
        {open ? (
          <motion.div initial={{ opacity: 0, y: -8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.96 }} transition={{ duration: 0.16 }}
            className="absolute right-0 top-full z-40 mt-2 w-64 origin-top-right overflow-hidden rounded-xl border border-line bg-surface shadow-xl">
            <div className="border-b border-line px-4 py-3">
              <p className="truncate text-sm font-semibold text-ink">{name}</p>
              <p className="truncate text-xs text-muted">{email}</p>
              <p className="mt-1 text-xs capitalize text-muted">{role.replaceAll("_", " ")}</p>
            </div>
            <Link href="/admin/settings?tab=account" className="flex items-center gap-2 px-4 py-2.5 text-sm text-ink hover:bg-surface-2"><KeyRound aria-hidden="true" className="size-4" />Change password</Link>
            <form action={logoutAction}><button className="flex w-full items-center gap-2 border-t border-line px-4 py-2.5 text-sm text-ink hover:bg-surface-2"><LogOut aria-hidden="true" className="size-4" />Sign out</button></form>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
