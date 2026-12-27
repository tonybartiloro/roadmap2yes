import { CalendarPlus, MapPin, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { buttonVariants } from "@/components/ui/button";
import { DATE_TBC, coupleNameList, coupleTitle } from "./format";
import styles from "./page-layout.module.css";

/** What the header shows besides names, day and place; all of it is made on the server. */
export type HeroExtras = {
  /** "ore 16.30" or "dalle 22.30", from the invitation already sent; null = the day alone. */
  time?: string | null;
  /** "Ti aspettiamo al party", for a link of party guests only. */
  kicker?: string | null;
  /** The couple's photo; absent = the sober header. */
  cover?: { src: string; srcSet: string } | null;
  /** "Rivedi l'invito". */
  review?: ReactNode;
  /** There is an address: "Come arrivare" goes to the place. */
  arrive?: boolean;
  calendar?: string | null;
  /** A mixed link: the party of who comes to the party only. */
  party?: { line: string; calendar: string | null } | null;
};

const capitalised = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const PILL = "glass-bead inline-flex min-h-11 items-center rounded-full";

/** The top of the guest page: photo, names, day, place and the two buttons. No state: it can be a server slot. */
export function PageHero({
  couple,
  dateLabel,
  locationLabel,
  time = null,
  kicker = null,
  cover = null,
  review = null,
  arrive = false,
  calendar = null,
  party = null,
}: HeroExtras & {
  couple: [string | null, string | null];
  dateLabel: string;
  locationLabel: string;
}) {
  const names = coupleNameList(couple);
  const day =
    dateLabel === DATE_TBC ? dateLabel : `${capitalised(dateLabel)}${time ? `, ${time}` : ""}`;
  return (
    <header className={styles.hero} data-cover={cover ? "" : undefined}>
      {cover ? (
        // Plain <img>: the address carries the guest's token and is cached for ever by the browser.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={styles.cover}
          src={cover.src}
          srcSet={cover.srcSet}
          sizes="100vw"
          alt={names.length > 0 ? `Foto di ${names.join(" e ")}` : "Foto degli sposi"}
          fetchPriority="high"
          data-testid="page-cover"
        />
      ) : null}
      <div className={`${styles.column} ${styles.top}`}>
        <span className={`${PILL} px-4`}>
          <Logo size={20} className="text-muted-foreground shrink-0" />
        </span>
        <span className={styles.review}>
          <RotateCcw className="size-[17px]" aria-hidden="true" />
          {review}
        </span>
      </div>
      <div className={styles.intro}>
        <div className={styles.column}>
          <div className={styles.card}>
            <div className={styles.names}>
              {kicker ? (
                <p className="font-heading-italic text-[25px] leading-[30px]">{kicker}</p>
              ) : null}
              <h1 className="font-heading text-primary text-[clamp(2.375rem,11.8vw,2.875rem)] leading-[1.1] font-medium text-balance wrap-anywhere focus:outline-none lg:text-[62px] lg:leading-[66px]">
                {names.length === 2 ? (
                  <>
                    {names[0]}{" "}
                    <span className="font-heading-italic text-[0.78em] font-normal">&amp;</span>{" "}
                    {names[1]}
                  </>
                ) : (
                  coupleTitle(couple)
                )}
              </h1>
              <p
                className={`${styles.when} mt-2 text-pretty wrap-anywhere lg:text-[19px] lg:leading-7`}
              >
                <span className="block font-semibold">{day}</span>
                <span className="text-muted-foreground block">{locationLabel}</span>
              </p>
              {party ? (
                <p className="mt-2" data-testid="party-extra">
                  {party.line}
                  {party.calendar ? (
                    <>
                      <br />
                      <a
                        href={party.calendar}
                        className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
                      >
                        Calendario del party
                      </a>
                    </>
                  ) : null}
                </p>
              ) : null}
            </div>
            {arrive || calendar ? (
              <div className={styles.actions}>
                <div className={styles.buttons}>
                  {arrive ? (
                    <a href="#luogo" className={buttonVariants({ size: "lg", className: "px-2" })}>
                      <MapPin aria-hidden="true" />
                      Come arrivare
                    </a>
                  ) : null}
                  {calendar ? (
                    <a
                      href={calendar}
                      className={buttonVariants({
                        variant: "outline",
                        size: "lg",
                        className: "px-2",
                      })}
                    >
                      <CalendarPlus aria-hidden="true" />
                      {/* one name for a screen reader, the short one where the two buttons share a row */}
                      <span>
                        <span className="max-lg:sr-only">Metti in </span>
                        <span className="lg:lowercase">Calendario</span>
                      </span>
                    </a>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}
