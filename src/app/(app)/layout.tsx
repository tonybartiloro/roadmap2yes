import type { ReactNode } from "react";
import { AppNav } from "@/components/AppNav";
import { BrandLink } from "@/components/BrandLink";
import { loadCoupleNames } from "@/components/couple-names";
import { EmailStatusProvider } from "@/components/EmailOffBanner";
import { PageMotion } from "@/components/motion/PageMotion";
import { GIFTS_HREF, GUESTS_HREF } from "@/components/nav-routes";
import { emailHasFault, emailNotOff } from "@/components/email-status";
import { AlertsSeen } from "@/features/alerts/AlertsSeen";
import { hasOwnDevices } from "@/features/alerts/has-devices";
import { navVisibility } from "@/components/nav-visibility";
import { loadEmailState } from "@/lib/email";
import { createClient } from "@/lib/supabase/server";

/**
 * Shell of the signed-in area: skip link, navigation (floating bar / column / menu), the phone logo
 * row and the content column.
 * Access control is NOT here: the proxy guards and RLS own it. The email state (`loadEmailState()`,
 * once per request) is handed to `EmailOffBanner` through a provider; `unknown` is never "off".
 *
 * "Invitati" and "Regali" depend on the `guests` / `gifts` read permissions (`navVisibility`: one
 * 1.5 s abort signal, in parallel, fail-open); the couple's names are read with them.
 * It runs on full loads and refreshes, not on client navigation (a shared layout stays mounted),
 * so a permission change shows only after a reload.
 *
 * The logo row is above the title of every phone page, error and loading states included; a page
 * that carries its own `BrandLink variant="pill"` (Home) hides it. A page that needs the wider
 * column (Home on large screens) marks its root with `data-wide`.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const [service, [visibility, names, alerts]] = await Promise.all([
    loadEmailState(),
    createClient().then((db) =>
      Promise.all([navVisibility(db), loadCoupleNames(db), hasOwnDevices(db)]),
    ),
  ]);
  const hiddenHrefs = [
    ...(visibility.guests ? [] : [GUESTS_HREF]),
    ...(visibility.gifts ? [] : [GIFTS_HREF]),
  ];
  return (
    <EmailStatusProvider emailEnabled={emailNotOff(service)} emailFault={emailHasFault(service)}>
      <a
        href="#contenuto"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-full px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Vai al contenuto
      </a>
      {alerts ? <AlertsSeen /> : null}
      <AppNav names={names} hiddenHrefs={hiddenHrefs} />
      <div className="group/shell md:pl-[84px] lg:pl-[228px] print:pl-0">
        <header className="px-4 pt-[calc(env(safe-area-inset-top)+6px)] group-has-[[data-brand-pill]]/shell:hidden md:hidden print:hidden">
          <BrandLink variant="line" />
        </header>
        <main
          id="contenuto"
          // `clip`: the small slide into a detail must not let a phone or a tablet scroll sideways
          className="mx-auto w-full max-w-[1120px] px-4 pt-1 pb-[calc(var(--bar-space)+0.75rem)] has-[[data-wide]]:max-w-[1456px] md:pt-5 md:pr-6 md:pb-10 md:pl-1.5 lg:pt-6 lg:pr-7 lg:pl-2 max-lg:overflow-x-clip print:max-w-none print:p-0"
        >
          <PageMotion>{children}</PageMotion>
        </main>
      </div>
    </EmailStatusProvider>
  );
}
