import { Camera } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { CARD, CARD_TITLE } from "@/features/rsvp/public/styles";
import type { PhotosCard } from "./card";

const SECTION_ID = "foto-video";

/**
 * The card of the personal page, in the shape of the other sections. A plain `<a>` on purpose: `/foto` has its
 * own security headers, so the browser must load it as a new page.
 */
export function PhotosSection({ card }: { card: PhotosCard }) {
  return (
    <section id={SECTION_ID} aria-labelledby={`${SECTION_ID}-titolo`} className={CARD}>
      <h2 id={`${SECTION_ID}-titolo`} className={CARD_TITLE}>
        Foto e video
      </h2>
      <p className="mt-2 text-pretty wrap-anywhere">{card.text}</p>
      {card.button ? (
        <a
          href={card.button.href}
          className={buttonVariants({
            variant: "outline",
            size: "lg",
            className: "mt-4 h-auto min-h-12 w-full py-2 text-center whitespace-normal",
          })}
        >
          <Camera aria-hidden="true" />
          {card.button.label}
        </a>
      ) : null}
    </section>
  );
}
