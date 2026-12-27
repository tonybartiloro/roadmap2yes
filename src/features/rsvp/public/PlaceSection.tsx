import { buttonVariants } from "@/components/ui/button";
import type { PagePlace } from "@/domain/page/contract";
import { navigationLinks } from "@/domain/page/navigation";
import { MapView } from "@/features/page/map/MapView";
import { CARD, CARD_TITLE } from "./styles";

/** "Il luogo": name, address, the map when there is one, the navigation apps and the couple's note. */
export function PlaceSection({
  venue,
  place,
}: {
  /** The name of the chosen location; null = only the address. */
  venue: string | null;
  place: PagePlace;
}) {
  return (
    <section id="luogo" aria-labelledby="luogo-titolo" className={CARD}>
      <h2 id="luogo-titolo" className={CARD_TITLE}>
        Il luogo
      </h2>
      <p className="mt-1.5 wrap-anywhere">
        {venue ? <strong className="block font-semibold">{venue}</strong> : null}
        <span className="text-muted-foreground block">{place.address}</span>
      </p>
      {place.map ? (
        <div data-map className="mt-4">
          <MapView
            drawing={place.map}
            pin={
              place.lat !== null && place.lon !== null ? { lat: place.lat, lon: place.lon } : null
            }
            placeName={venue ?? place.address}
          />
        </div>
      ) : null}
      <p id="portami" className="mt-3.5 font-semibold">
        Portami lì con
      </p>
      <ul aria-labelledby="portami" className="mt-2 grid grid-cols-3 gap-2.5">
        {navigationLinks(place).map((link) => (
          <li key={link.app}>
            {/* The only way out of the page: nothing about the guest travels with it. */}
            <a
              href={link.href}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({
                variant: "outline",
                size: "lg",
                className: "w-full px-1 text-[15px]",
              })}
            >
              {link.label}
              <span className="sr-only"> (si apre in una nuova scheda)</span>
            </a>
          </li>
        ))}
      </ul>
      {place.note ? (
        <p className="text-muted-foreground mt-3.5 text-[15px] leading-[22px] wrap-anywhere whitespace-pre-line">
          {place.note}
        </p>
      ) : null}
    </section>
  );
}
