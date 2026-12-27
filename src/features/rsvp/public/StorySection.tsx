import { CARD, CARD_TITLE } from "./styles";

/** "La nostra storia": the couple's words, a blank line = a new paragraph, and their second photo. */
export function StorySection({
  text,
  photo = null,
  beside = false,
}: {
  text: string;
  photo?: { src: string; srcSet: string } | null;
  /** The photo next to the words where the card is wide: for a left column already tall (the map is there). */
  beside?: boolean;
}) {
  return (
    <section id="storia" aria-labelledby="storia-titolo" className={`${CARD} @container flex`}>
      <div
        className={`grid w-full gap-4 ${photo ? "grid-rows-[auto_1fr]" : ""} ${
          photo && beside
            ? "@[32rem]:grid-cols-[minmax(0,1fr)_13rem] @[32rem]:grid-rows-1 @[32rem]:gap-7"
            : ""
        }`}
      >
        <div className="min-w-0">
          <h2 id="storia-titolo" className={CARD_TITLE}>
            La nostra storia
          </h2>
          {text.split(/\n\s*\n/).map((paragraph, index) => (
            <p key={index} className="mt-2.5 text-pretty wrap-anywhere whitespace-pre-line">
              {paragraph.trim()}
            </p>
          ))}
        </div>
        {photo ? (
          <div
            className={`relative min-h-44 overflow-hidden rounded-lg ${beside ? "@[32rem]:min-h-52" : "@[32rem]:min-h-64"}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo.src}
              srcSet={photo.srcSet}
              sizes={beside ? "(min-width: 64rem) 13rem, 100vw" : "(min-width: 64rem) 40rem, 100vw"}
              alt=""
              loading="lazy"
              className="absolute inset-0 size-full object-cover"
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
