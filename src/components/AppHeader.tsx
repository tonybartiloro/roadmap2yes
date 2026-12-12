import Link from "next/link";
import { Logo } from "@/components/brand/Logo";

/**
 * Header of the signed-in area: the logo, linking to Home. Not a heading and not sticky (it
 * scrolls away with the page). The link fills the 44 px row (touch target) and carries the
 * accessible name, so the logo inside is decorative and the name is read once.
 * Same column and side margins as `main`; the top padding keeps clear of the status bar in a
 * full-screen PWA.
 */
export function AppHeader() {
  return (
    <header className="mx-auto w-full max-w-[1120px] px-4 pt-[env(safe-area-inset-top)] md:px-8 print:hidden">
      <Link
        href="/"
        aria-label="roadmap2yes, home"
        className="text-primary focus-visible:ring-ring inline-flex h-11 items-center rounded-md focus-visible:ring-2 focus-visible:outline-none"
      >
        <Logo decorative size={24} />
      </Link>
    </header>
  );
}
