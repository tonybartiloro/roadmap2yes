import Link from "next/link";
import { CircleHelp } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Section route -> in-app guide page (the file name in `docs/functional`, without `.md`).
 * A test checks that every page here exists. Options sub-pages have no page of their own, so
 * they have no entry and no link (no generic link to the guide home).
 */
export const HELP_PAGES = {
  "/": "home-e-novita",
  "/percorso": "percorso",
  "/scelte": "scelte",
  "/budget": "budget",
  "/invitati": "invitati",
  // The Sala view of Invitati (`?vista=sala`) has its own page.
  "/invitati?vista=sala": "sala-e-posti",
  "/invitati?vista=inviti": "inviti",
  "/invitati/programma": "programma-della-giornata",
  "/invitati/catering": "foglio-catering",
  "/invitati/pagina": "pagina-del-matrimonio",
  "/regali": "lista-nozze",
  "/altro": "opzioni",
  "/altro/servizio-email": "servizio-email",
  "/altro/foto-ospiti": "foto-degli-ospiti",
  "/altro/avvisi": "avvisi-sul-telefono",
  // The Foto tab of Invitati is a page of its own (`/invitati/foto`), with the same guide.
  "/invitati/foto": "foto-degli-ospiti",
} as const;

export type HelpRoute = keyof typeof HELP_PAGES;

/**
 * "Aiuto" in a section header: opens the guide page of that section. From 360 px the text is
 * visible; below it only the icon shows, and the accessible name stays "Aiuto" either way.
 * The hit area is at least 44 px. `round` is the icon-only circle of `PageHeader` and the Home.
 */
export function HelpLink({
  route,
  variant = "text",
  className,
}: {
  route: HelpRoute;
  variant?: "text" | "round";
  className?: string;
}) {
  if (variant === "round") {
    return (
      <Link
        href={`/guida/${HELP_PAGES[route]}`}
        aria-label="Aiuto"
        className={cn(
          "glass-bead text-foreground focus-visible:ring-ring inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:outline-none",
          className,
        )}
      >
        <CircleHelp aria-hidden className="size-[22px]" />
      </Link>
    );
  }
  return (
    <Link
      href={`/guida/${HELP_PAGES[route]}`}
      className={cn(
        "text-primary focus-visible:ring-ring inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-md px-2 text-base underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:outline-none",
        className,
      )}
    >
      <CircleHelp aria-hidden className="size-5 shrink-0" />
      <span className="max-[359px]:sr-only">Aiuto</span>
    </Link>
  );
}
