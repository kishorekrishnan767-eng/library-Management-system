import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BookOpen } from "lucide-react";
import { Books3D } from "@/components/book-scene-lazy";
import { MotionProvider, Reveal } from "@/components/motion";
import { getCurrentProfile } from "@/lib/auth/guards";
import { BRAND } from "@/lib/brand";
import { institutionLogo } from "@/lib/logo";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getCurrentProfile().catch(() => null)) redirect("/admin/dashboard");
  const logo = institutionLogo();
  return (
    <MotionProvider>
      <main className="grid min-h-screen bg-canvas lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section className="relative hidden overflow-hidden bg-[#1d1c1a] lg:flex lg:flex-col lg:justify-between lg:p-12">
          <div aria-hidden="true" className="slow-zoom absolute inset-0 bg-cover bg-center opacity-35" style={{ backgroundImage: "url(/images/sidebar-shelves.jpg)" }} />
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-[#1d1c1a] via-[#1d1c1a]/60 to-[#1d1c1a]" />
          <Reveal className="relative">
            <p className="text-sm font-medium uppercase tracking-[0.14em] text-[#d9c3a0]">{BRAND.institution}</p>
            <p className="mt-3 max-w-md text-4xl font-semibold leading-tight text-white">Every book, every loan, on one desk.</p>
          </Reveal>
          <Books3D className="relative min-h-0 flex-1" />
          <div className="relative">
            <p aria-hidden="true" className="mb-2 text-center text-xs text-[#d9c3a0]/80">Drag to turn the stack · Click a book to open it · Click again to turn the page</p>
            <p className="text-sm text-white/60">For library staff. Members are served at the counter.</p>
          </div>
        </section>
        <div className="flex items-center justify-center px-4 py-12">
          <Reveal delay={0.1} className="w-full max-w-sm">
            <div className="mb-8 text-center">
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt={BRAND.institution} className="mx-auto mb-4 h-auto w-full max-w-xs object-contain" />
              ) : <BookOpen aria-hidden="true" className="mx-auto mb-3 size-12 text-[#8b6a48]" strokeWidth={1.4} />}
              <p className="text-lg font-semibold text-ink">{BRAND.productName}</p>
              {logo ? null : <p className="text-sm text-muted">{BRAND.institution}</p>}
            </div>
            <section className="card p-6 sm:p-8">
              <h1 className="text-xl font-semibold text-ink">Sign in</h1>
              <p className="mb-6 mt-1 text-sm text-muted">Use your library staff account.</p>
              <LoginForm />
            </section>
            <p className="mt-6 text-center text-xs text-muted">Forgot your password? Ask a library administrator to set a new one.</p>
          </Reveal>
        </div>
      </main>
    </MotionProvider>
  );
}
