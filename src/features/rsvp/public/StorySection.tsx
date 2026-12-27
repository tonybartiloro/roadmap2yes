import { CARD, CARD_TITLE } from "./styles";

/** "La nostra storia": the couple's words, a blank line = a new paragraph, and their second photo. */
export function StorySection({
  text,
  photo = null,
}: {
  text: string;
  photo?: { src: string; srcSet: string } | null;
}) {
  return (
    <section id="storia" aria-labelledby="storia-titolo" className={`${CARD} @container flex`}>
      {/* next to the words or under them: the layout says it, with `data-story` on the slot */}
      <div
        className={`grid w-full gap-4 ${
          photo
            ? "grid-rows-[auto_1fr] @[32rem]:in-data-[story=beside]:grid-cols-[minmax(0,1fr)_13rem] @[32rem]:in-data-[story=beside]:grid-rows-1 @[32rem]:in-data-[story=beside]:gap-7"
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
          <div className="relative min-h-44 overflow-hidden rounded-lg @[32rem]:in-data-[story=beside]:min-h-52">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo.src}
              srcSet={photo.srcSet}
              sizes="(min-width: 64rem) 40rem, 100vw"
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
