import type { ReactNode } from "react";
import { AppHeader } from "@/components/AppHeader";
import { AppNav } from "@/components/AppNav";
import { EmailStatusProvider } from "@/components/EmailOffBanner";
import { GIFTS_HREF, GUESTS_HREF } from "@/components/nav-routes";
import { emailHasFault, emailNotOff } from "@/components/email-status";
import { navVisibility } from "@/components/nav-visibility";
import { loadEmailState } from "@/lib/email";
import { createClient } from "@/lib/supabase/server";

/**
 * Shell of the signed-in area: skip link, navigation (bottom bar / rail) and the content column.
 * Access control is NOT here: the proxy guards and RLS own it. The email state (`loadEmailState()`,
 * once per request) is handed to `EmailOffBanner` through a provider; `unknown` is never "off".
 *
 * "Invitati" and "Regali" in the bar depend on the `guests` / `gifts` read permissions
 * (`navVisibility`: the reads share one 1.5 s abort signal, run in parallel, fail-open).
 * It runs on full loads and refreshes, not on client navigation (a shared layout stays mounted),
 * so a permission change shows only after a reload.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const [service, visibility] = await Promise.all([
    loadEmailState(),
    createClient().then(navVisibility),
  ]);
  const hiddenHrefs = [
    ...(visibility.guests ? [] : [GUESTS_HREF]),
    ...(visibility.gifts ? [] : [GIFTS_HREF]),
  ];
  return (
    <EmailStatusProvider emailEnabled={emailNotOff(service)} emailFault={emailHasFault(service)}>
      <a
        href="#contenuto"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-md px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Vai al contenuto
      </a>
      <AppNav hiddenHrefs={hiddenHrefs} />
      <div className="md:pl-20 lg:pl-56 print:pl-0">
        <AppHeader />
        <main
          id="contenuto"
          className="mx-auto w-full max-w-[1120px] px-4 pt-3 pb-28 md:px-8 md:pb-10 print:max-w-none print:p-0"
        >
          {children}
        </main>
      </div>
    </EmailStatusProvider>
  );
}
