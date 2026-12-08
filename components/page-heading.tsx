import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";

/**
 * Page hero: title and summary on the left, the reading-room shelf photo fading in on the right.
 * Bleeds to the edges of <main> so the photo meets the content edge.
 */
export function PageHeading({ title, description, actions, back, art }: { title: string; description?: string; actions?: ReactNode; back?: { href: string; label: string }; art?: ReactNode }) {
  return (
    <div className="relative -mx-4 mb-6 overflow-hidden px-4 sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
      <div aria-hidden="true" className="fade-left slow-zoom pointer-events-none absolute inset-y-0 right-0 hidden w-[46%] max-w-[40rem] bg-cover bg-[center_right] opacity-95 md:block" style={{ backgroundImage: "url(/images/shelves-banner.jpg)" }} />
      {art}
      <div className="relative flex min-h-[7.5rem] flex-wrap items-center justify-between gap-4 py-6">
        <div className="min-w-0 max-w-2xl">
          {back ? (
            <Link href={back.href} className="mb-2 inline-flex items-center gap-0.5 text-sm text-muted hover:text-ink">
              <ChevronLeft aria-hidden="true" className="size-4" />
              {back.label}
            </Link>
          ) : null}
          <h1 className="text-2xl font-semibold tracking-[-0.01em] text-ink sm:text-[1.75rem]">{title}</h1>
          {description ? <p className="mt-1.5 text-[0.9375rem] text-ink-2">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}
