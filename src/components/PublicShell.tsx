import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";

/**
 * Frame of public pages without data (invite, "su invito", unsubscribe, service down): logo
 * and a centred column. Reads nothing: the theme comes from the root layout (cookie or default).
 */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#contenuto"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-md px-4 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Vai al contenuto
      </a>
      <header className="px-6 pt-6">
        <Logo size={28} className="text-primary block" />
      </header>
      <main id="contenuto" className="mx-auto w-full max-w-xl flex-1 px-6 py-10">
        {children}
      </main>
    </div>
  );
}
