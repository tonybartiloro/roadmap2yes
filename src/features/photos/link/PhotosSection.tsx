import { Camera, Images } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { PhotosCard } from "./card";

const SECTION_ID = "foto-video";

/** "Vai a foto e video" under the header, beside the gift list's link. It goes when the card goes. */
export function PhotosTopLink() {
  return (
    <a
      href={`#${SECTION_ID}`}
      className="text-foreground focus-visible:ring-ring inline-flex min-h-11 items-center gap-2 self-start font-semibold underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none [body:not(:has(#foto-video))_&]:hidden"
    >
      <Camera className="size-5 shrink-0" aria-hidden="true" />
      Vai a foto e video
    </a>
  );
}

/**
 * The card of the personal page, in the shape of the other sections. A plain `<a>` on purpose: `/foto` has its
 * own security headers, so the browser must load it as a new page.
 */
export function PhotosSection({ card }: { card: PhotosCard }) {
  return (
    <section
      id={SECTION_ID}
      aria-labelledby={`${SECTION_ID}-titolo`}
      className="bg-card text-card-foreground shadow-card scroll-mt-4 rounded-lg p-5 sm:p-7 lg:rounded-xl"
    >
      <h2
        id={`${SECTION_ID}-titolo`}
        className="font-heading text-2xl leading-8 sm:text-[27px] sm:leading-9"
      >
        Foto e video
      </h2>
      <p className="mt-1 text-pretty">{card.text}</p>
      {card.button ? (
        <a
          href={card.button.href}
          className={buttonVariants({ size: "lg", className: "mt-4 min-h-12 w-full sm:w-auto" })}
        >
          <Images aria-hidden="true" />
          {card.button.label}
        </a>
      ) : null}
    </section>
  );
}
