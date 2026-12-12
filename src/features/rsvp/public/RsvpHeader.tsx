import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { DATE_TBC, LOCATION_TBC, coupleNameList, coupleNames, coupleTitle } from "./format";

/** Title block of the guest page (design §1.1), shared by the open and the closed view. */
export function RsvpHeader({
  couple,
  dateLabel,
  locationLabel,
  closed = false,
  children,
}: {
  /** Closed responses: no "you can answer now" hint (it would contradict the banner). */
  closed?: boolean;
  couple: [string | null, string | null];
  dateLabel: string;
  locationLabel: string;
  /** The deadline line, under the place. */
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-1">
      <Logo size={24} className="text-muted-foreground mb-2" />
      <h1 className="font-heading text-[30px] leading-9">{coupleTitle(couple)}</h1>
      <p>{dateLabel}</p>
      <p>{locationLabel}</p>
      {!closed && (dateLabel === DATE_TBC || locationLabel === LOCATION_TBC) ? (
        <p className="text-muted-foreground mt-2">
          Puoi rispondere adesso e cambiare quando vuoi.
        </p>
      ) : null}
      {children}
    </header>
  );
}

export function RsvpFooter({ couple }: { couple: [string | null, string | null] }) {
  return (
    <footer className="text-muted-foreground flex flex-col gap-2 text-sm">
      <p>
        Le risposte le vedono solo {coupleNames(couple)}, servono per organizzare il matrimonio; per
        farle cancellare scrivi a {coupleNameList(couple).length === 2 ? "loro" : "chi ti ha invitato"}.
      </p>
      <p>Manca qualcuno o c&apos;è un nome sbagliato? Scrivi a chi ti ha invitato.</p>
    </footer>
  );
}
